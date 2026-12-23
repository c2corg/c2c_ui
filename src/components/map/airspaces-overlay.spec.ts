import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import AirspaceInformation from './AirspaceInformation.vue';
import { AIRSPACES_FILL, AIRSPACES_LINE, AIRSPACES_PRIORITY, airspacesOverlay } from './airspaces-overlay';
import type { MapAnchors } from './map-extension';
import { FakeMap, resetMocks } from './maplibre-mock';

import { fakeHost } from '@/components/yeti/maplibre/overlay-test-utils';
import { useYetixStore } from '@/components/yeti/yetix';
import config from '@/js/config';

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };
const newMap = () =>
  new FakeMap({
    container: document.createElement('div'),
    style: {
      version: 8,
      sources: {},
      layers: ['protection-fill', 'filter-outline', 'documents', 'points'].map((id) => ({
        id,
        type: 'line',
        source: 's',
      })),
    },
  } as never);

const event = { lngLat: { lng: 6.1, lat: 45.9 }, point: { x: 10, y: 10 }, originalEvent: {} } as never;
const hit = (id: string, lower: number) => ({
  properties: { openaip_id: id, name: id, type: 4, lower_value: lower, lower_unit: 1, lower_datum: 1 },
});

beforeEach(() => {
  resetMocks();
  useYetixStore().setShowAirspaces(false, false);
});
afterEach(() => vi.restoreAllMocks());

describe('airspacesOverlay', () => {
  it('adds the tiles of the API over the sensitive areas, under the documents, hidden', () => {
    const map = newMap();
    airspacesOverlay().add(map as never, anchors, fakeHost());
    expect(map.style.sources.airspaces).toEqual({
      type: 'vector',
      tiles: [`${config.urls.api}/airspaces/tiles/{z}/{x}/{y}.mvt`],
      minzoom: 5,
      maxzoom: 12,
    });
    expect(map.style.layers.map((layer) => layer.id)).toEqual([
      'protection-fill',
      AIRSPACES_FILL,
      AIRSPACES_LINE,
      'filter-outline',
      'documents',
      'points',
    ]);
    expect(map.style.layers.find((layer) => layer.id === AIRSPACES_FILL)).toMatchObject({
      'source-layer': 'airspaces',
      minzoom: 5,
    });
    expect(map.layout[AIRSPACES_FILL].visibility).toBe('none');
  });

  it('is shown when switched on on a map that offers it, credited to openAIP, and the choice kept', async () => {
    const map = newMap();
    const host = fakeHost();
    host.state.airspacesOverlay.value = false;
    const Yetix = useYetixStore();
    airspacesOverlay().add(map as never, anchors, host);
    Yetix.setShowAirspaces(true, false);
    await nextTick();
    expect(map.layout[AIRSPACES_FILL].visibility).toBe('none');
    expect(host.setAttributions).toHaveBeenLastCalledWith('airspaces', []);

    host.state.airspacesOverlay.value = true;
    await nextTick();
    expect(map.layout[AIRSPACES_FILL].visibility).toBe('visible');
    expect(map.layout[AIRSPACES_LINE].visibility).toBe('visible');
    expect(host.setAttributions).toHaveBeenLastCalledWith('airspaces', [expect.stringContaining('openAIP')]);

    Yetix.setShowAirspaces(false, false);
    await nextTick();
    expect(map.layout[AIRSPACES_FILL].visibility).toBe('none');
    expect(host.setAttributions).toHaveBeenLastCalledWith('airspaces', []);
  });

  it('opens the card of the airspaces under a click in the sheet, after the documents, lowest first', async () => {
    const host = fakeHost();
    airspacesOverlay().add(newMap() as never, anchors, host);
    const [handler] = host.handlers;
    expect(handler).toMatchObject({ priority: AIRSPACES_PRIORITY, layers: [AIRSPACES_FILL] });
    expect(AIRSPACES_PRIORITY).toBeGreaterThan(100);
    const click = (hits: unknown[]) => handler.onClick!(event, hits as never);

    // hidden: the click is not for it
    expect(click([hit('tma', 4500)])).toBe(false);
    expect(host.sheet.open).not.toHaveBeenCalled();

    useYetixStore().setShowAirspaces(true, false);
    await flushPromises();
    expect(click([hit('tma', 4500), hit('ctr', 2000), hit('tma', 4500)])).toBe(true);
    expect(host.sheet.open).toHaveBeenCalledWith(
      AirspaceInformation,
      { airspaces: [expect.objectContaining({ openaip_id: 'ctr' }), expect.objectContaining({ openaip_id: 'tma' })] },
      event
    );
    // in the sheet, not in a popup over the map
    expect(host.popup.open).not.toHaveBeenCalled();

    // nothing there, or a document over it: the click is not for it
    expect(click([])).toBe(false);
    host.hasDocumentAt.mockReturnValue(true);
    expect(click([hit('tma', 4500)])).toBe(false);
    expect(host.sheet.open).toHaveBeenCalledTimes(1);
  });

  it('leaves the card of a sensitive area open, when it is hidden', async () => {
    const host = fakeHost();
    airspacesOverlay().add(newMap() as never, anchors, host);
    const Yetix = useYetixStore();
    Yetix.setShowAirspaces(true, false);
    await nextTick();
    const another = {};
    host.sheet.open(another, {}, event);
    expect(host.handlers[0].onClick!(event, [] as never)).toBe(false);
    Yetix.setShowAirspaces(false, false);
    await nextTick();
    expect(host.sheet.card?.component).toBe(another);
  });

  it('closes its card when hidden or removed, and takes its credit away', async () => {
    const host = fakeHost();
    const Yetix = useYetixStore();
    const overlay = airspacesOverlay();
    const map = newMap();
    overlay.add(map as never, anchors, host);
    Yetix.setShowAirspaces(true, false);
    await nextTick();
    host.handlers[0].onClick!(event, [hit('ctr', 0)] as never);
    expect(host.sheet.card?.component).toBe(AirspaceInformation);
    Yetix.setShowAirspaces(false, false);
    await nextTick();
    expect(host.sheet.card).toBeNull();
    Yetix.setShowAirspaces(true, false);
    await nextTick();
    host.handlers[0].onClick!(event, [hit('ctr', 0)] as never);
    expect(host.sheet.card?.component).toBe(AirspaceInformation);

    overlay.remove();
    expect(host.sheet.card).toBeNull();
    expect(host.setAttributions).toHaveBeenLastCalledWith('airspaces', []);
    expect(host.handlers).toHaveLength(0);
    expect(map.getSource('airspaces')).toBeUndefined();
  });
});
