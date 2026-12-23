// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getTerrainTile, sampleTerrain, terrainBitmap, terrainSource } from './map-3d-terrain';

const TILES = 'https://media.camptocamp.org/c2corg-dem/tiles/mapterhorn-0.0.13';

describe('terrain', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks MapLibre for the tiles served by HAProxy', () => {
    expect(terrainSource.tiles).toEqual([`${TILES}/{z}/{x}/{y}.webp`]);
    expect(terrainSource.encoding).toBe('terrarium');
  });

  it('reads a tile', async () => {
    const data = new ArrayBuffer(8);
    const fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, arrayBuffer: () => Promise.resolve(data) });
    vi.stubGlobal('fetch', fetch);
    await expect(getTerrainTile(12, 2125, 1459)).resolves.toBe(data);
    expect(fetch.mock.calls[0][0]).toBe(`${TILES}/12/2125/1459.webp`);
  });

  it("has no tile where the zoom has none (404), ours nor Mapterhorn's", async () => {
    const fetch = vi.fn().mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', fetch);
    await expect(getTerrainTile(14, 0, 0)).resolves.toBeUndefined();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${TILES}/14/0/0.webp`,
      'https://tiles.mapterhorn.com/14/0/0.webp',
    ]);
  });

  it("reads Mapterhorn's tile where we have none, from z11 only: ours cover the world below", async () => {
    const data = new ArrayBuffer(8);
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith(TILES)
          ? { status: 404, ok: false }
          : { status: 200, ok: true, arrayBuffer: () => Promise.resolve(data) }
      )
    );
    vi.stubGlobal('fetch', fetch);
    await expect(getTerrainTile(13, 4100, 2900)).resolves.toBe(data);
    expect(fetch).toHaveBeenLastCalledWith('https://tiles.mapterhorn.com/13/4100/2900.webp', { signal: undefined });
    fetch.mockClear();
    await expect(getTerrainTile(10, 500, 300)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives up a tile that does not come, as one that failed: no wait without end for the terrain', async () => {
    const timeouts: AbortController[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    // never answers, but to an abort
    const fetch = vi.fn(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    );
    vi.stubGlobal('fetch', fetch);
    const sampled = sampleTerrain([[-170.5, -80.5]], 2);
    await vi.waitFor(() => expect(timeouts).toHaveLength(1));
    // the tile at its zoom, then its parents, each given up in turn
    for (let zoom = 2; zoom >= 0; zoom--) {
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3 - zoom));
      timeouts.at(-1)!.abort();
    }
    expect(Array.from(await sampled)).toEqual([NaN]);
    vi.restoreAllMocks();
  });

  it('asks the tiles of the points, given as pairs or one after the other', async () => {
    const fetch = vi.fn().mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', fetch);
    // at z5: Chamonix in the tile 16/11, Lima 9/17
    const sampled = await sampleTerrain(Float64Array.of(6.87, 45.92, -77.03, -12.05), 5);
    expect(Array.from(sampled)).toEqual([NaN, NaN]);
    const asked = fetch.mock.calls.map(([url]) => (url as string).split('/').slice(-3).join('/'));
    expect(asked).toContain('5/16/11.webp');
    expect(asked).toContain('5/9/17.webp');
    // the pairs: the same tiles, already known as missing (no other request)
    const calls = fetch.mock.calls.length;
    expect(Array.from(await sampleTerrain([[6.87, 45.92]], 5))).toEqual([NaN]);
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it('keeps the 128 tiles used last, for the heights and the slopes', async () => {
    const fetch = vi.fn().mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', fetch);
    await expect(terrainBitmap(10, 0, 0)).resolves.toBeNull();
    await terrainBitmap(10, 0, 0);
    expect(fetch).toHaveBeenCalledTimes(1);
    for (let x = 1; x <= 128; x++) await terrainBitmap(10, x, 0);
    await terrainBitmap(10, 0, 0);
    expect(fetch).toHaveBeenCalledTimes(130);
  });

  it('keeps the newer request of a tile when an evicted one fails after it', async () => {
    let fail: (error: Error) => void = () => {};
    const first = new Promise((_resolve, reject) => (fail = reject));
    const fetch = vi.fn().mockReturnValueOnce(first).mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', fetch);
    const evicted = terrainBitmap(10, 0, 1);
    for (let x = 1; x <= 128; x++) await terrainBitmap(10, x, 1);
    const replacement = terrainBitmap(10, 0, 1);
    fail(new Error('network'));
    await expect(evicted).rejects.toThrow('network');
    expect(terrainBitmap(10, 0, 1)).toBe(replacement);
    expect(fetch).toHaveBeenCalledTimes(130);
  });

  it('asks again a tile that failed, where one that does not exist is not asked again', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('network'));
    vi.stubGlobal('fetch', failing);
    expect(Array.from(await sampleTerrain([[120.5, 30.5]], 4))).toEqual([NaN]);
    const tile = `${TILES}/4/13/6.webp`;
    expect(failing.mock.calls.map(([url]) => url)).toContain(tile);

    // the service is back: the tile is asked again
    const back = vi.fn().mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', back);
    expect(Array.from(await sampleTerrain([[120.5, 30.5]], 4))).toEqual([NaN]);
    expect(back.mock.calls.map(([url]) => url)).toContain(tile);
  });

  it('gives no height off the grid of the tiles, without asking another tile', async () => {
    const fetch = vi.fn().mockResolvedValue({ status: 404, ok: false });
    vi.stubGlobal('fetch', fetch);
    // beyond 85° of latitude, and a longitude out of range
    const sampled = await sampleTerrain(Float64Array.of(10, 89, -200, 45), 5);
    expect(Array.from(sampled)).toEqual([NaN, NaN]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fails on another error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 403, ok: false }));
    await expect(getTerrainTile(12, 0, 0)).rejects.toThrow('403');
  });
});
