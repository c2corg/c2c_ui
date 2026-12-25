import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { meteoOverlay } from './meteo-overlay';
import { fakeHost } from './overlay-test-utils';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };
const newMap = () =>
  new FakeMap({
    container: document.createElement('div'),
    style: { version: 8, sources: {}, layers: [{ id: 'filter-outline', type: 'line', source: 's' }] },
  } as never);

beforeEach(resetMocks);
afterEach(() => vi.restoreAllMocks());

describe('meteoOverlay', () => {
  it('puts a marker where the map is clicked, and tells the tab, only while the meteo tab is open', async () => {
    const map = newMap();
    const host = fakeHost();
    const Yetix = useYetixStore();
    const emitted = vi.spyOn(yetixEvents, 'emit');
    meteoOverlay().add(map as never, anchors, host);
    const [handler] = host.handlers;
    const event = { lngLat: { lng: 6.123456789, lat: 45.987654321 } } as never;

    expect(map.layout['yeti-meteo-marker'].visibility).toBe('none');
    expect(handler.onClick!(event, [] as never)).toBe(false);
    expect(handler.takesAllClicks!()).toBe(false);
    expect(emitted).not.toHaveBeenCalled();

    Yetix.setTabs([
      { id: 'risk', icon: 'a' },
      { id: 'meteo', icon: 'b' },
    ]);
    Yetix.setActiveTab(1);
    await nextTick();
    expect(map.layout['yeti-meteo-marker'].visibility).toBe('visible');
    expect(handler.onClick!(event, [] as never)).toBe(true);
    expect(handler.takesAllClicks!()).toBe(true);
    expect(emitted).toHaveBeenCalledWith('lon-lat', { lon: 6.12346, lat: 45.98765 });
    expect((map.data['yeti-meteo-marker'] as GeoJSON.FeatureCollection).features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [6.123456789, 45.987654321],
    });
  });
  it('takes all it added away', () => {
    const map = newMap();
    const host = fakeHost();
    const overlay = meteoOverlay();
    overlay.add(map as never, anchors, host);
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline']);
    expect(host.handlers).toEqual([]);
  });
});
