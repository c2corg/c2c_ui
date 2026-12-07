// The map itself, for the component that owns it (C2cMap.vue, and the Yeti map next): the MapLibre map, created in the
// canvas of MapShell.vue and removed with the owner, its size, its full screen, its base layers and slopes
// (use-map-layers.ts), its 3D view (terrain, tilt, sky), its credits. The owner gives the rest of the style and the
// handlers of its features, which run in the order it gives; the features read the map from the context returned
// (map(), loaded()), never from a ref: Vue proxies break WebGL map objects.
import {
  type LayerSpecification,
  Map as MapLibreMap,
  type MapMouseEvent,
  type RasterTileSource,
  ScaleControl,
  setWorkerUrl,
  type SourceSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { computed, markRaw, onBeforeUnmount, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';

import { registerNoBlankProtocol } from '../map-3d-layers';
import { terrainSource } from '../map-3d-terrain';
import { fetchStyle, prepareVectorMap, vectorMaps } from '../map-3d-vector';
import {
  baseLayers,
  expertSlopesLayer,
  type MapLayer,
  mapSlopeLayers,
  orthoLayers,
  rasterSource,
  worldLayer,
} from '../map-layers';
import { ESLOPE_PALETTE, registerSlopesProtocol } from '../map-slopes';

import type { LegendEntry } from './MapLegend.vue';
import { type MapLayersOptions, useMapLayers, vectorLayers } from './use-map-layers';

import { type Extent, extentFromLonLat, extentToLonLat } from '@/js/geo/projection';
import { useOfflineStore } from '@/stores/offline';

setWorkerUrl(workerUrl);
registerNoBlankProtocol();
registerSlopesProtocol();

// the zooms of MapLibre are those of OpenLayers minus one (512 px tiles): the zooms of the OpenLayers map minus one
export const MIN_ZOOM_LEVEL = 13;
export const MAX_ZOOM = 18;
export const EXAGGERATION = 1.2;
// the 3D camera: fitBounds ignores the terrain, closer the camera can end up inside a mountain
const FIT_OPTIONS_3D = { padding: 80, maxZoom: 14 };
export const PITCH_3D = 60;

// The places of the layers added while the map is shown (addLayer), between the layers of the style: invisible layers
// the owner puts in its style (anchorLayer), from the bottom: over the base layers, the slopes and the protection areas
// (the names of a vector map in 3D, the overlays of Yeti); over the lines; over the points; over everything
export type MapAnchor = 'overlays' | 'lines' | 'points' | 'top';
export const anchorLayer = (anchor: MapAnchor): LayerSpecification => ({
  id: `anchor:${anchor}`,
  type: 'background',
  layout: { visibility: 'none' },
});

// the base layers with other tiles in 3D (tiles3d), drawn there by a layer of their own
const baseLayers3dTiles = baseLayers.filter((layer) => layer.tiles3d);
const layer3dId = (layer: MapLayer) => `${layer.title} 3D`;

/** A raster layer of the catalogue (map-layers.ts), hidden until shown */
export const rasterLayer = (layer: MapLayer, id = layer.title): LayerSpecification => ({
  id,
  type: 'raster',
  source: id,
  layout: { visibility: 'none' },
  paint: {
    'raster-opacity': layer.opacity ?? 1,
    // the expert slopes multiplied onto the map, whose lines and shading stay readable under their colours
    ...(layer === expertSlopesLayer && { 'raster-layer-blend': 'multiply' }),
  },
});

const WORLD_POLYGON: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-180, -85.06],
        [180, -85.06],
        [180, 85.06],
        [-180, 85.06],
        [-180, -85.06],
      ],
    ],
  },
};

