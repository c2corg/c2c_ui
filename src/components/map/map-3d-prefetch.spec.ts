import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';

import { TilePrefetcher, tileUrls, visibleTileSources, type TileRequest } from './map-3d-prefetch';
import { NO_BLANK } from './map-layers';

// a fetch answered by the test, one tile at a time
function deferredFetch() {
  const asked: { request: TileRequest; urgent: boolean; resolve: () => void; reject: () => void }[] = [];
  const fetchTile = vi.fn(
    (request: TileRequest, _signal: AbortSignal, urgent: boolean) =>
      new Promise<void>((resolve, reject) => asked.push({ request, urgent, resolve, reject }))
  );
  return { asked, fetchTile };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TilePrefetcher', () => {
  it('fetches in the order of the track, a few at a time, up to the horizon', async () => {
    const { asked, fetchTile } = deferredFetch();
    const prefetcher = new TilePrefetcher(fetchTile, 2);
    prefetcher.window(0, 100);
    prefetcher.add([
      { url: 'c', at: 50 },
      { url: 'a', at: 0 },
      { url: 'far', at: 500 },
      { url: 'b', at: 10 },
    ]);
    expect(asked.map(({ request }) => request.url)).toEqual(['a', 'b']);
    asked[0].resolve();
    await tick();
    expect(asked.map(({ request }) => request.url)).toEqual(['a', 'b', 'c']);
    asked[1].resolve();
    asked[2].reject();
    await tick();
    // beyond the horizon: not yet
    expect(asked).toHaveLength(3);
    expect(prefetcher.loaded).toBe(2);
    expect(prefetcher.failed).toBe(1);
    prefetcher.window(450, 600);
    expect(asked.map(({ request }) => request.url)).toEqual(['a', 'b', 'c', 'far']);
  });

  it('asks a tile once, and drops those behind the camera', () => {
    const { asked, fetchTile } = deferredFetch();
    const prefetcher = new TilePrefetcher(fetchTile, 1);
    prefetcher.add([
      { url: 'a', at: 0 },
      { url: 'b', at: 10 },
      { url: 'c', at: 20 },
    ]);
    prefetcher.add([{ url: 'a', at: 30 }]);
    expect(prefetcher.pending).toBe(3);
    // twice in the same batch: once
    prefetcher.add([
      { url: 'd', at: 40 },
      { url: 'd', at: 40 },
    ]);
    expect(prefetcher.pending).toBe(4);
    // a seek: b is no longer needed
    prefetcher.window(15, Infinity);
    asked[0].resolve();
    expect(prefetcher.pending).toBe(3);
    expect(asked.map(({ request }) => request.url)).toEqual(['a']);
  });

  it('asks again a tile dropped behind the camera when a camera ahead needs it', async () => {
    const { asked, fetchTile } = deferredFetch();
    const prefetcher = new TilePrefetcher(fetchTile, 1);
    prefetcher.add([{ url: 'busy', at: 0 }]);
    prefetcher.add([
      { url: 'a', at: 10 },
      { url: 'b', at: 10 },
    ]);
    // a seek past them: dropped, then the next camera needs them too
    prefetcher.window(15, Infinity);
    prefetcher.add([{ url: 'a', at: 20 }]);
    // after a seek, the cameras from the one before the playhead: its tiles do not hide those of the next one
    prefetcher.add([
      { url: 'c', at: 12 },
      { url: 'c', at: 25 },
    ]);
    asked[0].resolve();
    await tick();
    asked[1].resolve();
    await tick();
    expect(asked.map(({ request }) => request.url)).toEqual(['busy', 'a', 'c']);
  });

  it('marks the tiles of the first seconds urgent', () => {
    const { asked, fetchTile } = deferredFetch();
    const prefetcher = new TilePrefetcher(fetchTile, 4);
    prefetcher.window(0, 100, 10);
    prefetcher.add([
      { url: 'a', at: 0 },
      { url: 'b', at: 50 },
    ]);
    expect(asked.map(({ urgent }) => urgent)).toEqual([true, false]);
  });

  it('is ready when the tiles up to a distance are fetched, or after a timeout', async () => {
    vi.useFakeTimers();
    try {
      const { asked, fetchTile } = deferredFetch();
      const prefetcher = new TilePrefetcher(fetchTile, 4);
      prefetcher.add([
        { url: 'a', at: 0 },
        { url: 'b', at: 10 },
        { url: 'c', at: 90 },
      ]);
      let ready = false;
      void prefetcher.ready(20, 3000).then(() => (ready = true));
      asked[0].resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(ready).toBe(false);
      asked[1].resolve();
      await vi.advanceTimersByTimeAsync(0);
      // c, farther, may still load
      expect(ready).toBe(true);

      let late = false;
      void prefetcher.ready(100, 3000).then(() => (late = true));
      await vi.advanceTimersByTimeAsync(2999);
      expect(late).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(late).toBe(true);
      // no time left: at once
      await expect(prefetcher.ready(100, 0)).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops: aborts what is in flight and asks nothing more', () => {
    const { asked, fetchTile } = deferredFetch();
    const prefetcher = new TilePrefetcher(fetchTile, 1);
    prefetcher.add([
      { url: 'a', at: 0 },
      { url: 'b', at: 10 },
    ]);
    const signal = fetchTile.mock.calls[0][1];
    prefetcher.stop();
    expect(signal.aborted).toBe(true);
    prefetcher.add([{ url: 'c', at: 0 }]);
    expect(asked).toHaveLength(1);
  });
});

