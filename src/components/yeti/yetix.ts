/*
 * Yetix
 * State management for Yeti, as a Pinia store
 *
 * - Read-only state
 * - State mutations can only occur here
 * - Actions call API
 */

import type Feature from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import type LineString from 'ol/geom/LineString';
import { defineStore } from 'pinia';
import { computed, markRaw, reactive } from 'vue';

import type {
  BulletinMountain,
  SelectedBulletin,
  SelectorLayer,
  WinterRouteLegendItem,
  YetiLegend,
  YetiTab,
} from './yetix-types';

import http from '@/js/apis/http';
import ol from '@/js/libs/ol';
import { getPreferences } from '@/js/vue-plugins/local-storage';

type Bra = { high: number | null; low: number | null; altiThreshold: number | null; isDifferent: boolean };
type Method = {
  type: string | null;
  orientation: string[];
  potentialDanger: number | null;
  wetSnow: boolean;
  groupSize: number;
};
// the overlays shown, stored in the preferences
type Overlays = Partial<
  Record<
    'avalanche' | 'winterRoute' | 'protectedAreas' | 'dataAvalanche' | 'nivoses' | 'romma' | 'flowcapt' | 'ffvl',
    boolean
  >
>;
// the properties of the features read from the yeti API
type FeatureProperties = Record<string, unknown>;

const defaultState = () => ({
  API_URL: 'https://api.ensg.eu/',
  BLEND_MODES_CLASS_NAME: 'areas',
  BLEND_MODES_MAX_ZOOM: 10,
  BLEND_MODES_MIN_ZOOM: 8,
  DANGER_MAX_WHEN_MRD: 3,
  VALID_MINIMUM_MAP_ZOOM: 13,
  YETI_LAYER_OPACITY: 0.9,
  /* fixed zoom by 0.5 */
  ZOOM_DELTA: 0.5,

  tabs: [] as YetiTab[],
  activeTab: 0,

  bra: {
    high: null,
    low: null,
    altiThreshold: null,
    isDifferent: false,
  } as Bra,

  method: {
    type: null,
    orientation: [],
    potentialDanger: null,
    wetSnow: false,
    groupSize: 1,
  } as Method,

  // base/slopes layers
  baseLayersSelector: [] as SelectorLayer[],
  slopesLayersSelector: [] as SelectorLayer[],

  // yeti layers
  yetiLayersSelector: [] as SelectorLayer[],
  showYeti: false,
  yetiOk: false,

  yetiData: null as string | null,
  yetiExtent: [] as number[],
  yetiLegend: null as YetiLegend | null,

  areas: [] as { geometry: Geometry }[],
  areaOk: true,
  showAreas: false,

  features: [] as Feature<LineString>[],
  featuresTitle: 'New route',
  featuresLength: 0,

  // overlays selector
  overlaysLayersSelector: [] as SelectorLayer[],

  mountains: {
    // by massif, once loaded
    all: [] as Record<string, BulletinMountain[]> | [],
    visible: [] as Record<string, BulletinMountain[]> | [],
  },
  bulletinsLoaded: false,
  showAvalancheBulletins: false,
  // the bulletin whose detail the Bulletin tab shows
  selectedBulletin: null as SelectedBulletin | null,

  winterRoutes: [] as Feature[],
  showWinterRoute: false,
  winterRouteLegend: null as WinterRouteLegendItem[] | null,

  showProtectedAreas: false,

  nivoses: [] as FeatureProperties[],
  showNivoses: false,

  romma: [] as FeatureProperties[],
  showRomma: false,

  flowcapt: [] as FeatureProperties[],
  showFlowcapt: false,

  dataAvalanche: [] as FeatureProperties[],
  showDataAvalanche: false,
  dataAvalancheAll: false,

  ffvl: [] as FeatureProperties[],
  showFfvl: false,

  mapZoom: 0,
  editMode: false,
  // edit mode, while a simplification is being confirmed
  tmpEditMode: false,

  validSimplifyTolerance: false,
});

type State = ReturnType<typeof defaultState>;

// stored under the name of the former Yeti component, so that the saved route and overlays are kept
const preferences = getPreferences('Yeti');