/** The bottom of the style: the base layers (2D and 3D), the grey of the map, the shading, the slopes */
export function baseStyle() {
  const sources: Record<string, SourceSpecification> = {
    // a second source for the shading: sharing the terrain one makes MapLibre warn and render it at a lower zoom
    terrain: terrainSource,
    shading: terrainSource,
    world: rasterSource(worldLayer),
    ...Object.fromEntries([...baseLayers, ...mapSlopeLayers].map((layer) => [layer.title, rasterSource(layer)])),
    ...Object.fromEntries(
      baseLayers3dTiles.map((layer) => [layer3dId(layer), rasterSource({ ...layer, ...layer.tiles3d! })])
    ),
    'grey-map': { type: 'geojson', data: WORLD_POLYGON },
  };
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': 'white' } },
    rasterLayer(worldLayer, 'world'),
    ...baseLayers.map((layer) => rasterLayer(layer)),
    ...baseLayers3dTiles.map((layer) => rasterLayer(layer, layer3dId(layer))),
    // over the base map (raster or vector, map-3d-vector.ts), white in 'color' blending: its luminosity, no colour
    {
      id: 'grey-map',
      type: 'fill',
      source: 'grey-map',
      layout: { visibility: 'none' },
      paint: { 'fill-color': 'white', 'fill-layer-blend': 'color' },
    },
    {
      id: 'shading',
      type: 'hillshade',
      source: 'shading',
      layout: { visibility: 'none' },
      // igor: the softest method, the closest to the swisstopo relief shading; its strength in showLayers()
      paint: { 'hillshade-method': 'igor' },
    },
    ...mapSlopeLayers.map((layer) => rasterLayer(layer)),
  ];
  return { sources, layers };
}

// a pointer that is not a mouse: a finger
export const isTouch = (event: MapMouseEvent) => {
  const original = event.originalEvent as (MouseEvent & { pointerType?: string }) | TouchEvent;
  return (
    (typeof TouchEvent !== 'undefined' && original instanceof TouchEvent) ||
    (original as PointerEvent).pointerType === 'touch'
  );
};

const visibility = (visible: boolean) => (visible ? 'visible' : 'none');
const rounded = (extent: number[]) => extent.map(Math.round);

// the legend of the expert slopes: their colours side by side
const slopesLegend: LegendEntry = {
  id: 'slopes',
  // $gettext('Expert slopes', 'Map slopes layer')
  title: 'Expert slopes',
  titleContext: 'Map slopes layer',
  ramp: true,
  items: ESLOPE_PALETTE.map(([degrees, color], i) => ({
    color,
    label: i === ESLOPE_PALETTE.length - 1 ? `${degrees}°+` : `${degrees}°`,
  })),
};

export type MapShellOptions = Omit<MapLayersOptions, 'is3d' | 'online'> & {
  // the whole style, the bottom of it from baseStyle()
  style: () => StyleSpecification;
  // the element that goes full screen (the map and the elevation profile of a document page), else the map alone
  fullScreenElement?: () => HTMLElement | null;
  // the layers of the owner over the base: shown or hidden after the base ones, at each change (showLayers)
  showLayers?: () => void;
  // no overlay over the base layer for now (the flyover of a track: over the orthophoto alone)
  hideOverlays?: () => boolean;
  // the layers of the owner shown now, whose credits are given with those of the base layer and the slopes
  attributionLayers?: () => MapLayer[];
  // a click or a tap on the map (a tap once a double tap is no longer possible), never in 3D
  onClick?: (event: MapMouseEvent, how: { touch: boolean }) => void;
  // the map changed size (window, full screen, map pinned to a side), not its first size
  onResize?: () => void;
  // the full screen entered or left, by the map or anything else (`changed`: the map's own)
  onFullscreenChange?: (changed: boolean) => void;
};

export type MapShell = ReturnType<typeof useMapShell>;

