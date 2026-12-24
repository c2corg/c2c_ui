import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { bulletinsOverlay, ratedColor } from './bulletins-overlay';
import { fakeHost } from './overlay-test-utils';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import avalancheBulletins, { type AvalancheDangerDay } from '@/js/apis/avalanche-bulletin-service';
import { getRegionGeoJson } from '@/js/apis/avalanche-regions';

vi.mock('@/js/apis/avalanche-regions', () => ({ getRegionGeoJson: vi.fn() }));
vi.mock('./icon-images', () => ({
  addSvgImage: async (
    map: { hasImage(id: string): boolean; addImage(id: string, image: unknown): void },
    id: string
  ) => {
    if (!map.hasImage(id)) map.addImage(id, {});
  },
  svgDataUrl: (svg: string) => svg,
}));

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };
const newMap = () =>
  new FakeMap({
    container: document.createElement('div'),
    style: {
      version: 8,
      sources: {},
      layers: ['filter-outline', 'documents', 'points'].map((id) => ({ id, type: 'line', source: 's' })),
    },
  } as never);
// at a zoom where the regions have their colour, and the clicks anywhere in them
const colouredMap = () => {
  const map = newMap();
  map.zoom = 8;
  return map;
};
const RATED = { id: 'yeti-bulletins-rated' };

const region = (id: string, extra: Record<string, unknown> = {}) => ({
  type: 'Feature' as const,
  properties: { id, name: `Region ${id}`, country: 'FR', ...extra },
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [6, 45],
        [7, 45],
        [7, 46],
        [6, 46],
        [6, 45],
      ],
    ],
  },
});
const rating = (
  region: string,
  max: number | null,
  extra: Partial<AvalancheDangerDay['danger']> = {}
): AvalancheDangerDay => ({
  region,
  date: '2026-01-20',
  danger: {
    max,
    low: max,
    high: max,
    elevationBound: null,
    bands: [],
    trend: null,
    problems: [],
    aspects: [],
    validEnd: null,
    groupId: null,
    ...extra,
  },
});

