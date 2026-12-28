// The public transport lines and stops (transport.ts) over the base layer, under the documents, and a card of the one
// under a click, with its timetable, in the sheet of the map. Off by default; offered on the maps of the documents, the
// lists and /map (the `transport-overlay` of C2cMap) where the tiles are configured; whether they are shown is kept by
// the Yetix store, as for the other overlays of the panel (default-overlays.ts)
import type { ExpressionSpecification, Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl';
import { watch } from 'vue';

import TransportInformation from './TransportInformation.vue';
import type { MapAnchors } from './map-extension';
import {
  describeTransportFeature,
  TRANSPORT_ATTRIBUTIONS,
  TRANSPORT_LINES_LAYER,
  TRANSPORT_MAX_ZOOM,
  TRANSPORT_MIN_ZOOM,
  TRANSPORT_STOPS_LAYER,
  transportColourExpression,
  transportDashExpression,
  transportTilesUrl,
} from './transport';

import { overlayScope, type OverlayHost, visibility, type YetiOverlay } from '@/components/yeti/maplibre/overlay';
import { useYetixStore } from '@/components/yeti/yetix';

export const TRANSPORT_SOURCE = 'transport';
export const TRANSPORT_LINES = 'transport-lines';
export const TRANSPORT_STOPS = 'transport-stops';

// Before the sensitive areas (48), which would take the clicks on the lines that cross them, and before the points of
// CampTopo (51), whose stations are those of the stops. A document or a track under the pointer keeps the click
export const TRANSPORT_PRIORITY = 46;

// the stations are seen from further than the stops of the buses
const STATIONS_MIN_ZOOM = 11;
const STOPS_MIN_ZOOM = 12;
const LINE_NAMES_MIN_ZOOM = 12;
const STOP_NAMES_MIN_ZOOM = 15;

const FONT = ['RobotoRegular-NotoSansRegular'];

// the line under the pointer or whose card is open is wider
const lineWidth = (more: number): ExpressionSpecification => {
  const width = (value: number): ExpressionSpecification => [
    '+',
    value + more,
    [
      'case',
      ['any', ['boolean', ['feature-state', 'hover'], false], ['boolean', ['feature-state', 'selected'], false]],
      2.5,
      0,
    ],
  ];
  return ['interpolate', ['linear'], ['zoom'], 8, width(1.8), 12, width(2.5), 14, width(3.5)];
};

export function transportOverlay(): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      const url = transportTilesUrl();
      if (!url) return;
      base.start(map, () => {
        base.addSource(map, TRANSPORT_SOURCE, {
          type: 'vector',
          tiles: [url],
          minzoom: TRANSPORT_MIN_ZOOM,
          maxzoom: TRANSPORT_MAX_ZOOM,
        });
        const hidden = { visibility: 'none' as const };
        const lines = { source: TRANSPORT_SOURCE, 'source-layer': TRANSPORT_LINES_LAYER, minzoom: TRANSPORT_MIN_ZOOM };
        const stops = { source: TRANSPORT_SOURCE, 'source-layer': TRANSPORT_STOPS_LAYER };
        const text = { 'text-color': '#111111', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 };
        const layers: [Parameters<MapLibreMap['addLayer']>[0], string | undefined][] = [
          [
            {
              ...lines,
              id: 'transport-lines-casing',
              type: 'line',
              layout: { ...hidden, 'line-join': 'round' },
              paint: { 'line-color': '#ffffff', 'line-opacity': 0.9, 'line-width': lineWidth(2.5) },
            },
            anchors.lines,
          ],
          [
            {
              ...lines,
              id: TRANSPORT_LINES,
              type: 'line',
              layout: { ...hidden, 'line-join': 'round' },
              paint: {
                'line-color': transportColourExpression,
                'line-width': lineWidth(0),
                'line-dasharray': transportDashExpression,
              },
            },
            anchors.lines,
          ],
          [
            {
              ...lines,
              id: 'transport-lines-names',
              type: 'symbol',
              minzoom: LINE_NAMES_MIN_ZOOM,
              layout: {
                ...hidden,
                'symbol-placement': 'line',
                'text-field': ['get', 'ref'],
                'text-font': FONT,
                'text-size': 12,
              },
              paint: text,
            },
            anchors.lines,
          ],
          [
            {
              ...stops,
              id: TRANSPORT_STOPS,
              type: 'circle',
              minzoom: STATIONS_MIN_ZOOM,
              filter: ['any', ['>=', ['zoom'], STOPS_MIN_ZOOM], ['in', 'train', ['coalesce', ['get', 'modes'], '']]],
              layout: hidden,
              paint: {
                'circle-radius': ['step', ['zoom'], 4, 14, 5],
                'circle-color': '#ffffff',
                'circle-stroke-color': '#2d3748',
                'circle-stroke-width': 2,
              },
            },
            anchors.points,
          ],
          [
            {
              ...stops,
              id: 'transport-stops-names',
              type: 'symbol',
              minzoom: STOP_NAMES_MIN_ZOOM,
              layout: {
                ...hidden,
                'text-field': ['get', 'name'],
                'text-font': FONT,
                'text-size': 12,
                'text-anchor': 'bottom',
                'text-offset': [0, -0.7],
              },
              paint: text,
            },
            anchors.points,
          ],
        ];
        for (const [layer, before] of layers) base.addLayer(map, layer, before);

        // switched on (the store, shared by the maps) and offered by this one
        const shown = () => Yetix.showTransport && host.transportOverlay();

        // the line under the pointer, and the one whose card is open
        const highlighted: { hover?: string | number; selected?: string | number } = {};
        function highlight(state: 'hover' | 'selected', id?: string | number) {
          const previous = highlighted[state];
          if (previous === id) return;
          const target = { source: TRANSPORT_SOURCE, sourceLayer: TRANSPORT_LINES_LAYER };
          if (previous !== undefined) map.setFeatureState({ ...target, id: previous }, { [state]: false });
          if (id !== undefined) map.setFeatureState({ ...target, id }, { [state]: true });
          highlighted[state] = id;
        }
        // only the cursor set here is taken away, not that of another overlay
        let hovering = false;
        function unhover() {
          highlight('hover');
          if (!hovering) return;
          hovering = false;
          map.getCanvas().style.cursor = '';
        }

        const close = () => host.sheet.close(TransportInformation);
        watch(
          shown,
          (show) => {
            for (const [{ id }] of layers) map.setLayoutProperty(id, 'visibility', visibility(show));
            host.setAttributions(TRANSPORT_SOURCE, show ? TRANSPORT_ATTRIBUTIONS : []);
            if (!show) {
              unhover();
              close();
            }
          },
          { immediate: true }
        );
        base.onRemove(() => {
          close();
          host.setAttributions(TRANSPORT_SOURCE, []);
        });

        // the stops are over the lines: a stop first, wherever the lines of the tolerance are
        const pick = (event: MapMouseEvent, hits: MapGeoJSONFeature[]) =>
          shown() && hits.length && !host.hasDocumentAt(event)
            ? (hits.find((hit) => hit.layer.id === TRANSPORT_STOPS) ?? hits[0])
            : undefined;
        const lineId = (hit: MapGeoJSONFeature) => (hit.layer.id === TRANSPORT_LINES ? hit.id : undefined);

        base.addHandler(host, {
          priority: TRANSPORT_PRIORITY,
          layers: [TRANSPORT_STOPS, TRANSPORT_LINES],
          onClick(event, hits) {
            const hit = pick(event, hits);
            if (!hit) return false;
            const id = lineId(hit);
            highlight('selected', id);
            // the card gone, by any way, the line is as the others
            const onClosed = () => {
              if (highlighted.selected === id) highlight('selected');
            };
            host.sheet.open(
              TransportInformation,
              { feature: describeTransportFeature(hit, event.lngLat), onClosed },
              event
            );
            return true;
          },
          onHover(event, hits) {
            const hit = pick(event, hits);
            if (!hit) {
              unhover();
              return false;
            }
            highlight('hover', lineId(hit));
            hovering = true;
            map.getCanvas().style.cursor = 'pointer';
            return true;
          },
        });
      });
    },
    remove: () => base.stop(),
  };
}
