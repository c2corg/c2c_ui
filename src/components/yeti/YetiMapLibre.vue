<template>
  <div class="column map-container">
    <div class="yeti-map">
      <!-- the shared map: its layer panel is the one of the Layers tab (YetiView), the 3D view, the place search and the
           geolocation are its own. What Yeti draws on it: the overlays, added when it is loaded (#5648) -->
      <c2c-map
        ref="map"
        show3d
        show-recenter-on
        show-center-on-geolocation
        remember-settings
        :settings-key="YETI_SETTINGS_KEY"
        :layer-panel-target="`#${YETI_LAYER_PANEL_ID}`"
        @loaded="onLoaded"
        @zoom="onZoom"
      >
        <template #layer-sections><yeti-layer-sections /></template>
      </c2c-map>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl';
import { getCurrentInstance, onBeforeUnmount, useTemplateRef } from 'vue';
import { useRoute } from 'vue-router';

import C2cMap from '@/components/map/C2cMap.vue';
import type { MapLoaded, MapPointerHandler } from '@/components/map/map-extension';
import YetiLayerSections from '@/components/yeti/maplibre/YetiLayerSections.vue';
import { createPopup } from '@/components/yeti/maplibre/popup';
import { yetiOverlays } from '@/components/yeti/maplibre/yeti-overlays';
import { migrateStoredLayers, YETI_LAYER_PANEL_ID, YETI_SETTINGS_KEY } from '@/components/yeti/yeti-maplibre';
import { useYetixStore } from '@/components/yeti/yetix';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { fromLonLat, toLonLat } from '@/js/geo/projection';
import { getPreferences } from '@/js/vue-plugins/local-storage';

const Yetix = useYetixStore();

// the position is stored under the name the component had, as that of the OpenLayers map: in EPSG:3857, and its zoom
const preferences = getPreferences('Yeti');
const route = useRoute();

const DEFAULT_CENTER = [6.25, 45.15];
const DEFAULT_ZOOM = 6;

// the zoom of OpenLayers, whose tiles are 256 pixels wide: Yeti's limits and its stored position are in it, MapLibre's
// are one less
const TILE_SIZE_ZOOM_OFFSET = 1;
const yetiZoom = (zoom: number) => Math.round((zoom + TILE_SIZE_ZOOM_OFFSET) * 10) / 10;

// the choices of the OpenLayers map, before the shared one reads its settings
migrateStoredLayers();

const mapElement = useTemplateRef<InstanceType<typeof C2cMap>>('map');

// the view of the last visit, unless the link says where to look (?bbox, which the map shows itself)
const { $gettext } = useGlobalProperties();
const appContext = getCurrentInstance()!.appContext;
const overlays = yetiOverlays($gettext);
onBeforeUnmount(() => overlays.forEach((overlay) => overlay.remove()));

function onLoaded({ map, anchors }: MapLoaded) {
  const host = {
    addPointerHandler: (handler: MapPointerHandler) => mapElement.value!.addPointerHandler(handler),
    popup: createPopup(map, appContext),
  };
  overlays.forEach((overlay) => overlay.add(map, anchors, host));
  if (!route.query.bbox) {
    const stored = preferences.get<{ center: number[]; zoom: number } | undefined>('yeti-map-position');
    map.jumpTo({
      center: (stored ? toLonLat(stored.center) : DEFAULT_CENTER) as [number, number],
      zoom: (stored?.zoom ?? DEFAULT_ZOOM) - TILE_SIZE_ZOOM_OFFSET,
    });
  }
  map.on('moveend', () => storePosition(map));
}

function storePosition(map: MapLibreMap) {
  const { lng, lat } = map.getCenter();
  preferences.set('yeti-map-position', { center: fromLonLat([lng, lat]), zoom: yetiZoom(map.getZoom()) });
}

// emitted at each move, only a change is told to the store
function onZoom(zoom: number) {
  if (Yetix.mapZoom !== yetiZoom(zoom)) Yetix.setMapZoom(yetiZoom(zoom));
}

// YetiView checks the extent of the risk
defineExpose({ getExtent: (projection?: string) => mapElement.value!.getExtent(projection) });
</script>

<style scoped>
@import '@/assets/css/media.css';

.yeti-map {
  width: 100%;
  height: 100%;
}

.map-container {
  position: relative;
  padding-left: 0;
}

@media screen and (--c2c-max-tablet) {
  .map-container {
    /* under the form, the page scrolls: most of the window, which leaves room for the bars of the phone layout */
    height: 75dvh;
    padding: 0;
  }
}

@media screen and (--c2c-min-tablet) {
  .map-container {
    min-height: 100%;
  }
}
</style>