// to keep reactivity AND order in array, fill the array with empty data first
function addLayerToSelector(selector: SelectorLayer[], layer: SelectorLayer, index: number) {
  for (let i = 0; i < index; i++) {
    if (!selector[i]) {
      selector.splice(i, 1, {} as SelectorLayer);
    }
  }
  selector.splice(index, 1, layer);
}

function setOverlaysToLocalStorage(overlay: Overlays) {
  const overlays = preferences.get('yeti-map-layers-overlays', {}) as Overlays;
  preferences.set('yeti-map-layers-overlays', { ...overlays, ...overlay });
}

/**
 * The store: its computed getters expose the read-only state. Functions act as mutations (to mutate state) or actions
 * (api calls)
 */
// the answer of the elevation service: the lines with their elevations, or an error
export type WpsAltiResult = {
  status?: string;
  message?: string;
  features?: { geometry: { coordinates: number[][] } }[];
};

export const useYetixStore = defineStore('yetix', () => {
  /** Read-only reactive state */
  const state = reactive(defaultState()) as State;

  // T: the data of the answer, as the caller reads it
  function fetchApi<T = unknown>(url: string) {
    return http.get<T>(state.API_URL + url);
  }

  // getters for the read-only state
  const BLEND_MODES_CLASS_NAME = computed(() => state.BLEND_MODES_CLASS_NAME);
  const BLEND_MODES_MAX_ZOOM = computed(() => state.BLEND_MODES_MAX_ZOOM);
  const BLEND_MODES_MIN_ZOOM = computed(() => state.BLEND_MODES_MIN_ZOOM);
  const DANGER_MAX_WHEN_MRD = computed(() => state.DANGER_MAX_WHEN_MRD);
  const VALID_MINIMUM_MAP_ZOOM = computed(() => state.VALID_MINIMUM_MAP_ZOOM);
  const YETI_LAYER_OPACITY = computed(() => state.YETI_LAYER_OPACITY);
  const ZOOM_DELTA = computed(() => state.ZOOM_DELTA);
  const tabs = computed(() => state.tabs);
  const activeTab = computed(() => state.activeTab);
  const bra = computed(() => state.bra);
  const method = computed(() => state.method);
  const baseLayersSelector = computed(() => state.baseLayersSelector);
  const slopesLayersSelector = computed(() => state.slopesLayersSelector);
  const yetiLayersSelector = computed(() => state.yetiLayersSelector);
  const showYeti = computed(() => state.showYeti);
  const yetiOk = computed(() => state.yetiOk);
  const yetiData = computed(() => state.yetiData);
  const yetiExtent = computed(() => state.yetiExtent);
  const yetiLegend = computed(() => state.yetiLegend);
  const areas = computed(() => state.areas);
  const areaOk = computed(() => state.areaOk);
  const showAreas = computed(() => state.showAreas);
  const features = computed(() => state.features);
  const hasFeatures = computed(() => !!state.features.length);
  const featuresTitle = computed(() => state.featuresTitle);
  const featuresLength = computed(() => state.featuresLength);
  const overlaysLayersSelector = computed(() => state.overlaysLayersSelector);
  const mountains = computed(() => state.mountains);
  const bulletinsLoaded = computed(() => state.bulletinsLoaded);
  const showAvalancheBulletins = computed(() => state.showAvalancheBulletins);
  const selectedBulletin = computed(() => state.selectedBulletin);
  const winterRoutes = computed(() => state.winterRoutes);
  const hasWinterRoutes = computed(() => !!state.winterRoutes.length);
  const showWinterRoute = computed(() => state.showWinterRoute);
  const winterRouteLegend = computed(() => state.winterRouteLegend);
  const showProtectedAreas = computed(() => state.showProtectedAreas);
  const nivoses = computed(() => state.nivoses);
  const showNivoses = computed(() => state.showNivoses);
  const romma = computed(() => state.romma);
  const showRomma = computed(() => state.showRomma);
  const flowcapt = computed(() => state.flowcapt);
  const showFlowcapt = computed(() => state.showFlowcapt);
  const dataAvalanche = computed(() => state.dataAvalanche);
  const showDataAvalanche = computed(() => state.showDataAvalanche);
  const dataAvalancheAll = computed(() => state.dataAvalancheAll);
  const ffvl = computed(() => state.ffvl);
  const showFfvl = computed(() => state.showFfvl);
  const mapZoom = computed(() => state.mapZoom);
  const editMode = computed(() => state.editMode);
  const validSimplifyTolerance = computed(() => state.validSimplifyTolerance);

  // mutations
  function setTabs(tabs: YetiTab[]) {
    state.tabs = tabs;
  }
  function setActiveTab(index: number) {
    state.activeTab = index;
  }
  // the values come from the inputs of the panels
  function setBra(prop: keyof Bra, value: unknown) {
    (state.bra as Record<string, unknown>)[prop] = value;
  }
  function setMethod(prop: keyof Method, value: unknown) {
    (state.method as Record<string, unknown>)[prop] = value;
  }
  function setBaseLayersSelector(layers: SelectorLayer[]) {
    state.baseLayersSelector = layers;
  }
  function setSlopesLayersSelector(layers: SelectorLayer[]) {
    state.slopesLayersSelector = layers;
  }
  function addLayerToYetiLayersSelector(layer: SelectorLayer, index: number) {
    addLayerToSelector(state.yetiLayersSelector, layer, index);
  }
  function setShowYeti(showYeti: boolean) {
    state.showYeti = showYeti;
  }
  function setYetiOk(yetiOk: boolean) {
    state.yetiOk = yetiOk;
    if (yetiOk) {
      setShowYeti(true);
    }
  }
  function setYetiData(yetiData: string | null) {
    state.yetiData = yetiData;
  }
  function setYetiExtent(yetiExtent: number[]) {
    state.yetiExtent = yetiExtent;
  }
  function setYetiLegend(yetiLegend: State['yetiLegend']) {
    state.yetiLegend = yetiLegend;
  }
  function setAreas(areas: State['areas']) {
    state.areas = areas;
  }
  function setAreaOk(areaOk: boolean) {
    state.areaOk = areaOk;
  }
  function setShowAreas(showAreas: boolean) {
    state.showAreas = showAreas;
  }
  function setFeatures(features: Feature<LineString>[]) {
    // OpenLayers features, kept out of reactivity (as the map layers): the array is replaced, never changed in place
    state.features = markRaw(features);
    // store features in localstorage, rounded to 1 meter
    const coords = features.map((feature) =>
      feature
        .getGeometry()!
        .getCoordinates()
        .map((coord) => [Math.round(coord[0]), Math.round(coord[1]), Math.round(coord[2])])
    );
    preferences.set('yeti-map-features', coords);
  }
  function setFeaturesTitle(featuresTitle: string) {
    state.featuresTitle = featuresTitle;
    // store features title in localstorage
    preferences.set('yeti-map-features-title', featuresTitle);
  }
  function setFeaturesLength(featuresLength: number) {
    state.featuresLength = featuresLength;
  }
  function addLayerToOverlaysLayersSelector(layer: SelectorLayer, index: number) {
    addLayerToSelector(state.overlaysLayersSelector, layer, index);
  }
  function setAllMountains(mountains: Record<string, BulletinMountain[]>) {
    state.mountains.all = mountains;
  }
  function setVisibleMountains(mountains: Record<string, BulletinMountain[]>) {
    state.mountains.visible = mountains;
  }
  function setSelectedBulletin(bulletin: SelectedBulletin | null) {
    state.selectedBulletin = bulletin;
  }
  function setShowAvalancheBulletins(showAvalancheBulletins: boolean) {
    state.showAvalancheBulletins = showAvalancheBulletins;
    setOverlaysToLocalStorage({ avalanche: showAvalancheBulletins });
  }
  function setBulletinsLoaded(bool: boolean) {
    state.bulletinsLoaded = bool;
  }
  function setWinterRoutes(routes: Feature[]) {
    // not proxied: a feature set through a proxy would stay indexed by its proxy in the layer source, which then
    // would not take the route again once unselected
    state.winterRoutes = markRaw(routes);
  }
  function setShowWinterRoute(showWinterRoute: boolean) {
    state.showWinterRoute = showWinterRoute;
    setOverlaysToLocalStorage({ winterRoute: showWinterRoute });
  }
  function setWinterRouteLegend(winterRouteLegend: WinterRouteLegendItem[] | null) {
    state.winterRouteLegend = winterRouteLegend;
  }
  function setShowProtectedAreas(showProtectedAreas: boolean) {
    state.showProtectedAreas = showProtectedAreas;
    setOverlaysToLocalStorage({ protectedAreas: showProtectedAreas });
  }
  function setNivoses(nivoses: FeatureProperties[]) {
    state.nivoses = nivoses;
  }
  function setShowNivoses(showNivoses: boolean) {
    state.showNivoses = showNivoses;
    setOverlaysToLocalStorage({ nivoses: showNivoses });
  }
  function setRomma(romma: FeatureProperties[]) {
    state.romma = romma;
  }
  function setShowRomma(showRomma: boolean) {
    state.showRomma = showRomma;
    setOverlaysToLocalStorage({ romma: showRomma });
  }
  function setFlowcapt(flowcapt: FeatureProperties[]) {
    state.flowcapt = flowcapt;
  }
  function setShowFlowcapt(showFlowcapt: boolean) {
    state.showFlowcapt = showFlowcapt;
    setOverlaysToLocalStorage({ flowcapt: showFlowcapt });
  }
  function setDataAvalanche(dataAvalanche: FeatureProperties[]) {
    state.dataAvalanche = dataAvalanche;
  }
  function setShowDataAvalanche(showDataAvalanche: boolean) {
    state.showDataAvalanche = showDataAvalanche;
    setOverlaysToLocalStorage({ dataAvalanche: showDataAvalanche });
  }
  function setDataAvalancheAll(dataAvalancheAll: boolean) {
    state.dataAvalancheAll = dataAvalancheAll;
  }
  function setFfvl(ffvl: FeatureProperties[]) {
    state.ffvl = ffvl;
  }
  function setShowFfvl(showFfvl: boolean) {
    state.showFfvl = showFfvl;
    setOverlaysToLocalStorage({ ffvl: showFfvl });
  }
  function setMapZoom(mapZoom: number) {
    state.mapZoom = mapZoom;
  }
  function setEditMode(editMode: boolean) {
    state.editMode = editMode;
  }
  function setValidSimplifyTolerance(validSimplifyTolerance: boolean) {
    state.validSimplifyTolerance = validSimplifyTolerance;
    // when validSimplifyTolerance is OK
    // check state for editMode:
    // if it's on, store it (tmp), and retrieve state later
    if (validSimplifyTolerance) {
      if (state.editMode) {
        state.tmpEditMode = true;
        setEditMode(false);
      }
    } else if (state.tmpEditMode) {
      setEditMode(true);
      state.tmpEditMode = false;
    }
  }
  function setDefault() {
    // revert all state properties to default: a fresh copy, as the arrays are changed in place (it shared the
    // default arrays, and skipped the values null by default)
    Object.assign(state, defaultState());
    // read localstorage and modify
    const mapOverlays = preferences.get('yeti-map-layers-overlays', {
      avalanche: showAvalancheBulletins.value,
      winterRoute: showWinterRoute.value,
      protectedAreas: showProtectedAreas.value,
      dataAvalanche: showDataAvalanche.value,
      nivoses: showNivoses.value,
      romma: showRomma.value,
      flowcapt: showFlowcapt.value,
      ffvl: showFfvl.value,
    }) as Overlays;
    setShowAvalancheBulletins(mapOverlays.avalanche!);
    setShowWinterRoute(mapOverlays.winterRoute!);
    setShowProtectedAreas(mapOverlays.protectedAreas!);
    setShowDataAvalanche(mapOverlays.dataAvalanche!);
    setShowNivoses(mapOverlays.nivoses!);
    setShowRomma(mapOverlays.romma!);
    setShowFlowcapt(mapOverlays.flowcapt!);
    setShowFfvl(mapOverlays.ffvl!);
    // features (routeLayer)
    // first, get saved features
    const savedFeatures = (preferences.get('yeti-map-features', []) as number[][][]).map(
      (feature) => new ol.Feature(new ol.geom.LineString(feature))
    );
    // if data, set features/featuresTitle
    if (savedFeatures.length) {
      setFeatures(savedFeatures);
      setFeaturesTitle(preferences.get('yeti-map-features-title', state.featuresTitle) as string);
    }
  }

  // actions
  function fetchAreas() {
    return fetchApi('yeti-extent');
  }
  function fetchMountains() {
    return fetchApi('zonesbra');
  }
  function fetchBulletins<T = unknown>() {
    return fetchApi<T>('bra');
  }
  function fetchNivoses() {
    return fetchApi('nivoses');
  }
  function fetchRomma() {
    return fetchApi('romma');
  }
  function fetchFlowcapt() {
    return fetchApi('flowcapt');
  }
  function fetchDataAvalanche() {
    return fetchApi('data-avalanche');
  }
  function fetchFfvl() {
    return fetchApi('ffvl');
  }
  function fetchWpsAlti(points: number[][], interpolate: number) {
    const params = {
      identifier: 'alti',
      operation: 'execute',
      inputs: {
        points,
        datum: 'EPSG:4326',
        interpolate,
      },
    };
    return http.post<WpsAltiResult>(state.API_URL + 'yeti-wps-json', params);
  }

  return {
    BLEND_MODES_CLASS_NAME,
    BLEND_MODES_MAX_ZOOM,
    BLEND_MODES_MIN_ZOOM,
    DANGER_MAX_WHEN_MRD,
    VALID_MINIMUM_MAP_ZOOM,
    YETI_LAYER_OPACITY,
    ZOOM_DELTA,
    tabs,
    activeTab,
    bra,
    method,
    baseLayersSelector,
    slopesLayersSelector,
    yetiLayersSelector,
    showYeti,
    yetiOk,
    yetiData,
    yetiExtent,
    yetiLegend,
    areas,
    areaOk,
    showAreas,
    features,
    hasFeatures,
    featuresTitle,
    featuresLength,
    overlaysLayersSelector,
    mountains,
    bulletinsLoaded,
    showAvalancheBulletins,
    selectedBulletin,
    winterRoutes,
    hasWinterRoutes,
    showWinterRoute,
    winterRouteLegend,
    showProtectedAreas,
    nivoses,
    showNivoses,
    romma,
    showRomma,
    flowcapt,
    showFlowcapt,
    dataAvalanche,
    showDataAvalanche,
    dataAvalancheAll,
    ffvl,
    showFfvl,
    mapZoom,
    editMode,
    validSimplifyTolerance,
    setTabs,
    setActiveTab,
    setBra,
    setMethod,
    setBaseLayersSelector,
    setSlopesLayersSelector,
    addLayerToYetiLayersSelector,
    setShowYeti,
    setYetiOk,
    setYetiData,
    setYetiExtent,
    setYetiLegend,
    setAreas,
    setAreaOk,
    setShowAreas,
    setFeatures,
    setFeaturesTitle,
    setFeaturesLength,
    addLayerToOverlaysLayersSelector,
    setAllMountains,
    setVisibleMountains,
    setShowAvalancheBulletins,
    setSelectedBulletin,
    setBulletinsLoaded,
    setWinterRoutes,
    setShowWinterRoute,
    setWinterRouteLegend,
    setShowProtectedAreas,
    setNivoses,
    setShowNivoses,
    setRomma,
    setShowRomma,
    setFlowcapt,
    setShowFlowcapt,
    setDataAvalanche,
    setShowDataAvalanche,
    setDataAvalancheAll,
    setFfvl,
    setShowFfvl,
    setMapZoom,
    setEditMode,
    setValidSimplifyTolerance,
    setDefault,
    fetchAreas,
    fetchMountains,
    fetchBulletins,
    fetchNivoses,
    fetchRomma,
    fetchFlowcapt,
    fetchDataAvalanche,
    fetchFfvl,
    fetchWpsAlti,
  };
});

export type Yetix = ReturnType<typeof useYetixStore>;
