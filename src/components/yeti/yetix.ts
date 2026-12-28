/*
 * Yetix
 * State management for Yeti, as a Pinia store
 *
 * - Read-only state
 * - State mutations can only occur here
 * - Actions call API
 */

import type { Geometry } from 'geojson';
import { defineStore } from 'pinia';
import { computed, reactive } from 'vue';

import type {
  RouteLine,
  SelectedBulletin,
  SelectorLayer,
  WinterRoute,
  WinterRouteLegendItem,
  YetiLegend,
  YetiTab,
} from './yetix-types';

import c2c from '@/js/apis/c2c';
import http from '@/js/apis/http';
import { fromLonLat, toLonLat } from '@/js/geo/projection';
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
    | 'avalanche'
    | 'winterRoute'
    | 'protectedAreas'
    | 'dataAvalanche'
    | 'dataAvalancheAll'
    | 'nivoses'
    | 'romma'
    | 'flowcapt'
    | 'ffvl'
    | 'areas'
    | 'airspaces',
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

  features: [] as RouteLine[],
  featuresTitle: 'New route',
  featuresLength: 0,

  // overlays selector
  overlaysLayersSelector: [] as SelectorLayer[],

  showAvalancheBulletins: false,
  // the bulletin whose detail the Bulletin tab shows
  selectedBulletin: null as SelectedBulletin | null,

  winterRoutes: [] as WinterRoute[],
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

  // the airspaces of openAIP: vector tiles of the API, nothing in the store but whether they are shown
  showAirspaces: false,

  // the public transport lines and stops: vector tiles, nothing in the store but whether they are shown
  showTransport: false,

  mapZoom: 0,
  editMode: false,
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

