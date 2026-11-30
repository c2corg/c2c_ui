<template>
  <div class="panorama-mini-map">
    <div ref="mapElement" class="panorama-mini-map-canvas" />
    <!-- choosing a point: the point is under the cross, the map moves under it -->
    <div v-if="picker" class="panorama-mini-map-cross" aria-hidden="true" />
    <!-- eslint-disable-next-line vue/no-v-html: our own constants (map-layers.ts) -->
    <div class="panorama-mini-map-credits" v-html="layer.attribution" />
  </div>
</template>

<script setup lang="ts">
import type { Feature, Polygon } from 'geojson';
import { type GeoJSONSource, Map as MapLibreMap, Marker, type RasterSourceSpecification } from 'maplibre-gl';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import type { MapLayer } from './map-layers';

// The viewpoint of the panorama on a small map (MapPanorama.vue), with what is in view: a click on the map, or a drag of
// its marker, moves it
const props = defineProps<{
  lon: number;
  lat: number;
  layer: MapLayer;
  /** The direction in the middle of the view and its width, radians */
  azimuth: number;
  field: number;
  /** Choosing a point (the whole screen of a phone): the point is the centre, under a cross */
  picker?: boolean;
}>();
const emit = defineEmits<{ move: [lon: number, lat: number] }>();

// the view drawn this far (m): about a third of the small map at its zoom
const VIEW_LENGTH = 3_000;
const ZOOM = 12;
const COLOR = '#f93';

const mapElement = ref<HTMLDivElement>();
// not reactive: Vue proxies break WebGL map objects
let map: MapLibreMap | null = null;
let marker: Marker | null = null;

// the tiles of a base layer of the map
function rasterSource(layer: MapLayer): RasterSourceSpecification {
  return {
    type: 'raster',
    tiles: layer.tiles,
    tileSize: layer.tileSize ?? 256,
    maxzoom: layer.maxzoom,
    ...(layer.minzoom !== undefined ? { minzoom: layer.minzoom } : {}),
    ...(layer.bounds ? { bounds: layer.bounds } : {}),
  };
}

// the wedge of the view, from the point
function viewWedge(): Feature<Polygon> {
  const cosLat = Math.cos((props.lat * Math.PI) / 180);
  const at = (azimuth: number): [number, number] => [
    props.lon + (VIEW_LENGTH * Math.sin(azimuth)) / (111_195 * cosLat),
    props.lat + (VIEW_LENGTH * Math.cos(azimuth)) / 111_195,
  ];
  const field = Math.min(props.field, 2 * Math.PI - 0.01);
  const arc = Array.from({ length: 17 }, (_, i) => at(props.azimuth - field / 2 + (field * i) / 16));
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[props.lon, props.lat], ...arc, [props.lon, props.lat]]] },
  };
}

onMounted(() => {
  const { layer } = props;
  try {
    map = new MapLibreMap({
      container: mapElement.value!,
      center: [props.lon, props.lat],
      zoom: props.picker ? ZOOM + 1 : ZOOM,
      // the credits under it, smaller than the control of MapLibre
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      style: {
        version: 8,
        sources: {
          base: rasterSource(layer),
          view: { type: 'geojson', data: viewWedge() },
        },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#e6eef5' } },
          { id: 'base', type: 'raster', source: 'base' },
          { id: 'view', type: 'fill', source: 'view', paint: { 'fill-color': COLOR, 'fill-opacity': 0.35 } },
          { id: 'view-line', type: 'line', source: 'view', paint: { 'line-color': COLOR, 'line-width': 2 } },
        ],
      },
    });
  } catch {
    // no WebGL 2: no small map
    return;
  }
  map.touchZoomRotate.disableRotation();
  map.once('load', () => {
    styleLoaded = true;
    showLayer();
  });
  // choosing a point: the point of now stays drawn (the view from it), the centre is the new one
  if (props.picker) return;
  marker = new Marker({ color: COLOR, draggable: true }).setLngLat([props.lon, props.lat]).addTo(map);
  marker.on('dragend', () => {
    const { lng, lat } = marker!.getLngLat();
    emit('move', lng, lat);
  });
  map.on('click', (event) => emit('move', event.lngLat.lng, event.lngLat.lat));
});

defineExpose({
  /** The centre of the map: the point chosen */
  center: (): [number, number] | null => {
    if (!map) return null;
    const { lng, lat } = map.getCenter();
    return [lng, lat];
  },
});

watch(
  () => [props.lon, props.lat],
  () => {
    marker?.setLngLat([props.lon, props.lat]);
    map?.easeTo({ center: [props.lon, props.lat] });
  }
);

watch(
  () => [props.lon, props.lat, props.azimuth, props.field],
  () => (map?.getSource('view') as GeoJSONSource | undefined)?.setData(viewWedge())
);

// another base layer chosen meanwhile (the map of the page goes back in the history): its tiles, once the style is
// loaded (`load` comes once; `isStyleLoaded()` is also false while tiles load, it cannot tell)
let styleLoaded = false;
let shownLayer: MapLayer = props.layer;
function showLayer() {
  if (!map || !styleLoaded || shownLayer === props.layer) return;
  shownLayer = props.layer;
  map.removeLayer('base');
  map.removeSource('base');
  map.addSource('base', rasterSource(props.layer));
  map.addLayer({ id: 'base', type: 'raster', source: 'base' }, 'view');
}
watch(() => props.layer, showLayer);

onBeforeUnmount(() => map?.remove());
</script>

<style scoped>
.panorama-mini-map {
  position: relative;
  width: 100%;
  height: 100%;
}

.panorama-mini-map-canvas {
  width: 100%;
  height: 100%;
}

.panorama-mini-map-cross {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2.4em;
  height: 2.4em;
  transform: translate(-50%, -50%);
  pointer-events: none;
  background:
    linear-gradient(#f93, #f93) center / 2px 100% no-repeat,
    linear-gradient(#f93, #f93) center / 100% 2px no-repeat;
  filter: drop-shadow(0 0 1px white) drop-shadow(0 0 1px white);
}

.panorama-mini-map-credits {
  position: absolute;
  right: 0;
  bottom: 0;
  max-width: 100%;
  padding: 0 0.3em;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.75);
  color: #333;
  font-size: 0.6rem;
  white-space: nowrap;
  text-overflow: ellipsis;

  :deep(a) {
    color: inherit;
  }
}
</style>
