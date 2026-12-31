// What one map shows and how, as its layer panel (MapLayerPanel.vue) sets it: the base layer, the slopes, the grey, the
// shading, the protection areas, the overlays, and what stays of them without a network. Kept on this device and
// written in the URL from here; C2cMap draws it. One per map: there are several
import { computed, reactive, ref, watch, type Reactive, type Ref } from 'vue';
import { useRoute } from 'vue-router';

import { useDefaultOverlayButtons } from './default-overlays';
import { DENSITY_TYPES, type DensityType } from './density-overlays';
import { vectorMaps } from './map-3d-vector';
import type { CampTopoMode } from './map-camptopo';
import {
  baseLayerOf,
  baseLayers,
  CAMPTOPO_TITLE,
  categoryOf,
  expertSlopesLayer,
  inPanelOrder,
  mapSlopeLayers,
  OFFLINE_BASE_LAYER,
  orthoLayers,
  swissProtectionLayers,
  worldLayer,
} from './map-layers';
import {
  storedLayerCategory,
  storedMapDisplay,
  storedMapSettings,
  storeMapDisplay,
  storeMapSettings,
  type parseMapUrl,
} from './map-url-state';
import { storedWaypointsOverlay, storeWaypointsOverlay, type WaypointsOverlayScope } from './waypoints-overlay';

import { useGlobalProperties } from '@/js/composables/global-properties';
import config from '@/js/config';
import { tracksOverlayEnabled } from '@/js/tracks-overlay';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useOfflineStore } from '@/stores/offline';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

// the maps drawn from vector tiles in 3D: CampTopo, and the national ones (map-3d-vector.ts) where the 2D map shows
// their raster maps
const vectorLayers = baseLayers.filter((layer) => (layer.vector || layer.title in vectorMaps) && !layer.in3d);
export const baseLayers3d = inPanelOrder([...orthoLayers, ...vectorLayers, worldLayer]);
// the order of the 2D layer panel: baseLayers[0] stays the default, whatever is listed first
const panelBaseLayers = inPanelOrder(baseLayers);

const FORCE_GREY_KEY = 'map.force_grey_with_slopes';

// the props of the map read here
type LayerProps = {
  documents?: C2cDocument[] | null;
  oldDocument?: C2cDocument | null;
  newDocument?: C2cDocument | null;
  overlayScope?: WaypointsOverlayScope | null;
  rememberSettings: boolean;
  rememberDisplay: boolean;
  syncUrl: boolean;
  settingsKey: string;
  protectionAreasByDefault: boolean;
  snowOverlays: boolean;
  airspacesOverlay: boolean;
  transportOverlay: boolean;
  ownerDrawsBulletinsAndRoutes: boolean;
};

