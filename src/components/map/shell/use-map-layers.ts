// The layers a map shows, as chosen in its layer panel (MapLayerPanel.vue): one base layer (in 2D and in 3D), the
// slopes, the grey of the map under them, the shading in 3D; and what is offered of them without a network. State only:
// useMapShell draws them on the map.
import { computed, type Ref, ref, shallowRef, watch } from 'vue';

import { vectorMaps } from '../map-3d-vector';
import {
  baseLayerOf,
  baseLayers,
  categoryOf,
  type LayerCategory,
  layerCovers,
  type MapLayer,
  mapSlopeLayers,
  OFFLINE_BASE_LAYER,
  orthoLayers,
  worldLayer,
} from '../map-layers';
import { storedGreyMap, storeGreyMap } from '../map-url-state';

import { useGlobalProperties } from '@/js/composables/global-properties';
import type { Extent } from '@/js/geo/projection';

// the national maps drawn from their vector tiles in 3D (map-3d-vector.ts), where the 2D map shows their raster maps
export const vectorLayers = baseLayers.filter((layer) => layer.title in vectorMaps && !layer.in3d);
export const baseLayers3d = [...orthoLayers, ...vectorLayers, worldLayer];

const intersects = (a: Extent, b: Extent) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export type MapLayersOptions = {
  // the name of the preferences of this map on the device (getPreferences): the grey of the map is kept there
  settings: string;
  // the base layer and the slopes shown first (the owner reads them from its URL or its storage, and stores them)
  base: string;
  slopes?: string[];
  is3d: Readonly<Ref<boolean>>;
  online: Readonly<Ref<boolean>>;
  // the layers downloaded on this device for what the map shows (the offline topos): offered without a network
  downloaded?: () => Set<string>;
  // the country of what the map shows: a category chosen gives its layer there
  country?: () => string | undefined;
  // a base layer clicked (not one the map shows by itself): its category, for the owner to keep
  onChooseBase?: (category: LayerCategory | undefined) => void;
};

export type MapLayers = ReturnType<typeof useMapLayers>;

