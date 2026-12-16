import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { bulletinsOverlay, ratedColor } from './bulletins-overlay';
import { fakeHost } from './overlay-test-utils';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import avalancheBulletins, { type RegionRating } from '@/js/apis/avalanche-bulletin-service';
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
const rating = (regionId: string, maxRating: number | null, extra: Partial<RegionRating> = {}): RegionRating => ({
  regionId,
  mainDate: '2026-01-20',
  maxRating,
  ...extra,
});

beforeEach(() => {
  resetMocks();
  vi.mocked(getRegionGeoJson).mockResolvedValue([region('FR-03'), region('FR-04'), region('IT-MeteoMont-1')] as never);
  vi.spyOn(avalancheBulletins, 'getLatestRatings').mockResolvedValue([rating('FR-03', 3, { problems: ['wind_slab'] })]);
  vi.spyOn(avalancheBulletins, 'getServices').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('ratedColor', () => {
  it('is a colour for the regions as long as no rating is known, then a match on the id for each level', () => {
    expect(ratedColor(new Map())).toBe('rgba(255, 255, 255, 0.65)');
    expect(ratedColor(new Map([[3, ['FR-03', 'FR-07']]]))).toEqual([
      'match',
      ['get', 'id'],
      ['FR-03', 'FR-07'],
      'rgba(246, 146, 30, 0.65)',
      'rgba(255, 255, 255, 0.65)',
    ]);
  });
});

describe('bulletinsOverlay', () => {
  it('adds the regions under the overlays anchor and the diamonds over the documents, hidden, with its button first', () => {
    const map = newMap();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, fakeHost());
    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'yeti-bulletins-neutral',
      'yeti-bulletins-neutral-line',
      'yeti-bulletins-rated',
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
      'rgba(246, 146, 30, 0.65)',
      'rgba(255, 255, 255, 0.65)',
    ]);
    const diamonds = (map.data['yeti-bulletins-diamonds'] as GeoJSON.FeatureCollection).features;
    expect(diamonds.map((feature) => feature.properties)).toEqual([{ id: 'FR-03', level: 3 }]);
    expect((diamonds[0].geometry as GeoJSON.Point).coordinates).toEqual([6.5, 45.5]);
    expect(map.hasImage('yeti-bulletins-diamonds-3')).toBe(true);
    // the diamonds, from the zoom 11 of OpenLayers
    expect((map.getLayer('yeti-bulletins-diamonds') as { minzoom: number }).minzoom).toBeCloseTo(10);
  });
  it('opens the popup of the region clicked, with its rating, and the bulletin from it', async () => {
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(map as never, anchors, host);
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    const [handler] = host.handlers;
    expect(handler.layers).toEqual(['yeti-bulletins-neutral', 'yeti-bulletins-rated']);

    const hit = { properties: { id: 'FR-03', name: 'Mont Blanc', country: 'FR' }, geometry: {} };
    expect(handler.onClick!({ lngLat: { lng: 6.5, lat: 45.5 } } as never, [hit] as never)).toBe(true);

    const [lngLat, , props] = host.popup.open.mock.calls[0];
    expect(lngLat).toEqual([6.5, 45.5]);
    expect(props.data).toMatchObject({
      regionId: 'FR-03',
      name: 'Mont Blanc',
      rating: { level: 3, problems: ['wind_slab'] },
    });
    props['onOpen-bulletin']();
    expect(Yetix.selectedBulletin).toEqual({ regionId: 'FR-03', name: 'Mont Blanc' });
    expect(host.popup.close).toHaveBeenCalled();
  });
  it('closes the popup on a click elsewhere, and does not take the clicks while hidden', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    bulletinsOverlay((text) => text).add(newMap() as never, anchors, host);
    const hit = { properties: { id: 'FR-03' }, geometry: {} };
    const click = (hits: unknown[]) =>
      host.handlers[0].onClick!({ lngLat: { lng: 6, lat: 45 } } as never, hits as never);
    expect(click([hit])).toBe(false);

    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect(click([hit])).toBe(true);
    expect(click([])).toBe(false);
    expect(host.popup.close).toHaveBeenCalledOnce();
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