// the overlays every map offers (default-overlays.ts): their switches are in this store, for all the maps
const SHARED_OVERLAYS = [
  'showAvalancheBulletins',
  'showWinterRoute',
  'showDataAvalanche',
  'dataAvalancheAll',
  'showNivoses',
  'showRomma',
  'showFlowcapt',
  'showFfvl',
  'showTransport',
] as const;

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

  // What the other maps show of the overlays, put aside while Yeti is open (setDefault) and given back when it is left
  // (leave): neither changes what the other shows. Null when Yeti is not open
  let otherMapsOverlays: Record<(typeof SHARED_OVERLAYS)[number], boolean> | null = null;

  // the choices made on Yeti only: those of the other maps last as long as the app is open
  function setOverlaysToLocalStorage(overlay: Overlays) {
    if (!otherMapsOverlays) return;
    // what another tab stored since this one read it
    preferences.reload();
    const overlays = preferences.get('yeti-map-layers-overlays', {}) as Overlays;
    try {
      preferences.set('yeti-map-layers-overlays', { ...overlays, ...overlay });
    } catch {
      // no storage (private window, full or blocked): the choice lasts as long as the page
    }
  }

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
  const showAirspaces = computed(() => state.showAirspaces);
  const showTransport = computed(() => state.showTransport);
  const mapZoom = computed(() => state.mapZoom);
  const editMode = computed(() => state.editMode);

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
  function setShowAreas(showAreas: boolean, persist = true) {
    state.showAreas = showAreas;
    if (persist) setOverlaysToLocalStorage({ areas: showAreas });
  }
  function setFeatures(features: RouteLine[]) {
    // the lines of the route, in degrees: the array is replaced, never changed in place
    state.features = features;
    // stored as they always were, in web mercator metres rounded to 1 meter
    const coords = features.map((line) =>
      line.map((position) => {
        const [x, y] = fromLonLat(position);
        return [Math.round(x), Math.round(y), Math.round(position[2] ?? 0)];
      })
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
  function setSelectedBulletin(bulletin: SelectedBulletin | null) {
    state.selectedBulletin = bulletin;
  }
  function setShowAvalancheBulletins(showAvalancheBulletins: boolean, persist = true) {
    state.showAvalancheBulletins = showAvalancheBulletins;
    if (persist) setOverlaysToLocalStorage({ avalanche: showAvalancheBulletins });
  }
  function setWinterRoutes(routes: WinterRoute[]) {
    state.winterRoutes = routes;
  }
  function setShowWinterRoute(showWinterRoute: boolean, persist = true) {
    state.showWinterRoute = showWinterRoute;
    if (persist) setOverlaysToLocalStorage({ winterRoute: showWinterRoute });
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
  function setShowNivoses(showNivoses: boolean, persist = true) {
    state.showNivoses = showNivoses;
    if (persist) setOverlaysToLocalStorage({ nivoses: showNivoses });
  }
  function setRomma(romma: FeatureProperties[]) {
    state.romma = romma;
  }
  function setShowRomma(showRomma: boolean, persist = true) {
    state.showRomma = showRomma;
    if (persist) setOverlaysToLocalStorage({ romma: showRomma });
  }
  function setFlowcapt(flowcapt: FeatureProperties[]) {
    state.flowcapt = flowcapt;
  }
  function setShowFlowcapt(showFlowcapt: boolean, persist = true) {
    state.showFlowcapt = showFlowcapt;
    if (persist) setOverlaysToLocalStorage({ flowcapt: showFlowcapt });
  }
  function setDataAvalanche(dataAvalanche: FeatureProperties[]) {
    state.dataAvalanche = dataAvalanche;
  }
  function setShowDataAvalanche(showDataAvalanche: boolean, persist = true) {
    state.showDataAvalanche = showDataAvalanche;
    if (persist) setOverlaysToLocalStorage({ dataAvalanche: showDataAvalanche });
  }
  function setDataAvalancheAll(dataAvalancheAll: boolean) {
    state.dataAvalancheAll = dataAvalancheAll;
    setOverlaysToLocalStorage({ dataAvalancheAll });
  }
  function setFfvl(ffvl: FeatureProperties[]) {
    state.ffvl = ffvl;
  }
  function setShowFfvl(showFfvl: boolean, persist = true) {
    state.showFfvl = showFfvl;
    if (persist) setOverlaysToLocalStorage({ ffvl: showFfvl });
  }
  function setShowAirspaces(showAirspaces: boolean, persist = true) {
    state.showAirspaces = showAirspaces;
    if (persist) setOverlaysToLocalStorage({ airspaces: showAirspaces });
  }
  // not on Yeti: nothing to store
  function setShowTransport(showTransport: boolean) {
    state.showTransport = showTransport;
  }
  function setMapZoom(mapZoom: number) {
    state.mapZoom = mapZoom;
  }
  function setEditMode(editMode: boolean) {
    state.editMode = editMode;
  }
  // Yeti is opened
  function setDefault() {
    otherMapsOverlays ??= Object.fromEntries(SHARED_OVERLAYS.map((name) => [name, state[name]])) as Record<
      (typeof SHARED_OVERLAYS)[number],
      boolean
    >;
    // revert all state properties to default: a fresh copy, as the arrays are changed in place (it shared the
    // default arrays, and skipped the values null by default)
    Object.assign(state, defaultState());
    // read localstorage and modify, with what another tab stored
    preferences.reload();
    const mapOverlays = preferences.get('yeti-map-layers-overlays', {
      avalanche: showAvalancheBulletins.value,
      winterRoute: showWinterRoute.value,
      protectedAreas: showProtectedAreas.value,
      dataAvalanche: showDataAvalanche.value,
      nivoses: showNivoses.value,
      romma: showRomma.value,
      flowcapt: showFlowcapt.value,
      ffvl: showFfvl.value,
      airspaces: showAirspaces.value,
    }) as Overlays;
    setShowAvalancheBulletins(mapOverlays.avalanche!);
    setShowWinterRoute(mapOverlays.winterRoute!);
    setShowProtectedAreas(mapOverlays.protectedAreas!);
    setShowDataAvalanche(mapOverlays.dataAvalanche!, false);
    setShowNivoses(mapOverlays.nivoses!, false);
    setShowRomma(mapOverlays.romma!, false);
    setShowFlowcapt(mapOverlays.flowcapt!, false);
    setShowFfvl(mapOverlays.ffvl!, false);
    setShowAreas(!!mapOverlays.areas, false);
    state.dataAvalancheAll = !!mapOverlays.dataAvalancheAll;
    // absent from what the devices stored before it: off
    setShowAirspaces(mapOverlays.airspaces ?? false, false);
    // features (routeLayer)
    // first, get saved features
    const savedFeatures = (preferences.get('yeti-map-features', []) as number[][][]).map((line) =>
      line.map((position) => {
        // toLonLat keeps the elevation: only x and y, then the elevation once
        const [lon, lat] = toLonLat(position);
        return [lon, lat, position[2] ?? 0];
      })
    );
    // if data, set features/featuresTitle
    if (savedFeatures.length) {
      setFeatures(savedFeatures);
      setFeaturesTitle(preferences.get('yeti-map-features-title', state.featuresTitle) as string);
    }
  }

  // Yeti is left for another page
  function leave() {
    if (otherMapsOverlays) Object.assign(state, otherMapsOverlays);
    otherMapsOverlays = null;
  }

  // actions
  function fetchAreas() {
    return fetchApi('yeti-extent');
  }
  // the weather stations of the API of c2c, under the name of the beacons of Yeti they replaced: the id `nivoses` is in
  // the URLs people shared and in the stored preferences
  function fetchNivoses() {
    return c2c.getWeatherStations();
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
    showAirspaces,
    showTransport,
    mapZoom,
    editMode,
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
    setShowAvalancheBulletins,
    setSelectedBulletin,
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
    setShowAirspaces,
    setShowTransport,
    setMapZoom,
    setEditMode,
    setDefault,
    leave,
    fetchAreas,
    fetchNivoses,
    fetchRomma,
    fetchFlowcapt,
    fetchDataAvalanche,
    fetchFfvl,
    fetchWpsAlti,
  };
});

export type Yetix = ReturnType<typeof useYetixStore>;
