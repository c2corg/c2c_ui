import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { fakeHost } from './overlay-test-utils';
import { routeOverlay } from './route-overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';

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

const line = (lon: number) => [
  [lon, 45, 1000],
  [lon + 0.1, 45.1, 1100],
];
const collection = (map: FakeMap) => map.data['yeti-route'] as GeoJSON.FeatureCollection;

beforeEach(resetMocks);
afterEach(() => {
  yetixEvents.all.clear();
  vi.restoreAllMocks();
});

describe('routeOverlay', () => {
  it('draws the lines of the route under the waypoints, and hides them while the editor draws them', async () => {
    const map = newMap();
    const Yetix = useYetixStore();
    Yetix.setFeatures([line(6)]);
    routeOverlay((text) => text).add(map as never, anchors, fakeHost());

    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'filter-outline',
      'documents',
      'yeti-route-casing',
      'yeti-route-highlight',
      'yeti-route-line',
      'points',
    ]);
    expect(collection(map).features).toHaveLength(1);
    expect(map.layout['yeti-route-line'].visibility).toBe('visible');

    Yetix.setFeatures([line(6), line(7)]);
    await nextTick();
    expect(collection(map).features).toHaveLength(2);

    Yetix.setEditMode(true);
    await nextTick();
    expect(map.layout['yeti-route-line'].visibility).toBe('none');
    Yetix.setEditMode(false);
    await nextTick();
    expect(map.layout['yeti-route-line'].visibility).toBe('visible');
  });
  it('adds the line a panel gives, a winter route for instance, as chunks of the route', () => {
    const Yetix = useYetixStore();
    Yetix.setFeatures([line(6)]);
    routeOverlay((text) => text).add(newMap() as never, anchors, fakeHost());

    yetixEvents.emit('addFeature', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiLineString', coordinates: [line(7), [[8, 45]], line(9)] },
    });
    expect(Yetix.features).toHaveLength(3);
    expect(Yetix.features[1]).toEqual([
      [7, 45, 1000],
      [7.1, 45.1, 1100],
    ]);

    // not a line: nothing
    yetixEvents.emit('addFeature', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [1, 2] },
    });
    expect(Yetix.features).toHaveLength(3);
  });
  it('removes the line of a place, and asks before it removes the last one', () => {
    const Yetix = useYetixStore();
    Yetix.setFeatures([line(6), line(7)]);
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false);
    routeOverlay((text) => text).add(newMap() as never, anchors, fakeHost());

    yetixEvents.emit('removeFeature', 0);
    expect(Yetix.features).toEqual([line(7)]);
    expect(confirmation).not.toHaveBeenCalled();

    yetixEvents.emit('removeFeature', 0);
    expect(confirmation).toHaveBeenCalledOnce();
    expect(Yetix.features).toHaveLength(1);

    confirmation.mockReturnValue(true);
    yetixEvents.emit('removeFeature', 0);
    expect(Yetix.features).toEqual([]);
  });
  it('removes the whole route', () => {
    const Yetix = useYetixStore();
    Yetix.setFeatures([line(6), line(7)]);
    routeOverlay((text) => text).add(newMap() as never, anchors, fakeHost());
    yetixEvents.emit('removeFeatures');
    expect(Yetix.features).toEqual([]);
  });
  it('highlights the line under the list hovered', () => {
    const Yetix = useYetixStore();
    Yetix.setFeatures([line(6), line(7)]);
    const map = newMap();
    routeOverlay((text) => text).add(map as never, anchors, fakeHost());

    yetixEvents.emit('showFeature', 1);
    expect(map.featureStates['yeti-route'][1]).toEqual({ highlight: true });
    yetixEvents.emit('hideFeature', 1);
    expect(map.featureStates['yeti-route'][1]).toEqual({ highlight: false });
  });
  it('fits the map to the whole route', () => {
    const Yetix = useYetixStore();
    const map = newMap();
    const fit = vi.spyOn(map, 'fitBounds');
    routeOverlay((text) => text).add(map as never, anchors, fakeHost());

    yetixEvents.emit('fit-map-to-features');
    expect(fit).not.toHaveBeenCalled();

    Yetix.setFeatures([line(6), line(8)]);
    yetixEvents.emit('fit-map-to-features');
    expect(fit).toHaveBeenCalledWith([6, 45, 8.1, 45.1], expect.objectContaining({ padding: 50 }));
  });
  it('takes all it added away, and stops listening to the panels', () => {
    const map = newMap();
    const overlay = routeOverlay((text) => text);
    overlay.add(map as never, anchors, fakeHost());
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    ['addFeature', 'removeFeature', 'removeFeatures', 'showFeature', 'hideFeature', 'fit-map-to-features'].forEach(
      (event) => expect(yetixEvents.all.get(event) ?? []).toHaveLength(0)
    );
  });
});