export function useMapShell(options: MapShellOptions) {
  const offline = useOfflineStore();
  const online = computed(() => offline.online);
  const is3d = ref(false);
  const layers = useMapLayers({ ...options, is3d, online });
  const { base3d, shownBase, underBase, shownSlopes } = layers;

  // set by MapShell.vue
  const root = shallowRef<HTMLElement | null>(null);
  const canvas = shallowRef<HTMLElement | null>(null);

  // not reactive: Vue proxies break WebGL map objects
  let map: MapLibreMap | null = null;
  // the map with its style loaded (never without WebGL 2)
  let resolveLoaded: () => void;
  const loaded = new Promise<void>((resolve) => (resolveLoaded = resolve));

  const isFullscreen = ref(false);
  const bearing = ref(0);
  const attributionCollapsed = ref(true);
  const layerPanelOpen = ref(false);
  const size = ref({ width: 0, height: 0 });
  // the right of the map in the window, where the layer panel goes when it is a dialog
  const mapRight = ref(0);
  const editMapLink = ref<string | null>(null);

  // the credits of what is shown: the base layer (and the world one under the orthophotos in 3D), the slopes, the
  // layers of the owner, the terrain in 3D
  const attributions = computed(() => {
    const shown = is3d.value
      ? [...[...orthoLayers, ...vectorLayers].filter((layer) => layer.title === base3d.value), worldLayer]
      : baseLayers.filter((layer) => layer.title === shownBase.value);
    if (!options.hideOverlays?.()) {
      shown.push(...mapSlopeLayers.filter((layer) => shownSlopes.value.includes(layer.title)));
      shown.push(...(options.attributionLayers?.() ?? []));
    }
    const credits = shown.filter(layers.inView).map((layer) => layer.attribution);
    if (is3d.value) credits.push(terrainSource.attribution);
    return [...new Set(credits)];
  });

  // the legends of the layers shown (MapLegend.vue): the ramp of the expert slopes
  const legend = computed(() =>
    shownSlopes.value.includes(expertSlopesLayer.title) && !options.hideOverlays?.() ? [slopesLegend] : []
  );

  function showLayers() {
    if (!map) return;
    const set = (id: string, visible: boolean) => map!.setLayoutProperty(id, 'visibility', visibility(visible));
    const visibleBase = is3d.value ? base3d.value : shownBase.value;
    // in 3D, the raster maps not allowed there are drawn from their vector tiles instead (showVectorMap)
    for (const layer of baseLayers) {
      const shown = (layer.title === visibleBase || layer.title === underBase.value) && (!is3d.value || !!layer.in3d);
      set(layer.title, shown && !(is3d.value && layer.tiles3d));
      if (layer.tiles3d) set(layer3dId(layer), shown && is3d.value);
    }
    set('world', is3d.value);
    const overlays = !options.hideOverlays?.();
    set('shading', is3d.value && layers.shading.value && overlays);
    map.setPaintProperty('shading', 'hillshade-exaggeration', layers.shadingStrength.value);
    for (const layer of mapSlopeLayers) {
      set(layer.title, overlays && shownSlopes.value.includes(layer.title));
      map.setPaintProperty(layer.title, 'raster-opacity', layers.slopesOpacity.value[layer.title]);
    }
    set('grey-map', overlays && layers.greyMap.value && shownSlopes.value.length > 0);
    map.setPaintProperty('background', 'background-color', is3d.value ? '#e6eef5' : 'white');
    options.showLayers?.();
  }

  // --- the vector map of the base layer of the 3D view (map-3d-vector.ts) ---

  // the vector map on the map, in 3D: its title and what it added
  let vectorShown: { title: string; layers: string[]; sources: string[]; sprites: string[] } | null = null;
  const VECTOR_PREFIX = 'vector-';

  function removeVectorMap(from: MapLibreMap) {
    if (!vectorShown) return;
    vectorShown.layers.forEach((id) => from.removeLayer(id));
    vectorShown.sources.forEach((id) => from.removeSource(id));
    vectorShown.sprites.forEach((id) => from.removeSprite(id));
    vectorShown = null;
  }

  // the vector map of the base layer of the 3D view, if it has one; none in 2D
  async function showVectorMap() {
    const created = map;
    if (!created) return;
    // the names of swisstopo over its orthophoto: not without the overlays (the flyover)
    const title = is3d.value && !options.hideOverlays?.() && base3d.value in vectorMaps ? base3d.value : null;
    if (vectorShown?.title === title) return;
    removeVectorMap(created);
    if (!title) return;
    const vector = vectorMaps[title];
    // claimed now: another choice while the style loads replaces it
    const shown = { title, layers: [] as string[], sources: [] as string[], sprites: [] as string[] };
    vectorShown = shown;
    let prepared;
    try {
      prepared = prepareVectorMap(vector, await fetchStyle(vector.styleUrl), VECTOR_PREFIX);
      await loaded;
    } catch (error) {
      // the world layer stays alone under the documents
      console.warn(error);
      if (vectorShown === shown) vectorShown = null;
      return;
    }
    if (map !== created || vectorShown !== shown) return;
    if (prepared.glyphs) created.setGlyphs(prepared.glyphs);
    // the layers wait for their sprites: an icon missing when a tile is laid out stays missing in that tile
    const sprites = prepared.sprites.map((sprite) => {
      shown.sprites.push(sprite.id);
      return new Promise<void>((resolve) => created.style.addSprite(sprite.id, sprite.url, {}, () => resolve()));
    });
    await Promise.all(sprites);
    if (map !== created || vectorShown !== shown) return;
    for (const [id, source] of Object.entries(prepared.sources)) {
      created.addSource(id, source);
      shown.sources.push(id);
    }
    for (const layer of prepared.ground) {
      // under the grey of the slopes (showLayers)
      created.addLayer(layer, 'grey-map');
      shown.layers.push(layer.id);
    }
    // their names and icons: over the slopes and the protection areas, under the documents
    for (const layer of prepared.labels) {
      addLayer(layer, 'overlays');
      shown.layers.push(layer.id);
    }
  }

  /** A layer added at one of the places of the style (anchorLayer) */
  function addLayer(layer: LayerSpecification, anchor: MapAnchor) {
    map?.addLayer(layer, `anchor:${anchor}`);
  }

  // --- the view ---

  function getExtent(projection = 'EPSG:3857'): Extent {
    const bounds = map!.getBounds();
    const lonLat: Extent = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
    return projection === 'EPSG:4326' ? lonLat : extentFromLonLat(lonLat);
  }

  function updateViewPlace() {
    layers.viewExtent.value = getExtent('EPSG:4326');
    const { lng, lat } = map!.getCenter();
    layers.viewCenter.value = [lng, lat];
  }

  function updateEditMapLink() {
    const { lng, lat } = map!.getCenter();
    editMapLink.value = `https://www.openstreetmap.org/#map=13/${lat}/${lng}`;
  }

  // the one fit of the map, in 2D and in 3D: the center and the zoom go to the extent (EPSG:3857), the pitch and the
  // bearing are kept, as only the 2D<->3D toggle sets them. The 3D view frames its documents with more margin, and not as
  // close. Returns the extent of the view
  function fit(extent: number[]) {
    const framing = is3d.value ? FIT_OPTIONS_3D : { padding: 0 };
    const camera = map!.cameraForBounds(extentToLonLat(extent) as Extent, {
      ...framing,
      bearing: map!.getBearing(),
      pitch: map!.getPitch(),
    });
    if (camera) {
      // in OpenLayers zooms: 95 % of the zoom, at most the minimum zoom of a point (2D; the 3D view keeps its zoom)
      const zoom = is3d.value ? camera.zoom : Math.min(MIN_ZOOM_LEVEL + 1, ((camera.zoom ?? 0) + 1) * 0.95) - 1;
      map!.jumpTo({ center: camera.center, zoom });
    }
    return rounded(getExtent());
  }

  // --- 3D: the same map, tilted on the terrain ---

  // no rotation in 2D; in 3D, the right button or Ctrl + drag also tilts the view
  function setRotation(enabled: boolean) {
    if (!map) return;
    for (const handler of [map.dragRotate, map.touchPitch, map.keyboard]) {
      if (enabled) handler.enable();
      else if (handler === map.keyboard) map.keyboard.disableRotation();
      else handler.disable();
    }
    if (enabled) map.touchZoomRotate.enableRotation();
    else map.touchZoomRotate.disableRotation();
    if (enabled) map.keyboard.enableRotation();
  }

  /** The 3D view: the terrain, the sky, the rotation, the layers of 3D (base3d, set before), the tilt */
  function enter3d() {
    if (!map) return;
    is3d.value = true;
    map.setTerrain({ source: 'terrain', exaggeration: EXAGGERATION });
    map.setSky({ 'sky-color': '#9cc9f0', 'horizon-color': '#e6eef5', 'horizon-fog-blend': 0.6 });
    setRotation(true);
    showLayers();
    // the tilt of the 3D view, whatever the 2D view was
    map.jumpTo({ bearing: 0, pitch: PITCH_3D });
  }

  /** Back to the flat map: the camera is the owner's to set (where it was in 2D) */
  function leave3d() {
    if (!map) return;
    is3d.value = false;
    map.setTerrain(null);
    setRotation(false);
    showLayers();
  }

  function resetNorth() {
    map?.easeTo({ bearing: 0, pitch: PITCH_3D });
  }

  // --- full screen ---

  const fullScreenElement = () => options.fullScreenElement?.() || root.value!;

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      fullScreenElement().requestFullscreen();
    }
  }

  function onFullscreenChange() {
    const fullscreen = !!document.fullscreenElement && document.fullscreenElement === fullScreenElement();
    const changed = fullscreen !== isFullscreen.value;
    if (changed) {
      isFullscreen.value = fullscreen;
      layerPanelOpen.value = false;
    }
    options.onFullscreenChange?.(changed);
  }

  // --- size ---

  let lastSize = '';
  const resizeObserver = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const key = `${Math.round(width)}x${Math.round(height)}`;
    size.value = { width, height };
    mapRight.value = entry.target.getBoundingClientRect().right;
    // the first call is the size at mount
    if (lastSize && key !== lastSize) options.onResize?.();
    lastSize = key;
  });

  // --- clicks ---

  // with a finger, the second tap of a double tap zooms: wait for it
  let tapTimeout: ReturnType<typeof setTimeout> | undefined;
  function click(event: MapMouseEvent, touch: boolean) {
    if (!is3d.value) options.onClick?.(event, { touch });
  }
  function onMapClick(event: MapMouseEvent) {
    clearTimeout(tapTimeout);
    const touch = isTouch(event);
    if (touch) tapTimeout = setTimeout(() => click(event, true), 250);
    else click(event, false);
  }

  // --- lifecycle ---

  watch(
    [
      layers.base,
      base3d,
      layers.slopes,
      layers.slopesOpacity,
      layers.greyMap,
      layers.shading,
      online,
      shownBase,
      underBase,
      shownSlopes,
      layers.shadingStrength,
    ],
    showLayers
  );
  watch([is3d, base3d, () => options.hideOverlays?.()], () => showVectorMap());
  // the network back: the tiles of the base layer that failed without it asked again
  watch(online, (isOnline) => {
    if (!isOnline) return;
    const layer = baseLayers.find((item) => item.title === layers.base.value);
    const source = layer && (map?.getSource(layer.title) as RasterTileSource | undefined);
    source?.setTiles?.(layer!.tiles);
  });

  // before the onMounted of the owner (registered after this one), which wires its features once the map is created
  onMounted(() => {
    let created: MapLibreMap;
    try {
      created = new MapLibreMap({
        container: canvas.value!,
        // at most 2 device pixels per CSS pixel: the 3x screens of phones would ask 2.25 times the tiles and fill rate
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        style: options.style(),
        minZoom: -1,
        maxZoom: MAX_ZOOM,
        maxPitch: 85,
        // the markers are shown at once, as the rest
        fadeDuration: 0,
        attributionControl: false,
        // no rotation in 2D (setRotation); in 3D, the right button or Ctrl + drag also tilts the view
        dragRotate: false,
        touchPitch: false,
      });
    } catch {
      // no WebGL 2: no map
      return;
    }
    map = markRaw(created);
    created.once('load', () => resolveLoaded());
    setRotation(false);
    created.addControl(new ScaleControl(), 'bottom-right');
    created.on('rotate', () => (bearing.value = created.getBearing()));
    created.on('moveend', () => {
      updateViewPlace();
      if (!is3d.value) updateEditMapLink();
    });
    created.on('click', onMapClick);
    created.on('dblclick', () => clearTimeout(tapTimeout));
    updateViewPlace();
    updateEditMapLink();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    resizeObserver.observe(root.value!);
  });

  onBeforeUnmount(() => {
    resizeObserver.disconnect();
    clearTimeout(tapTimeout);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    layerPanelOpen.value = false;
  });
  // after the onBeforeUnmount of the owner and of the features, which take their layers and markers off it
  onUnmounted(() => {
    map?.remove();
    map = null;
  });

  return {
    map: () => map,
    loaded: () => loaded,
    root,
    canvas,
    online,
    is3d,
    isFullscreen,
    size,
    mapRight,
    bearing,
    attributionCollapsed,
    attributions,
    legend,
    layerPanelOpen,
    editMapLink,
    layers,
    showLayers,
    addLayer,
    getExtent,
    fit,
    enter3d,
    leave3d,
    resetNorth,
    toggleFullscreen,
  };
}
