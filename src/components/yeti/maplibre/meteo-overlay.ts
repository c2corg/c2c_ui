// The meteo tab: a click on the map, while it is open, puts a marker there and tells the tab the place (its forecast)
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { computed, watch } from 'vue';

import { overlayScope, type OverlayHost, type YetiOverlay, visibility } from './overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';

const MARKER = 'yeti-meteo-marker';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export function meteoOverlay(): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      base.start(map, () => {
        base.addSource(map, MARKER, { type: 'geojson', data: EMPTY });
        // the orange disc with a white dot at its heart
        base.addLayer(
          map,
          {
            id: MARKER,
            type: 'circle',
            source: MARKER,
            layout: { visibility: 'none' },
            paint: {
              'circle-radius': 8,
              'circle-color': 'orangered',
              'circle-stroke-color': 'rgba(0, 0, 0, 0.75)',
              'circle-stroke-width': 1,
            },
          },
          anchors.top
        );
        base.addLayer(
          map,
          {
            id: `${MARKER}-dot`,
            type: 'circle',
            source: MARKER,
            layout: { visibility: 'none' },
            paint: { 'circle-radius': 2, 'circle-color': 'white' },
          },
          anchors.top
        );

        const meteoTab = computed(() => (Yetix.tabs as { id?: string }[])[Yetix.activeTab]?.id === 'meteo');
        watch(
          meteoTab,
          (open) => {
            for (const id of [MARKER, `${MARKER}-dot`]) map.setLayoutProperty(id, 'visibility', visibility(open));
          },
          { immediate: true }
        );

        // the last of the handlers: what is under the click has it first
        base.addHandler(host, {
          priority: 90,
          onClick(event) {
            if (!meteoTab.value) return false;
            const { lng, lat } = event.lngLat;
            (map.getSource(MARKER) as GeoJSONSource).setData({
              type: 'FeatureCollection',
              features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } }],
            });
            yetixEvents.emit('lon-lat', { lon: Number(lng.toFixed(5)), lat: Number(lat.toFixed(5)) });
            return true;
          },
        });
      });
    },
    remove: () => base.stop(),
  };
}