describe('tileUrls', () => {
  // the camera of MapLibre 6.19+, as far as the prefetch reads it: the state as drawn, projected on demand
  const camera = () => {
    const context = { worldCoordinateHelper: {} };
    const drawn = {
      center: { lng: 0, lat: 0 },
      zoom: 3,
      elevation: 1500,
      bearingInRadians: 0,
      pitchInRadians: 0,
      width: 800,
    };
    const projected: unknown[] = [];
    return {
      context,
      projected,
      _viewAsDrawn: () => drawn,
      _projectState: (view: unknown) => {
        const result = { view };
        projected.push(result);
        return result;
      },
    };
  };

  it('lists the tiles MapLibre would load for a camera, the protocol of the orthophotos fetched over https', () => {
    const inner = camera();
    const coveringTiles = vi.fn(function (
      this: { _camera: { projectedCamera: { view: Record<string, unknown> }; context: unknown } },
      options: { tileSize: number }
    ) {
      expect(this._camera.context).toBe(inner.context);
      expect(this._camera.projectedCamera).toBe(inner.projected[0]);
      const z = options.tileSize === 512 ? 12 : 13;
      return [{ canonical: { url: (tiles: string[]) => tiles[0].replace('{z}', String(z)) } }];
    });
    const map = { _camera: inner, coveringTiles, getPixelRatio: () => 2, terrain: 'terrain' } as unknown as MapLibreMap;
    const urls = tileUrls(map, { center: [6.8, 45.9], zoom: 12.4, bearing: 30, pitch: 60, elevation: 2000 }, [
      { source: { tiles: [`${NO_BLANK}://ortho/{z}.jpeg`], tileSize: 256, minzoom: 0, maxzoom: 19 }, terrain: false },
      { source: { tiles: ['https://dem/{z}.webp'], tileSize: 512, minzoom: 0, maxzoom: 14 }, terrain: true },
    ]);
    // the camera asked, in the state of MapLibre (radians), the rest of the state kept (its size)
    const view = (inner.projected[0] as { view: Record<string, unknown> }).view;
    expect(view).toMatchObject({ zoom: 12.4, elevation: 2000, width: 800 });
    expect(view.center).toMatchObject({ lng: 6.8, lat: 45.9 });
    expect(view.bearingInRadians).toBeCloseTo(Math.PI / 6);
    expect(view.pitchInRadians).toBeCloseTo(Math.PI / 3);
    expect(urls).toEqual([{ url: 'https://ortho/13.jpeg', plain: true }, { url: 'https://dem/12.webp' }]);
    expect(coveringTiles.mock.calls[1][0]).toMatchObject({ tileSize: 512, roundZoom: false, terrain: 'terrain' });
  });

  it('keeps the elevation as drawn when the camera has none', () => {
    const inner = camera();
    const map = { _camera: inner, coveringTiles: () => [], getPixelRatio: () => 1 } as unknown as MapLibreMap;
    expect(tileUrls(map, { center: [6.8, 45.9], zoom: 12 }, [])).toEqual([]);
    expect((inner.projected[0] as { view: { elevation: number } }).view.elevation).toBe(1500);
  });

  it('is null without the camera of MapLibre 6.19+ (the transform of 6.18 and before is gone)', () => {
    expect(tileUrls({} as MapLibreMap, { center: [6.8, 45.9], zoom: 12 }, [])).toBeNull();
    const old = { _camera: { transform: { clone: () => ({}) } } } as unknown as MapLibreMap;
    expect(tileUrls(old, { center: [6.8, 45.9], zoom: 12 }, [])).toBeNull();
  });
});

describe('visibleTileSources', () => {
  it('takes the visible raster layers and the terrain', () => {
    const sources: Record<string, unknown> = {
      ortho: { tiles: ['o'] },
      hidden: { tiles: ['h'] },
      dem: { tiles: ['d'] },
      lines: { type: 'geojson' },
    };
    const layers: Record<string, { type: string; source: string }> = {
      ortho: { type: 'raster', source: 'ortho' },
      hidden: { type: 'raster', source: 'hidden' },
      shading: { type: 'hillshade', source: 'dem' },
      track: { type: 'line', source: 'lines' },
    };
    const map = {
      getLayersOrder: () => Object.keys(layers),
      getLayer: (id: string) => layers[id],
      getLayoutProperty: (id: string) => (id === 'hidden' ? 'none' : 'visible'),
      getTerrain: () => ({ source: 'dem' }),
      getSource: (id: string) => sources[id],
    } as unknown as MapLibreMap;
    expect(visibleTileSources(map)).toEqual([
      { source: sources.ortho, terrain: false },
      { source: sources.dem, terrain: true },
    ]);
  });
});
