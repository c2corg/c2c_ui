import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';

import TransportInformation from './TransportInformation.vue';
import type { MapAnchors } from './map-extension';
import { FakeMap, resetMocks } from './maplibre-mock';
import { TRANSPORT_LINES, TRANSPORT_PRIORITY, TRANSPORT_STOPS, transportOverlay } from './transport-overlay';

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
      layers: ['filter-outline', 'documents', 'points'].map((id) => ({ id, type: 'line', source: 's' })),
    },
  } as never);

const event = { lngLat: { lng: 6.1, lat: 45.9 }, point: { x: 10, y: 10 }, originalEvent: {} } as never;
const line = (id: number) => ({
  id,
  layer: { id: TRANSPORT_LINES },
  sourceLayer: 'lines',
  geometry: { type: 'LineString', coordinates: [] },
  properties: { ref: 'Y02', mode: 'bus' },
});
const stop = {
  id: 1,
  layer: { id: TRANSPORT_STOPS },
  sourceLayer: 'stops',
  geometry: { type: 'Point', coordinates: [6.12, 45.92] },
  properties: { name: 'Gare', modes: 'bus' },
};

function setup(show = true) {
  const map = newMap();
  const host = fakeHost();
  const overlay = transportOverlay();
  useYetixStore().setShowTransport(show);
  overlay.add(map as never, anchors, host);
  const [handler] = host.handlers;
  return {
    map,
    host,
    overlay,
    click: (...hits: unknown[]) => handler.onClick!(event, hits as never),
    hover: (...hits: unknown[]) => handler.onHover!(event, hits as never),
  };
}

beforeEach(() => {
  resetMocks();
  config.urls.transportTiles = 'https://tiles.example.org/transport/';
});
afterEach(() => {
  delete config.urls.transportTiles;
  useYetixStore().setShowTransport(false);
});

describe('transportOverlay', () => {
  it('adds nothing where no server has the tiles', () => {
    delete config.urls.transportTiles;
    const { map, host } = setup();
    expect(map.getSource('transport')).toBeUndefined();
    expect(host.handlers).toHaveLength(0);
  });

  it('draws the lines under the documents, the stops under their markers', () => {
    const { map } = setup();
    expect(map.style.sources.transport).toMatchObject({
      tiles: ['https://tiles.example.org/transport/{z}/{x}/{y}.mvt'],
    });
    expect(map.style.layers.map(({ id }) => id)).toEqual([
      'filter-outline',
      'transport-lines-casing',
      TRANSPORT_LINES,
      'transport-lines-names',
      'documents',
      TRANSPORT_STOPS,
      'transport-stops-names',
      'points',
    ]);
  });

  it('is shown when switched on on a map that offers it, credited to its sources', async () => {
    const { map, host, click } = setup(false);
    expect(map.layout[TRANSPORT_LINES].visibility).toBe('none');
    expect(click(line(7))).toBe(false);

    useYetixStore().setShowTransport(true);
    await nextTick();
    expect(map.layout[TRANSPORT_LINES].visibility).toBe('visible');
    expect(map.layout[TRANSPORT_STOPS].visibility).toBe('visible');
    expect(host.setAttributions).toHaveBeenLastCalledWith('transport', [
      expect.stringContaining('OpenStreetMap'),
      expect.stringContaining('Navitia'),
    ]);

    host.state.transportOverlay.value = false;
    await nextTick();
    expect(map.layout[TRANSPORT_LINES].visibility).toBe('none');
    expect(host.setAttributions).toHaveBeenLastCalledWith('transport', []);
  });

  it('opens the card of a stop before that of the lines around it, at the place of the stop', () => {
    const { host, click } = setup();
    expect(host.handlers[0].priority).toBe(TRANSPORT_PRIORITY);
    expect(click(line(7), stop)).toBe(true);
    expect(host.sheet.card).toMatchObject({
      component: TransportInformation,
      props: { feature: { kind: 'stop', name: 'Gare', lon: 6.12, lat: 45.92 } },
    });
  });

  it('opens the card of a line at the place clicked, and highlights it until its card is gone', () => {
    const { map, host, click } = setup();
    click(line(7));
    expect(host.sheet.card?.props.feature).toMatchObject({ kind: 'line', ref: 'Y02', lon: 6.1, lat: 45.9 });
    expect(map.featureStates.transport[7].selected).toBe(true);
    const first = host.sheet.card!.props.onClosed as () => void;

    click(line(8));
    expect(map.featureStates.transport[7].selected).toBe(false);
    // the card of the first line, gone after the second one opened
    first();
    expect(map.featureStates.transport[8].selected).toBe(true);

    (host.sheet.card!.props.onClosed as () => void)();
    expect(map.featureStates.transport[8].selected).toBe(false);
  });

  it('leaves a document or a track its click and its hover', () => {
    const { map, host, click, hover } = setup();
    host.hasDocumentAt.mockReturnValue(true);
    expect(click(line(7))).toBe(false);
    expect(hover(line(7))).toBe(false);
    expect(host.sheet.open).not.toHaveBeenCalled();
    expect(map.featureStates.transport).toBeUndefined();
  });

  it('highlights the line under the pointer', () => {
    const { map, hover } = setup();
    expect(hover(line(7))).toBe(true);
    expect(map.featureStates.transport[7].hover).toBe(true);
    expect(map.getCanvas().style.cursor).toBe('pointer');
    expect(hover()).toBe(false);
    expect(map.featureStates.transport[7].hover).toBe(false);
    expect(map.getCanvas().style.cursor).toBe('');
  });

  it('closes its card when hidden, and takes all away with it', async () => {
    const { map, host, overlay, click } = setup();
    click(stop);
    useYetixStore().setShowTransport(false);
    await nextTick();
    expect(host.sheet.card).toBeNull();

    overlay.remove();
    expect(host.handlers).toHaveLength(0);
    expect(map.getSource('transport')).toBeUndefined();
  });
});