export function useMapLayers(options: {
  props: LayerProps;
  // what the link of the page and this device say, and the part of it from the link alone
  initialSettings: ReturnType<typeof parseMapUrl>;
  initialDisplay: ReturnType<typeof storedMapDisplay>;
  linkedBase: boolean;
  is3d: Ref<boolean>;
  viewExtent: Ref<[number, number, number, number] | null>;
  viewCenter: Ref<[number, number] | null>;
  // the zoom of the map after each move, and its live one
  mapZoom: Ref<number | null>;
  zoom: () => number | undefined;
  documentsCountry: () => string | undefined;
  // a chip of the overlays of the map clicked
  onToggleOverlay: () => void;
  writeUrl: () => void;
}) {
  const { props, initialSettings, initialDisplay, is3d, viewExtent, viewCenter, mapZoom } = options;
  const { $documentUtils, $gettext } = useGlobalProperties();
  const route = useRoute();

  // what the user changes is kept on this device, for the next document pages: only that setting, not the others the
  // page shows (those of its link: a link someone shared does not change the settings of who opens it). The base layer
  // (its category), the slopes and the protection areas change only by a click. The overlays are not kept: they are
  // turned on to explore an area (the "Waypoints" one is kept for each type of page, toggleWaypoints). The layers the
  // map shows by itself (in 3D, without a network, in the country of a document) are not stored
  function storeSetting(change: Parameters<typeof storeMapSettings>[0]) {
    if (props.rememberSettings) storeMapSettings(change, baseLayers[0].title, props.settingsKey);
  }
  // the same for the rest of what the map shows, on the maps that keep it (rememberDisplay)
  function storeDisplay(change: Parameters<typeof storeMapDisplay>[0]) {
    if (props.rememberDisplay) storeMapDisplay(change, props.settingsKey);
  }

  // --- the choices ---

  // the layers shown: one base layer (in 2D and in 3D), the slopes, the protection areas, the shading in 3D
  // A document map shows the layer of the category chosen on this device, in the country of the document (the layer of
  // an old shared link, on its page, also chosen); a list shows the layer of its URL, else OpenTopoMap
  const base = ref(
    initialSettings.base ??
      (props.rememberSettings
        ? baseLayerOf(storedLayerCategory(props.settingsKey) ?? 'topo', options.documentsCountry())
        : baseLayers[0].title)
  );
  const base3d = ref(worldLayer.title);
  // the setting of the CampTopo map (map-camptopo.ts), the user's own: kept on this device and in the URL
  const campTopoMode = ref<CampTopoMode>(initialSettings.campTopo ?? 'base');
  const slopes = ref<string[]>(initialSettings.slopes ?? []);
  const slopesOpacity = ref<Record<string, number>>({
    ...Object.fromEntries(mapSlopeLayers.map((layer) => [layer.title, layer.opacity ?? 1])),
    ...initialDisplay.slopesOpacity,
  });
  // as the user chose (kept on this device for the document maps) or a link says, else the default of the page
  const protectionAreasVisible = ref(initialSettings.protection ?? props.protectionAreasByDefault);
  const protectionAreasOpacity = ref(initialDisplay.protectionOpacity ?? swissProtectionLayers[0].opacity ?? 1);
  const shading = ref(false);
  // our shading: its strength (hillshade-exaggeration), set by the slider of its button
  const shadingStrength = ref(0.4);

  watch(slopes, (value) => storeSetting({ slopes: value }));
  watch(protectionAreasVisible, (value) => storeSetting({ protection: value }));
  // the layer whose slider moved only: another tab may have changed the others
  watch(slopesOpacity, (value, previous) =>
    storeDisplay({
      slopesOpacity: Object.fromEntries(
        Object.entries(value).filter(([title, opacity]) => opacity !== previous[title])
      ),
    })
  );
  watch(protectionAreasOpacity, (value) => storeDisplay({ protectionOpacity: value }));

  // --- without a network ---

  // the layers downloaded with the offline topos of the map (OpenTopoMap for each, SwissTopo and the slopes for some,
  // src/pwa/offline-assets.ts); no protection areas, no 3D. The base layer chosen stays, at best effort, when the map
  // had the network: the tiles it already loaded are still in its memory (not kept on the device: the licence of the
  // IGN maps forbids it), the downloaded OpenTopoMap under it where it has none. A map opened without a network has
  // nothing in memory: the downloaded layer instead. A layer chosen offline is not kept: back to the one chosen before
  // when the network comes back
  const offline = useOfflineStore();
  const online = computed(() => offline.online);
  const downloadedLayers = computed(() => {
    const titles = new Set<string>();
    for (const document of props.documents ?? []) {
      const type = $documentUtils.getDocumentType(document.type);
      const assets = type && document.document_id ? offline.find(type, document.document_id)?.assets : undefined;
      if (!assets) continue;
      titles.add(OFFLINE_BASE_LAYER);
      Object.keys(assets.layers ?? {}).forEach((title) => titles.add(title));
    }
    return titles;
  });
  // the map had the network since it was opened: its tiles in memory
  const seenOnline = ref(online.value);
  const offlineBase = ref<string | null>(null);
  // the base layer asked for: the one chosen, or without a network a downloaded one
  const wantedBase = computed(() => {
    if (online.value) return base.value;
    if (offlineBase.value) return offlineBase.value;
    const fallback = !seenOnline.value && !downloadedLayers.value.has(base.value);
    return fallback && downloadedLayers.value.has(OFFLINE_BASE_LAYER) ? OFFLINE_BASE_LAYER : base.value;
  });
  // the CampTopo style did not come: OpenTopoMap is shown instead, `base` unchanged (it is written to the URL). Tried
  // again on the next choice, and when the network comes back
  const campTopoFailed = ref(false);
  const shownBase = computed(() =>
    campTopoFailed.value && wantedBase.value === CAMPTOPO_TITLE ? baseLayers[0].title : wantedBase.value
  );
  watch(base, () => (campTopoFailed.value = false));
  // the network back: the layer chosen before
  watch(online, (isOnline) => {
    if (!isOnline) return;
    seenOnline.value = true;
    offlineBase.value = null;
    campTopoFailed.value = false;
  });
  // under a base layer without downloaded tiles: the downloaded OpenTopoMap, seen where the other one has no tile
  const underBase = computed(() =>
    !online.value &&
    !is3d.value &&
    !downloadedLayers.value.has(shownBase.value) &&
    downloadedLayers.value.has(OFFLINE_BASE_LAYER)
      ? OFFLINE_BASE_LAYER
      : null
  );
  // offline, the downloaded layers and the one chosen when the map had the network
  const offlineBaseLayers = computed(() =>
    panelBaseLayers.filter(
      (layer) =>
        downloadedLayers.value.has(layer.title) ||
        layer.title === shownBase.value ||
        (seenOnline.value && layer.title === base.value)
    )
  );
  const rowBases = computed(() =>
    is3d.value ? baseLayers3d : online.value ? panelBaseLayers : offlineBaseLayers.value
  );
  const shownSlopes = computed(() =>
    online.value ? slopes.value : slopes.value.filter((title) => downloadedLayers.value.has(title))
  );
  // offline, the slopes downloaded only
  const offeredSlopes = computed(() =>
    online.value ? mapSlopeLayers : mapSlopeLayers.filter((layer) => downloadedLayers.value.has(layer.title))
  );
  // slopes are read on the ski map: while they are shown, CampTopo is that one, or what the user chooses instead;
  // without them, the user's own setting is back. Kept nowhere
  const slopesMode = ref<CampTopoMode | null>(null);
  watch(
    () => shownSlopes.value.length > 0,
    (slopesShown) => (slopesMode.value = slopesShown ? 'ski' : null),
    { immediate: true }
  );
  const shownCampTopoMode = computed(() => slopesMode.value ?? campTopoMode.value);
  // what each base layer offers offline, said in the layer switcher
  const offlineStatus = computed(() => {
    if (online.value || is3d.value) return [];
    const shown = shownBase.value;
    const replaced = shown !== base.value && !offlineBase.value;
    const lines: { title: string; status: string }[] = [];
    if (replaced) lines.push({ title: base.value, status: $gettext('not available offline') });
    let status: string;
    if (downloadedLayers.value.has(shown))
      status = replaced ? $gettext('downloaded, shown instead') : $gettext('downloaded');
    else if (seenOnline.value) status = $gettext('only the areas already seen');
    else status = $gettext('not available offline');
    lines.push({ title: shown, status });
    if (underBase.value) lines.push({ title: underBase.value, status: $gettext('downloaded, shown underneath') });
    return lines;
  });

  // --- the base layer and CampTopo ---

  // the base layer of the view, the one of 3D there
  const selectedBase = computed(() => (is3d.value ? base3d.value : shownBase.value));
  const campTopoSelected = computed(() => selectedBase.value === CAMPTOPO_TITLE);

  // a click on a base layer, in 2D or in 3D: its category is kept. A layer chosen in 3D that 2D has not (Sentinel-2)
  // gives 2D the layer of its category
  function chooseBase(title: string) {
    // a CampTopo whose style did not come is tried again
    campTopoFailed.value = false;
    // offline: for now only (offlineBase)
    if (!online.value && !is3d.value) {
      offlineBase.value = title;
      return;
    }
    const category = categoryOf(title);
    if (is3d.value) base3d.value = title;
    if (baseLayers.some((layer) => layer.title === title)) base.value = title;
    else if (category) base.value = baseLayerOf(category, options.documentsCountry());
    storeSetting({ category });
    storeDisplay({ base: base.value, campTopo: campTopoMode.value });
  }

  // an icon of the setting chooses the map too
  function chooseCampTopo(mode: CampTopoMode) {
    if (!campTopoSelected.value) chooseBase(CAMPTOPO_TITLE);
    // over the slopes, for as long as they are shown
    if (slopesMode.value) {
      slopesMode.value = mode;
      return;
    }
    campTopoMode.value = mode;
    storeSetting({ campTopo: mode });
    // with the layer on the maps which keep it, only where CampTopo is that one: not the CampTopo of a link
    if (storedMapDisplay(props.settingsKey).base === CAMPTOPO_TITLE)
      storeDisplay({ base: CAMPTOPO_TITLE, campTopo: mode });
  }

  // the document whose link asked for a base layer (?layer=ign): the layer stays on its page, even in the URL the map
  // writes
  const linkedDocument = options.linkedBase ? route.params.id : undefined;
  // another document in the same map (the page of a document followed by another one): the layer of its country
  watch(options.documentsCountry, (country) => {
    if (props.rememberSettings && (linkedDocument === undefined || route.params.id !== linkedDocument)) {
      base.value = baseLayerOf(storedLayerCategory(props.settingsKey) ?? 'topo', country);
      campTopoMode.value = storedMapSettings(props.settingsKey).campTopo ?? 'base';
    }
  });

  // --- the slopes and the shading ---

  function toggleSlope(title: string) {
    // one at a time: they cover the same ground, and their colours do not add up
    slopes.value = slopes.value.includes(title) ? [] : [title];
  }

  // a flat vector map has no relief drawn: our shading goes on with it, and off when it was put on for it alone
  let shadingForVector = false;
  function toggleShading() {
    shading.value = !shading.value;
    shadingForVector = false;
  }
  watch([is3d, base3d], () => {
    const vector = is3d.value && (base3d.value === CAMPTOPO_TITLE || Boolean(vectorMaps[base3d.value]?.flat));
    if (vector && !shading.value) {
      shading.value = true;
      shadingForVector = true;
    } else if (!vector && shadingForVector) {
      shading.value = false;
      shadingForVector = false;
    }
  });

  // --- the grey map ---

  // The base map in grey, which the slopes read better on. The setting of the account, "grey whenever slopes are shown"
  // (on unless turned off), applies while slopes are visible: the expert ones only from their minimum zoom, where their
  // tiles start. Ticking the box when none are visible greys this page only (greyOverride, not kept), until the box is
  // touched again with slopes shown. A map with rememberDisplay has both of its own, kept on this device
  const syncedPreferences = useSyncedPreferencesStore();
  const ownForceGrey = ref(initialDisplay.greyWithSlopes ?? true);
  const forceGrey = computed(() =>
    props.rememberDisplay ? ownForceGrey.value : (syncedPreferences.get<boolean>(FORCE_GREY_KEY) ?? true)
  );
  const greyOverride = ref<boolean | null>(initialDisplay.grey || null);
  const slopesVisible = computed(() =>
    shownSlopes.value.some(
      (title) =>
        title !== expertSlopesLayer.title ||
        (mapZoom.value !== null && mapZoom.value >= (expertSlopesLayer.minzoom ?? 0))
    )
  );
  const greyShown = computed(() => greyOverride.value ?? (forceGrey.value && slopesVisible.value));
  function setGreyMap(grey: boolean) {
    // the live zoom, not that of the last move: a zoom animation may be crossing the minimum zoom of the expert slopes
    mapZoom.value = options.zoom() ?? mapZoom.value;
    if (slopesVisible.value) {
      if (props.rememberDisplay) ownForceGrey.value = grey;
      else syncedPreferences.set(FORCE_GREY_KEY, grey);
      greyOverride.value = null;
    } else {
      greyOverride.value = grey;
    }
    // unticked without slopes, it is back to the default: not kept, or the next slopes would never be greyed
    storeDisplay({ grey: greyOverride.value === true, greyWithSlopes: forceGrey.value });
  }

  // --- the overlays ---

  // those of the tracks and routes are on every map, except when comparing two versions of a document
  const showDensityOverlays = computed(() => tracksOverlayEnabled && !props.oldDocument && !props.newDocument);
  // off by default: they are an opt-in addition, not a change to the look of the map
  const densityEnabled = reactive<Record<DensityType, boolean>>({
    outing: showDensityOverlays.value && !!initialSettings.overlays?.includes('outing'),
    route: showDensityOverlays.value && !!initialSettings.overlays?.includes('route'),
  });
  // the tracks of the partner outings (skitour, gulliver...) in the outings overlay: an option behind its gear, off by
  // default
  const partnerTracksEnabled = ref(showDensityOverlays.value && !!initialSettings.partnerTracks);
  watch(partnerTracksEnabled, (partnerTracks) => storeDisplay({ partnerTracks }));
  // set when the API answers that the overlays are turned off: they are no longer offered
  const densityUnavailable = ref(false);
  const densityOn = computed(() => DENSITY_TYPES.some((type) => densityEnabled[type]));
  function toggleDensity(type: DensityType) {
    densityEnabled[type] = !densityEnabled[type];
    // this one only: the other may be shown by the link of the page
    const kept = props.rememberDisplay ? (storedMapDisplay(props.settingsKey).overlays ?? []) : [];
    storeDisplay({ overlays: DENSITY_TYPES.filter((t) => (t === type ? densityEnabled[t] : kept.includes(t))) });
    options.writeUrl();
  }

  // the "Waypoints" one: offered by every map, as the protection areas, but the comparison of two versions of a
  // document
  const showWaypointsOverlay = computed(() => !props.oldDocument && !props.newDocument);
  const waypointsScope: WaypointsOverlayScope = props.overlayScope ?? 'document';
  // the state asked for by the link of the page, else the one kept on this device for this type of page
  function initialWaypointsOverlay(linked: boolean | undefined) {
    if (!showWaypointsOverlay.value) return false;
    if (linked !== undefined && (props.syncUrl || props.rememberSettings)) return linked;
    return storedWaypointsOverlay(waypointsScope);
  }
  const waypointsEnabled = ref(initialWaypointsOverlay(initialSettings.waypoints));
  // a click on the button: kept for this type of page only, and written in the URL when not the default of the page
  function toggleWaypoints() {
    waypointsEnabled.value = !waypointsEnabled.value;
    storeWaypointsOverlay(waypointsScope, waypointsEnabled.value);
    options.writeUrl();
  }

  // the public transport, where its tiles are served
  const transportOffered = computed(() => props.transportOverlay && !!config.urls.transportTiles);
  const pointOverlays = useDefaultOverlayButtons({
    snow: () => props.snowOverlays,
    airspaces: () => props.airspacesOverlay,
    transport: () => transportOffered.value,
    onYeti: () => props.ownerDrawsBulletinsAndRoutes,
  });
  // what the link of the page says of them, else what this device shows (the store keeps it)
  if (initialSettings.points) pointOverlays.showOnly(initialSettings.points);
  function toggleOverlay(toggle: () => void) {
    toggle();
    options.onToggleOverlay();
  }

  return {
    online,
    is3d,
    viewExtent,
    viewCenter,
    base,
    base3d,
    campTopoMode,
    shownBase,
    selectedBase,
    underBase,
    rowBases,
    campTopoSelected,
    shownCampTopoMode,
    campTopoFailed,
    offlineStatus,
    downloadedLayers,
    chooseBase,
    chooseCampTopo,
    slopes,
    shownSlopes,
    offeredSlopes,
    slopesOpacity,
    slopesVisible,
    toggleSlope,
    greyShown,
    setGreyMap,
    shading,
    shadingStrength,
    toggleShading,
    protectionAreasVisible,
    protectionAreasOpacity,
    showDensityOverlays,
    densityEnabled,
    densityUnavailable,
    densityOn,
    partnerTracksEnabled,
    toggleDensity,
    showWaypointsOverlay,
    waypointsScope,
    waypointsEnabled,
    initialWaypointsOverlay,
    toggleWaypoints,
    transportOffered,
    pointOverlays,
    overlayButtons: pointOverlays.buttons,
    toggleOverlay,
  };
}

// what the layer panel is given: the state itself, its refs unwrapped
export type MapLayers = Reactive<ReturnType<typeof useMapLayers>>;
