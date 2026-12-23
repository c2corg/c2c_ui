import { flushPromises } from '@vue/test-utils';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { coverageMask, coverageOverlay, viewIsCovered } from './coverage-overlay';
import { fakeHost } from './overlay-test-utils';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import http from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';

const box = (west: number, south: number, east: number, north: number): Feature<Polygon> => ({
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  },
});
const alps = box(6, 44, 8, 46);
const pyrenees = box(-1, 42, 3, 43);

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

beforeEach(resetMocks);
afterEach(() => vi.restoreAllMocks());

describe('coverageMask', () => {
  it('is the world with a hole for each area', () => {
    const mask = coverageMask([alps, pyrenees])!;
    expect(mask.geometry.type).toBe('Polygon');
    expect(mask.geometry.coordinates).toHaveLength(3);
  });
  it('is the whole world without area', () => {
    expect(coverageMask([])!.geometry.coordinates).toHaveLength(1);
  });
});

describe('viewIsCovered', () => {
  it('tells whether the view has some of the area, whatever its size', () => {
    expect(viewIsCovered([alps], [6.5, 44.5, 7, 45])).toBe(true);
    // the view around the area
    expect(viewIsCovered([alps], [0, 40, 20, 50])).toBe(true);
    expect(viewIsCovered([alps], [6.5, 46.5, 7, 47])).toBe(false);
  });
});

describe('coverageOverlay', () => {
  const areas = () =>
    vi
      .spyOn(http, 'get')
      .mockResolvedValue(httpResponse({ data: { type: 'FeatureCollection', features: [alps] } as FeatureCollection }));

  it('adds the mask, under the risk, the halo and the edge, hidden until asked', () => {
    areas();
    const map = newMap();
    coverageOverlay((text) => text).add(map as never, anchors, fakeHost());
    expect(map.style.layers.map((layer) => layer.id).slice(0, 3)).toEqual([
      'yeti-coverage-mask',
      'yeti-coverage-halo',
      'yeti-coverage-edge',
    ]);
    // from the zoom of OpenLayers 10
    expect((map.style.layers[0] as { maxzoom: number }).maxzoom).toBeCloseTo(9.05);
    expect(map.layout['yeti-coverage-mask'].visibility).toBe('none');
  });
  it('draws the area and whitens the rest when shown', async () => {
    areas();
    const Yetix = useYetixStore();
    const map = newMap();
    coverageOverlay((text) => text).add(map as never, anchors, fakeHost());
    await flushPromises();

    Yetix.setShowAreas(true);
    await nextTick();

    expect(map.layout['yeti-coverage-mask'].visibility).toBe('visible');
    expect(map.layout['yeti-coverage-halo'].visibility).toBe('visible');
    expect((map.data['yeti-coverage'] as FeatureCollection).features).toHaveLength(1);
    expect((map.data['yeti-coverage-mask'] as FeatureCollection).features[0].geometry).toMatchObject({
      type: 'Polygon',
    });
  });
  it('says the view is not covered, and covered again, as the map moves', async () => {
    areas();
    const Yetix = useYetixStore();
    const map = newMap();
    coverageOverlay((text) => text).add(map as never, anchors, fakeHost());
    await flushPromises();
    expect(Yetix.areaOk).toBe(true);

    map.extent = [0, 40, 1, 41];
    map.fire('moveend');
    expect(Yetix.areaOk).toBe(false);

    map.extent = [6.5, 44.5, 7, 45];
    map.fire('moveend');
    expect(Yetix.areaOk).toBe(true);
  });
  it('offers its button, disabled where the zoom is too high', () => {
    areas();
    const Yetix = useYetixStore();
    coverageOverlay((text) => text).add(newMap() as never, anchors, fakeHost());
    expect(Yetix.yetiLayersSelector[1]).toMatchObject({ title: 'Extent', disabled: { condition: false } });
    Yetix.setMapZoom(12);
    return nextTick().then(() => expect(Yetix.yetiLayersSelector[1].disabled?.condition).toBe(true));
  });
  it('does not refuse the view when the areas cannot be loaded, and leaves nothing behind', async () => {
    vi.spyOn(http, 'get').mockRejectedValue(new Error('Network Error'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Yetix = useYetixStore();
    const map = newMap();
    const overlay = coverageOverlay((text) => text);
    overlay.add(map as never, anchors, fakeHost());
    await flushPromises();
    expect(Yetix.areaOk).toBe(true);

    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    expect(map.listeners.get('moveend')).toEqual([]);
  });
});
