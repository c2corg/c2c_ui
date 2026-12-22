// The airspaces of openAIP (airspaces.ts): the vector tiles of the API under the lines of the documents, a light fill
// and an outline in the colour of their family, and a card of those under a click. Off by default; offered on the maps
// of paragliding, the outings and /map (the `airspaces-overlay` of C2cMap); whether they are shown is kept by the Yetix
// store, as for the other overlays of the panel (default-overlays.ts)
import type { Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl';
import { watch } from 'vue';

import AirspaceInformation from './AirspaceInformation.vue';
import {
  AIRSPACES_ATTRIBUTION,
  AIRSPACES_MAX_ZOOM,
  AIRSPACES_MIN_ZOOM,
  AIRSPACES_SOURCE_LAYER,
  airspaceColorExpression,
  airspacesTilesUrl,
  airspacesUnder,
} from './airspaces';
import type { MapAnchors } from './map-extension';

import { overlayScope, type OverlayHost, visibility, type YetiOverlay } from '@/components/yeti/maplibre/overlay';
import { useYetixStore } from '@/components/yeti/yetix';

export const AIRSPACES_SOURCE = 'airspaces';
export const AIRSPACES_FILL = 'airspaces-fill';
export const AIRSPACES_LINE = 'airspaces-line';

// After the documents (100): their handler lets every click go on, and an airspace is under most of them. A document or
// a track under the pointer keeps the click; a sensitive area too (48, before)
export const AIRSPACES_PRIORITY = 110;

export function airspacesOverlay(): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      base.start(map, () => {
        base.addSource(map, AIRSPACES_SOURCE, {
          type: 'vector',
          tiles: [airspacesTilesUrl()],
          minzoom: AIRSPACES_MIN_ZOOM,
          maxzoom: AIRSPACES_MAX_ZOOM,
        });
        const common = {
          source: AIRSPACES_SOURCE,
          'source-layer': AIRSPACES_SOURCE_LAYER,
          minzoom: AIRSPACES_MIN_ZOOM,
          layout: { visibility: 'none' as const },
        };
        // over the slopes and the sensitive areas, under the documents: light, the map stays readable under several
        base.addLayer(
          map,
          {
            ...common,
            id: AIRSPACES_FILL,
            type: 'fill',
            paint: { 'fill-color': airspaceColorExpression, 'fill-opacity': 0.08 },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            ...common,
            id: AIRSPACES_LINE,
            type: 'line',
            paint: { 'line-color': airspaceColorExpression, 'line-width': 1.5, 'line-opacity': 0.8 },
          },
          anchors.overlays
        );

        // switched on (the store, shared by the maps) and offered by this one
        const shown = () => Yetix.showAirspaces && host.airspacesOverlay();
        // the owner of the popup: hiding the layer closes its card, not that of another
        const owner = Symbol(AIRSPACES_SOURCE);
        const close = () => {
          if (host.popup.isOpen(owner)) host.popup.close(owner);
        };
        watch(
          shown,
          (show) => {
            for (const id of [AIRSPACES_FILL, AIRSPACES_LINE]) {
              map.setLayoutProperty(id, 'visibility', visibility(show));
            }
            host.setAttributions(AIRSPACES_SOURCE, show ? [AIRSPACES_ATTRIBUTION] : []);
            if (!show) close();
          },
          { immediate: true }
        );
        base.onRemove(() => {
          close();
          host.setAttributions(AIRSPACES_SOURCE, []);
        });

        base.addHandler(host, {
          priority: AIRSPACES_PRIORITY,
          layers: [AIRSPACES_FILL],
          onClick(event: MapMouseEvent, hits: MapGeoJSONFeature[]) {
            // a click elsewhere, or on a document, closes the card of a previous one (the popup keeps it else)
            const airspaces = shown() && !host.hasDocumentAt(event) ? airspacesUnder(hits) : [];
            if (!airspaces.length) {
              close();
              return false;
            }
            host.popup.open(event.lngLat, AirspaceInformation, { airspaces }, owner);
            return true;
          },
        });
      });
    },
    remove: () => base.stop(),
  };
}