export function useMapLayers(options: MapLayersOptions) {
  const { $gettext } = useGlobalProperties();
  const { is3d, online } = options;
  const downloaded = computed(() => options.downloaded?.() ?? new Set<string>());

  const base = ref(options.base);
  const base3d = ref(worldLayer.title);
  const slopes = ref<string[]>(options.slopes ?? []);
  const slopesOpacity = ref<Record<string, number>>(
    Object.fromEntries(mapSlopeLayers.map((layer) => [layer.title, layer.opacity ?? 1]))
  );
  // the base map in grey under the slopes, which read better on it
  const greyMap = ref(storedGreyMap(options.settings));
  watch(greyMap, (grey) => storeGreyMap(grey, options.settings));
  const shading = ref(false);
  // our shading: its strength (hillshade-exaggeration), set by the slider of its button
  const shadingStrength = ref(0.4);

  // Without a network: the layers downloaded with the offline topos of the map (OpenTopoMap for each, SwissTopo and the
  // slopes for some, src/pwa/offline-assets.ts); no protection areas, no 3D.
  // The base layer chosen stays, at best effort, when the map had the network: the tiles it already loaded are still in
  // its memory (not kept on the device: the licence of the IGN maps forbids it), the downloaded OpenTopoMap under it
  // where it has none. A map opened without a network has nothing in memory: the downloaded layer instead. A layer chosen
  // offline is not kept: back to the one chosen before when the network comes back
  // the map had the network since it was opened: its tiles in memory
  const seenOnline = ref(online.value);
  const offlineBase = ref<string | null>(null);
  const shownBase = computed(() => {
    if (online.value) return base.value;
    if (offlineBase.value) return offlineBase.value;
    const fallback = !seenOnline.value && !downloaded.value.has(base.value);
    return fallback && downloaded.value.has(OFFLINE_BASE_LAYER) ? OFFLINE_BASE_LAYER : base.value;
  });
  // under a base layer without downloaded tiles: the downloaded OpenTopoMap, seen where the other one has no tile
  const underBase = computed(() =>
    !online.value && !is3d.value && !downloaded.value.has(shownBase.value) && downloaded.value.has(OFFLINE_BASE_LAYER)
      ? OFFLINE_BASE_LAYER
      : null
  );
  // the base layers offered: in 3D, those it has; offline, the downloaded ones and the one chosen when the map had the
  // network
  const baseChoices = computed(() => {
    if (is3d.value) return baseLayers3d;
    if (online.value) return baseLayers;
    return baseLayers.filter(
      (layer) =>
        downloaded.value.has(layer.title) ||
        layer.title === shownBase.value ||
        (seenOnline.value && layer.title === base.value)
    );
  });
  const selectedBase = computed(() => (is3d.value ? base3d.value : shownBase.value));
  const shownSlopes = computed(() =>
    online.value ? slopes.value : slopes.value.filter((title) => downloaded.value.has(title))
  );
  // offline, the slopes downloaded only
  const slopeChoices = computed(() =>
    online.value ? mapSlopeLayers : mapSlopeLayers.filter((layer) => downloaded.value.has(layer.title))
  );
  // what each base layer offers offline, said in the layer panel
  const offlineStatus = computed(() => {
    if (online.value || is3d.value) return [];
    const shown = shownBase.value;
    const replaced = shown !== base.value && !offlineBase.value;
    const lines: { title: string; status: string }[] = [];
    if (replaced) lines.push({ title: base.value, status: $gettext('not available offline') });
    let status: string;
    if (downloaded.value.has(shown)) status = replaced ? $gettext('downloaded, shown instead') : $gettext('downloaded');
    else if (seenOnline.value) status = $gettext('only the areas already seen');
    else status = $gettext('not available offline');
    lines.push({ title: shown, status });
    if (underBase.value) lines.push({ title: underBase.value, status: $gettext('downloaded, shown underneath') });
    return lines;
  });
  watch(online, (isOnline) => {
    if (!isOnline) return;
    seenOnline.value = true;
    offlineBase.value = null;
  });

  // the extent of the view, in longitude, latitude: what the attributions are about; and the point of the ground at the
  // center of the view: what the tilted 3D view is about, its extent reaches the horizon (set by useMapShell)
  const viewExtent = shallowRef<Extent | null>(null);
  const viewCenter = shallowRef<[number, number] | null>(null);
  // the layers with tiles in the view
  const inView = (layer: MapLayer) => !layer.bounds || !viewExtent.value || intersects(layer.bounds, viewExtent.value);
  // a national layer far from the view is greyed out in the layer panel, still a choice (the category it sets serves the
  // next documents); the layer shown never is
  function appliesHere(layer: MapLayer): boolean {
    const place = is3d.value ? viewCenter.value : viewExtent.value;
    return !place || layerCovers(layer, place);
  }

  // a click on a base layer, in 2D or in 3D: its category is kept. A layer chosen in 3D that 2D has not (Sentinel-2)
  // gives 2D the layer of its category
  function chooseBase(title: string) {
    // offline: for now only (offlineBase)
    if (!online.value && !is3d.value) {
      offlineBase.value = title;
      return;
    }
    const category = categoryOf(title);
    if (is3d.value) base3d.value = title;
    if (baseLayers.some((layer) => layer.title === title)) base.value = title;
    else if (category) base.value = baseLayerOf(category, options.country?.());
    options.onChooseBase?.(category);
  }

  function toggleSlope(title: string) {
    slopes.value = slopes.value.includes(title) ? slopes.value.filter((t) => t !== title) : [...slopes.value, title];
  }

  // a flat vector map has no relief drawn: our shading goes on with it, and off when it was put on for it alone
  let shadingForVector = false;
  function toggleShading() {
    shading.value = !shading.value;
    shadingForVector = false;
  }
  watch([is3d, base3d], () => {
    const vector = is3d.value && Boolean(vectorMaps[base3d.value]?.flat);
    if (vector && !shading.value) {
      shading.value = true;
      shadingForVector = true;
    } else if (!vector && shadingForVector) {
      shading.value = false;
      shadingForVector = false;
    }
  });

  return {
    is3d,
    base,
    base3d,
    slopes,
    slopesOpacity,
    greyMap,
    shading,
    shadingStrength,
    shownBase,
    underBase,
    shownSlopes,
    baseChoices,
    selectedBase,
    slopeChoices,
    offlineStatus,
    viewExtent,
    viewCenter,
    inView,
    appliesHere,
    chooseBase,
    toggleSlope,
    toggleShading,
  };
}