beforeEach(() => {
  resetMocks();
  vi.mocked(getRegionGeoJson).mockResolvedValue([region('FR-03'), region('FR-04'), region('IT-MeteoMont-1')] as never);
  vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue([rating('FR-03', 3, { problems: ['wind_slab'] })]);
  vi.spyOn(avalancheBulletins, 'getRegions').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('ratedColor', () => {
  it('is a colour for the regions as long as no rating is known, then a match on the id for each level', () => {
    expect(ratedColor(new Map())).toBe('rgb(255, 255, 255)');
    expect(ratedColor(new Map([[3, ['FR-03', 'FR-07']]]))).toEqual([
      'match',
      ['get', 'id'],
      ['FR-03', 'FR-07'],
      'rgb(246, 146, 30)',
      'rgb(255, 255, 255)',
    ]);
  });
});

// the data of the nth card opened
const cardOf = (host: ReturnType<typeof fakeHost>, n: number) =>
  (host.popup.open.mock.calls[n][2] as { data: { regionId: string; rating: { level: number } | null } }).data;

describe('bulletinsOverlay', () => {
  it('adds the regions under the overlays anchor and the diamonds over the documents, hidden, with its button first', () => {
    const map = newMap();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'yeti-bulletins-neutral',
      'yeti-bulletins-neutral-line',
      'yeti-bulletins-rated',
      'yeti-bulletins-rated-band',
      'yeti-bulletins-rated-line',
      'filter-outline',
      'documents',
      'yeti-bulletins-diamonds',
      'points',
    ]);
    expect(map.layout['yeti-bulletins-rated'].visibility).toBe('none');
    expect(Yetix.overlaysLayersSelector[0]).toMatchObject({ title: 'Avalanche bulletins', image: 'avalanche.jpg' });
    expect(getRegionGeoJson).not.toHaveBeenCalled();
  });
  it('loads and draws the regions, the rated ones in colour over the others, when shown', async () => {
    const map = newMap();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();

    expect(map.layout['yeti-bulletins-rated'].visibility).toBe('visible');
    expect((map.data['yeti-bulletins'] as GeoJSON.FeatureCollection).features).toHaveLength(3);
    expect(map.filters['yeti-bulletins-rated']).toEqual(['in', ['get', 'id'], ['literal', ['FR-03']]]);
    // not the rated, nor the MeteoMont overlay with nothing current
    expect(JSON.stringify(map.filters['yeti-bulletins-neutral'])).toContain('IT-MeteoMont-1');
    expect(map.paint['yeti-bulletins-rated']['fill-color']).toEqual([
      'match',
      ['get', 'id'],
      ['FR-03'],
      'rgb(246, 146, 30)',
      'rgb(255, 255, 255)',
    ]);
    const diamonds = (map.data['yeti-bulletins-diamonds'] as GeoJSON.FeatureCollection).features;
    expect(diamonds.map((feature) => feature.properties)).toEqual([{ id: 'FR-03', level: 3 }]);
    // from the zoom 10 of MapLibre, the diamond is in the part of its region in view
    const [lng, lat] = (diamonds[0].geometry as GeoJSON.Point).coordinates;
    expect([lng, lat]).toEqual([expect.closeTo(6.8), expect.closeTo(45.9)]);
    expect(map.hasImage('yeti-bulletins-diamonds-3')).toBe(true);
    // the diamonds, from the zoom 8 of OpenLayers
    expect((map.getLayer('yeti-bulletins-diamonds') as { minzoom: number }).minzoom).toBe(7);
    // growing from nothing to full size in a zoom
    expect(JSON.stringify((map.getLayer('yeti-bulletins-diamonds') as { layout: object }).layout)).toContain(
      '["zoom"],7,0,8,1'
    );
  });
  it('draws the coloured band inside the region only: moved inwards by half its width, at every zoom', () => {
    const map = newMap();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    const { paint } = map.getLayer('yeti-bulletins-rated-band') as unknown as {
      paint: Record<'line-width' | 'line-offset', unknown[]>;
    };
    // ['interpolate', ['linear'], ['zoom'], zoom, value, zoom, value...]
    const stops = (expression: unknown[]) => expression.slice(3) as number[];
    const widths = stops(paint['line-width']);
    expect(widths).toHaveLength(6);
    expect(stops(paint['line-offset'])).toEqual(widths.map((value, i) => (i % 2 ? value / 2 : value)));
  });
  it('keeps the diamond at the heart of its region below the zoom of the borders', async () => {
    const map = newMap();
    map.zoom = 6;
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const diamonds = (map.data['yeti-bulletins-diamonds'] as GeoJSON.FeatureCollection).features;
    expect((diamonds[0].geometry as GeoJSON.Point).coordinates).toEqual([6.5, 45.5]);
  });
  it('opens the popup of the region clicked, with its rating, and the bulletin from it', async () => {
    const map = colouredMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const [handler] = host.handlers;
    expect(handler.layers).toEqual(['yeti-bulletins-neutral', 'yeti-bulletins-rated', 'yeti-bulletins-diamonds']);

    const hit = { properties: { id: 'FR-03', name: 'Mont Blanc', country: 'FR' }, geometry: {}, layer: RATED };
    expect(handler.onClick!({ lngLat: { lng: 6.5, lat: 45.5 } } as never, [hit] as never)).toBe(true);

    const [lngLat, , props = {}] = host.popup.open.mock.calls[0];
    expect(lngLat).toEqual([6.5, 45.5]);
    expect(props.data).toMatchObject({
      regionId: 'FR-03',
      name: 'Mont Blanc',
      rating: { level: 3, problems: ['wind_slab'] },
    });
    (props['onOpen-bulletin'] as () => void)();
    expect(host.openBulletin).toHaveBeenCalledWith({ regionId: 'FR-03', name: 'Mont Blanc' });
    expect(host.popup.close).toHaveBeenCalled();
  });
  it('opens the bulletin at once, without a popup, on a host that asks for it', async () => {
    const host = Object.assign(fakeHost(), { directBulletin: true });
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(colouredMap() as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const click = () =>
      host.handlers[0].onClick!(
        { lngLat: { lng: 6, lat: 45 } } as never,
        [{ properties: { id: 'FR-03', name: 'Mont Blanc' }, geometry: {}, layer: RATED }] as never
      );
    expect(click()).toBe(true);
    expect(host.openBulletin).toHaveBeenCalledExactlyOnceWith({ regionId: 'FR-03', name: 'Mont Blanc' });
    expect(host.popup.open).not.toHaveBeenCalled();
    // a document over the region has the click
    host.hasDocumentAt.mockReturnValueOnce(true);
    expect(click()).toBe(false);
    expect(host.openBulletin).toHaveBeenCalledOnce();
  });
  it('closes the popup on a click elsewhere, and does not take the clicks while hidden', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(colouredMap() as never, anchors, host);
    const hit = { properties: { id: 'FR-03' }, geometry: {}, layer: RATED };
    const click = (hits: unknown[]) =>
      host.handlers[0].onClick!({ lngLat: { lng: 6, lat: 45 } } as never, hits as never);
    expect(click([hit])).toBe(false);

    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect(click([hit])).toBe(true);
    expect(click([])).toBe(false);
    expect(host.popup.close).toHaveBeenCalledOnce();
  });
  it('does not close the card of another overlay when it is hidden', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(colouredMap() as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    host.handlers[0].onClick!(
      { lngLat: { lng: 6, lat: 45 } } as never,
      [{ properties: { id: 'FR-03' }, geometry: {}, layer: RATED }] as never
    );
    expect(host.popup.isOpen()).toBe(true);
    // a station took the popup since
    const station = Symbol('station');
    host.popup.open([6, 46], {}, {}, station);
    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    expect(host.popup.isOpen(station)).toBe(true);
  });
  it('shows the refreshed ratings on the card of the region clicked, not over the one clicked after', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(colouredMap() as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    // a long session: the ratings are old
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60 * 1000 });
    try {
      let answer!: (rows: AvalancheDangerDay[]) => void;
      vi.mocked(avalancheBulletins.getLatestDays).mockReturnValueOnce(
        new Promise<AvalancheDangerDay[]>((resolve) => (answer = resolve))
      );
      const click = (id: string) =>
        host.handlers[0].onClick!(
          { lngLat: { lng: 6, lat: 45 } } as never,
          [{ properties: { id }, geometry: {}, layer: RATED }] as never
        );
      click('FR-03');
      click('FR-04');
      expect(host.popup.open).toHaveBeenCalledTimes(2);
      answer([rating('FR-03', 3), rating('FR-04', 2)]);
      await flushPromises();
      // FR-03 does not replace FR-04
      expect(host.popup.open).toHaveBeenCalledTimes(2);
      expect(host.popup.open.mock.calls[1][3]).toBeDefined();
      expect(cardOf(host, 1).regionId).toBe('FR-04');
    } finally {
      vi.useRealTimers();
    }
  });
  it('shows the refreshed rating on the card of the region still open', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(colouredMap() as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60 * 1000 });
    try {
      vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValueOnce([rating('FR-03', 4)]);
      host.handlers[0].onClick!(
        { lngLat: { lng: 6, lat: 45 } } as never,
        [{ properties: { id: 'FR-03' }, geometry: {}, layer: RATED }] as never
      );
      await flushPromises();
      expect(host.popup.open).toHaveBeenCalledTimes(2);
      expect(cardOf(host, 1).rating).toMatchObject({ level: 4 });
    } finally {
      vi.useRealTimers();
    }
  });
  it('opens the popup on the diamond only, once the colour of the regions is gone', async () => {
    const map = newMap();
    map.zoom = 9;
    // the diamond is at (100, 100) on the screen
    map.project = (() => ({ x: 100, y: 100 })) as never;
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const fill = { properties: { id: 'FR-03', name: 'Region FR-03' }, geometry: {}, layer: RATED };
    const diamond = {
      properties: { id: 'FR-03', level: 3 },
      geometry: { type: 'Point', coordinates: [6.5, 45.5] },
      layer: { id: 'yeti-bulletins-diamonds' },
    };
    const click = (x: number, y: number, hits: unknown[]) =>
      host.handlers[0].onClick!({ lngLat: { lng: 6.5, lat: 45.5 }, point: { x, y } } as never, hits as never);

    expect(click(300, 300, [fill])).toBe(false);
    // in the image of the diamond, where it is empty
    expect(click(65, 100, [diamond, fill])).toBe(false);
    expect(host.popup.open).not.toHaveBeenCalled();
    expect(click(110, 95, [diamond, fill])).toBe(true);
    // the name comes from the region, the diamond has none
    expect(cardOf(host, 0)).toMatchObject({ regionId: 'FR-03', name: 'Region FR-03', rating: { level: 3 } });
    // beside it: closes the card
    expect(click(300, 300, [fill])).toBe(false);
    expect(host.popup.isOpen()).toBe(false);
  });
  it('has the pointer cursor on the diamond, unless a document is there', async () => {
    const map = newMap();
    map.project = (() => ({ x: 100, y: 100 })) as never;
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const handler = host.handlers.find(({ onHover }) => onHover)!;
    const diamond = {
      properties: { id: 'FR-03', level: 3 },
      geometry: { type: 'Point', coordinates: [6.5, 45.5] },
      layer: { id: 'yeti-bulletins-diamonds' },
    };
    const hover = (x: number, hits: unknown[]) => handler.onHover!({ point: { x, y: 100 } } as never, hits as never);

    expect(hover(100, [diamond])).toBe(true);
    expect(map.canvas.style.cursor).toBe('pointer');
    // where its image is empty
    expect(hover(65, [diamond])).toBe(false);
    expect(map.canvas.style.cursor).toBe('');
    // the cursor of another overlay stays
    map.canvas.style.cursor = 'pointer';
    hover(300, []);
    expect(map.canvas.style.cursor).toBe('pointer');
    map.canvas.style.cursor = '';

    host.hasDocumentAt.mockReturnValueOnce(true);
    expect(hover(100, [diamond])).toBe(false);
    expect(map.canvas.style.cursor).toBe('');

    hover(100, [diamond]);
    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    expect(map.canvas.style.cursor).toBe('');
  });
  it('takes what is drawn of the diamond, for the click and the cursor: its weather too, not its empty corners', async () => {
    const map = newMap();
    map.project = (() => ({ x: 100, y: 100 })) as never;
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const [clicks, hovers] = host.handlers;
    const at = (x: number, y: number, level: number) => {
      const event = { lngLat: { lng: 6.5, lat: 45.5 }, point: { x: 100 + x, y: 100 + y } } as never;
      const hits = [
        {
          properties: { id: 'FR-03', level },
          geometry: { type: 'Point', coordinates: [6.5, 45.5] },
          layer: { id: 'yeti-bulletins-diamonds' },
        },
      ] as never;
      return [clicks.onClick!(event, hits), hovers.onHover!(event, hits)];
    };
    for (const zoom of [8, 9]) {
      map.zoom = zoom;
      expect(at(0, 19, 1)).toEqual([true, true]);
      expect(at(18, 18, 4)).toEqual([false, false]);
      // the weather of the high dangers
      expect(at(34, -4, 4)).toEqual([true, true]);
      expect(at(34, -4, 3)).toEqual([false, false]);
      expect(at(16, -10, 1)).toEqual([false, false]);
    }
    // half its size
    map.zoom = 7.5;
    expect(at(0, 9, 1)).toEqual([true, true]);
    expect(at(0, 15, 1)).toEqual([false, false]);
  });
  it('takes the colour and the diamond of a rating away when its bulletin ends, and asks for the next ones', async () => {
    const end = Date.now() + 60 * 60 * 1000;
    vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValueOnce([
      rating('FR-03', 3, { validEnd: new Date(end).toISOString() }),
    ]);
    const map = newMap();
    const Yetix = useYetixStore();
    const overlay = bulletinsOverlay((text) => text);
    const host = fakeHost();
    overlay.add(map as never, anchors, host);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    try {
      Yetix.setShowAvalancheBulletins(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(map.filters['yeti-bulletins-rated']).toEqual(['in', ['get', 'id'], ['literal', ['FR-03']]]);
      const diamonds = () => (map.data['yeti-bulletins-diamonds'] as GeoJSON.FeatureCollection).features;
      expect(diamonds()).toHaveLength(1);
      // the pointer stays on the diamond
      map.project = (() => ({ x: 100, y: 100 })) as never;
      const hit = {
        properties: { id: 'FR-03', level: 3 },
        geometry: { type: 'Point', coordinates: [6.5, 45.5] },
        layer: { id: 'yeti-bulletins-diamonds' },
      };
      host.handlers.at(-1)!.onHover!({ point: { x: 100, y: 100 } } as never, [hit] as never);
      expect(map.canvas.style.cursor).toBe('pointer');
      expect(avalancheBulletins.getLatestDays).toHaveBeenCalledTimes(1);

      // the new request fails: the ended rating is gone all the same
      vi.mocked(avalancheBulletins.getLatestDays).mockRejectedValueOnce(new Error('offline'));
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000 + 10);
      expect(map.filters['yeti-bulletins-rated']).toEqual(['in', ['get', 'id'], ['literal', []]]);
      expect(diamonds()).toEqual([]);
      expect(map.canvas.style.cursor).toBe('');
      expect(avalancheBulletins.getLatestDays).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
      overlay.remove();
    }
  });
  it('stops waiting for the end of a rating when it is removed', async () => {
    const end = Date.now() + 60 * 60 * 1000;
    vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValue([
      rating('FR-03', 3, { validEnd: new Date(end).toISOString() }),
    ]);
    const Yetix = useYetixStore();
    const overlay = bulletinsOverlay((text) => text);
    overlay.add(newMap() as never, anchors, fakeHost());
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    try {
      Yetix.setShowAvalancheBulletins(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(1);
      overlay.remove();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('shows a region with no rating as one of the others, and asks again when the endpoint had nothing', async () => {
    vi.mocked(getRegionGeoJson).mockResolvedValueOnce([]);
    const map = newMap();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect((map.data['yeti-bulletins'] as GeoJSON.FeatureCollection).features).toEqual([]);

    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect((map.data['yeti-bulletins'] as GeoJSON.FeatureCollection).features).toHaveLength(3);
  });
  it('keeps a MeteoMont overlay that a service of the API covers', async () => {
    vi.mocked(avalancheBulletins.getRegions).mockResolvedValue([
      { id: 'IT-MeteoMont-1', service: { id: 'IT', name: 'AINEVA', url: null, coverage: 'bulletin' } },
      { id: 'FR-04', service: null },
    ] as never);
    const map = newMap();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect(JSON.stringify(map.filters['yeti-bulletins-neutral'])).not.toContain('IT-MeteoMont-1');
  });
  it('takes its layers, its handler and its popup away', async () => {
    const map = newMap();
    const host = fakeHost();
    const overlay = bulletinsOverlay((text) => text);
    overlay.add(map as never, anchors, host);
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    expect(host.handlers).toEqual([]);
  });
});
