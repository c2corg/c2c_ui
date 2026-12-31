// The route Yeti draws (Ma sortie): its lines over the documents, the one under the list hovered highlighted. While it
// is edited, the editor of C2cMap draws it instead (the `edit` prop, YetiMap.vue): these layers are hidden. The
// panels talk to it through the Yeti events: a line to add or remove, the map to fit to the route
import type { Feature, FeatureCollection } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { watch } from 'vue';

import { overlayScope, type Translate, visibility, type YetiOverlay } from './overlay';
import { routeBounds, routeLinesOf } from './route-edit';

import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import type { RouteLine } from '@/components/yeti/yetix-types';

const ROUTE = 'yeti-route';
const CASING = `${ROUTE}-casing`;
const HIGHLIGHT = `${ROUTE}-highlight`;
const LINE = `${ROUTE}-line`;
const LAYERS = [CASING, HIGHLIGHT, LINE];

// the colours of the route, as they were
const COLOR = 'hsl(60, 100%, 50%)';
const COLOR_DARK = 'hsl(60, 100%, 20%)';
const WIDTH = 5;

const collection = (lines: RouteLine[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: lines.map((coordinates, id) => ({
    type: 'Feature',
    id,
    properties: {},
    geometry: { type: 'LineString', coordinates },
  })),
});

export function routeOverlay($gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors) {
      base.start(map, () => {
        base.addSource(map, ROUTE, { type: 'geojson', data: collection([]) });
        const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
        base.addLayer(
          map,
          {
            id: CASING,
            type: 'line',
            source: ROUTE,
            layout: round,
            paint: { 'line-color': COLOR_DARK, 'line-width': WIDTH + 2 },
          },
          anchors.points
        );
        base.addLayer(
          map,
          {
            id: HIGHLIGHT,
            type: 'line',
            source: ROUTE,
            layout: round,
            paint: {
              'line-color': 'hsla(28, 100%, 55%, 0.8)',
              'line-width': 16,
              'line-opacity': ['case', ['boolean', ['feature-state', 'highlight'], false], 1, 0],
            },
          },
          anchors.points
        );
        base.addLayer(
          map,
          { id: LINE, type: 'line', source: ROUTE, layout: round, paint: { 'line-color': COLOR, 'line-width': WIDTH } },
          anchors.points
        );

        // the lines of the store (the editor draws them while editing)
        watch(
          () => Yetix.features,
          (lines) => (map.getSource(ROUTE) as GeoJSONSource).setData(collection(lines)),
          { immediate: true }
        );
        watch(
          () => Yetix.editMode,
          (editing) => LAYERS.forEach((id) => map.setLayoutProperty(id, 'visibility', visibility(!editing))),
          { immediate: true }
        );

        // what the panels ask, through the Yeti events
        const highlight = (index: number, on: boolean) => {
          map.setFeatureState({ source: ROUTE, id: index }, { highlight: on });
        };
        const handlers: [string, (payload: never) => void][] = [
          // a winter route, or any GeoJSON line, is added as chunks of the route
          [
            'addFeature',
            (feature: Feature) => {
              const lines = routeLinesOf(feature?.geometry as Parameters<typeof routeLinesOf>[0]);
              if (lines.length) Yetix.setFeatures([...Yetix.features, ...lines]);
            },
          ],
          [
            'removeFeature',
            (index: number) => {
              // the last line left: the route is then removed, which is asked about
              if (Yetix.features.length === 1 && !confirm($gettext('Confirm delete'))) return;
              Yetix.setFeatures(Yetix.features.filter((_, i) => i !== index));
            },
          ],
          ['removeFeatures', () => Yetix.setFeatures([])],
          ['showFeature', (index: number) => highlight(index, true)],
          ['hideFeature', (index: number) => highlight(index, false)],
          [
            'fit-map-to-features',
            () => {
              const bounds = routeBounds(Yetix.features);
              // the whole route, however long: no minimum zoom cuts it
              if (bounds) map.fitBounds(bounds, { padding: 50, maxZoom: 17, bearing: map.getBearing() });
            },
          ],
        ];
        // the type of the events is any: each handler gets what its panel gives
        handlers.forEach(([event, handler]) => {
          yetixEvents.on(event, handler as never);
          base.onRemove(() => yetixEvents.off(event, handler as never));
        });
      });
    },
    remove: () => base.stop(),
  };
}
