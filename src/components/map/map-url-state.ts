// The settings of a document map (layers, protection areas) are kept on this device, in the local storage,
// with short stable ids rather than the titles of the layers (which are translated keys and may change with the map
// engine): they follow the user from a document to the next one, and survive a reload and a new tab.
// Of the base layer, only its category is kept (map-layers.ts): each document shows the layer of that category in its
// country, an IGN map in France and a swisstopo one in Switzerland. The "Tracks" and "Routes" overlays are not kept: they
// are turned on to explore an area, and each one fetches data as the map moves. The "Waypoints" one is kept apart, for
// each type of page (waypoints-overlay.ts).
// The pinned side of the map is not kept: it is only read from the URL (?pin=top), and a page without it is not pinned.
// What a map shows is also written in the URL of its page, with the same ids
// (?layer=ign&slopes=ign,swiss&overlays=outing,route&pin=top), to share it or bookmark it: a link with them shows them on
// its page, without changing what the device keeps. On the lists of documents (/outings, /routes...), the URL is the only
// place of the settings: they are not stored.

import type { LocationQuery, LocationQueryRaw } from 'vue-router';

import { DENSITY_TYPES, type DensityType } from './density-overlays';
import { CAMPTOPO_MODES, type CampTopoMode } from './map-camptopo';
import {
  baseLayers,
  CAMPTOPO_TITLE,
  categoryOf,
  LAYER_CATEGORIES,
  mapSlopeLayers,
  type LayerCategory,
} from './map-layers';
import { MAP_URL_KEYS } from './map-url-keys';

import { getPreferences } from '@/js/vue-plugins/local-storage';

// the overlays of points, the avalanche bulletins, the ski routes and the coverage of Yeti (on its map only), in the key of the overlays of the tracks
// (?overlays=outing,nivoses): their ids are part of the URLs people shared, never change one (default-overlays.ts has the
// layers they stand for)
export const POINT_OVERLAY_IDS = [
  'coverage',
  'bulletins',
  'data-avalanche',
  'winter-routes',
  'nivoses',
  'romma',
  'flowcapt',
  'ffvl',
  'airspaces',
  'transport',
] as const;
export type PointOverlayId = (typeof POINT_OVERLAY_IDS)[number];
// the tracks of the partner outings in the "Tracks" (outings) overlay: a token of the same key (?overlays=outing,partners),
// which only counts with the outings overlay (no key of its own: the unknown ones end up in the filters of a list)
export const PARTNER_TRACKS_TOKEN = 'partners';

export type MapUrlState = {
  base: string;
  // the setting of the CampTopo map (map-camptopo.ts), part of the id of the layer (?layer=camptopo-ski)
  campTopo?: CampTopoMode;
  slopes: string[];
  overlays: DensityType[];
  // the tracks of the partner outings are in the "Tracks" overlay (off when it is)
  partnerTracks?: boolean;
  // the overlays of points shown; undefined when the link does not say (what this device shows stays)
  points?: PointOverlayId[];
  // the "Waypoints" overlay, on or off; not given when it is the default of the page (waypoints-overlay.ts)
  waypoints?: boolean;
  // the protection areas shown or hidden; in a URL, only when it differs from the default of the page
  protection: boolean;
  // '' when the map is not pinned, 'window' when it fills the window
  pin: string;
};

export const PIN_SIDES = ['top', 'right', 'window'];

// the ids are stored on devices and part of the URLs people shared: never change one
const BASE_IDS: Record<string, string> = {
  OpenTopoMap: 'otm',
  'ESRI World Imagery': 'esri',
  'Public transport': 'transport',
  'IGN maps': 'ign',
  'IGN ortho': 'ign-ortho',
  SwissTopo: 'swiss',
  'SwissTopo ortho': 'swiss-ortho',
  'IGN raster (es)': 'es',
  'IGN ortho (es)': 'es-ortho',
  'ICGC raster (ca)': 'ca',
  'ICGC ortho (ca)': 'ca-ortho',
  'Basemap (at)': 'at',
  'Basemap ortho (at)': 'at-ortho',
  'Ordnance Survey (uk)': 'uk',
  // with its setting after it (campTopoId)
  CampTopo: 'camptopo',
};
// ?layer=camptopo, camptopo-ski...: no key of its own, the unknown ones end up in the filters of a list
const campTopoId = (mode: CampTopoMode = 'base') =>
  mode === 'base' ? BASE_IDS[CAMPTOPO_TITLE] : `${BASE_IDS[CAMPTOPO_TITLE]}-${mode}`;
const layerId = (base: string, campTopo?: CampTopoMode) =>
  base === CAMPTOPO_TITLE ? campTopoId(campTopo) : BASE_IDS[base];
const SLOPE_IDS: Record<string, string> = {
  'Expert slopes': 'expert',
  'IGN Slopes': 'ign',
  'SwissTopo Slopes': 'swiss',
};

const invert = (ids: Record<string, string>) => Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
const baseTitles = invert(BASE_IDS);
const slopeTitles = invert(SLOPE_IDS);

// anything but a string (a value of the local storage written by something else) is no value
const first = (value: unknown): string => {
  const item = Array.isArray(value) ? value[0] : value;
  return typeof item === 'string' ? item : '';
};
const list = (value: unknown) =>
  first(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

// what the URL asks for; an unknown id, or one that is not offered, is ignored
export function parseMapUrl(query: LocationQuery): Partial<MapUrlState> {
  const state: Partial<MapUrlState> = {};

  const layer = first(query.layer);
  const campTopo = CAMPTOPO_MODES.find((mode) => layer === campTopoId(mode));
  const base = campTopo ? CAMPTOPO_TITLE : baseTitles[layer];
  if (base && baseLayers.some((item) => item.title === base)) {
    state.base = base;
    if (campTopo) state.campTopo = campTopo;
  }

  if (query.slopes !== undefined) {
    const known = new Set(mapSlopeLayers.map((layer) => layer.title));
    // one at a time: of the several of an older link or stored setting, the last one chosen
    state.slopes = list(query.slopes)
      .map((id) => slopeTitles[id])
      .filter((title) => title && known.has(title))
      .slice(-1);
  }

  if (query.overlays !== undefined) {
    state.overlays = DENSITY_TYPES.filter((type) => list(query.overlays).includes(type));
    state.points = POINT_OVERLAY_IDS.filter((id) => list(query.overlays).includes(id));
    if (list(query.overlays).includes(PARTNER_TRACKS_TOKEN)) state.partnerTracks = true;
  }

  const waypoints = first(query.waypoints);
  if (waypoints === '1' || waypoints === '0') state.waypoints = waypoints === '1';

  // '0' was written when they were shown by default
  const protection = first(query.protection);
  if (protection === '1' || protection === '0') state.protection = protection === '1';

  const pin = first(query.pin);
  if (PIN_SIDES.includes(pin)) state.pin = pin;

  return state;
}

// the query with the map settings replaced by the current ones, and the other parameters untouched
export function withMapUrl(
  query: LocationQuery,
  state: MapUrlState,
  defaultBase: string,
  // the protection areas are shown by default on this page (/map, a paragliding take-off)
  defaultProtection = false
): LocationQueryRaw {
  const result: LocationQueryRaw = { ...query };
  for (const key of MAP_URL_KEYS) delete result[key];

  if (state.base !== defaultBase && BASE_IDS[state.base]) result.layer = layerId(state.base, state.campTopo);
  const slopes = state.slopes.map((title) => SLOPE_IDS[title]).filter(Boolean);
  if (slopes.length) result.slopes = slopes.join(',');
  const partners = state.partnerTracks && state.overlays.includes('outing') ? [PARTNER_TRACKS_TOKEN] : [];
  const overlays = [...state.overlays, ...partners, ...(state.points ?? [])];
  if (overlays.length) result.overlays = overlays.join(',');
  if (state.waypoints !== undefined) result.waypoints = state.waypoints ? '1' : '0';
  if (state.protection !== defaultProtection) result.protection = state.protection ? '1' : '0';
  if (state.pin) result.pin = state.pin;

  return result;
}

// the settings stored on this device are written as a query would be: the same ids, the same reading. A map has them
// under the names of its own when its owner gives a key (the settingsKey of C2cMap): a prefix of the names, so that
// another portal keeps its choices apart from those of the document pages
const preferences = () => getPreferences('DocumentMap');

function storedQuery(key = ''): LocationQuery {
  const stored = preferences();
  // what another tab stored since this one read it
  stored.reload();
  return (stored.get(`${key}settings`) ?? {}) as LocationQuery;
}

// the stored settings but the base layer: its category is stored instead (storedLayerCategory). The overlays some devices
// stored before they were no longer kept are ignored
export function storedMapSettings(
  key = ''
): Partial<Omit<MapUrlState, 'base' | 'overlays' | 'partnerTracks' | 'points' | 'pin'>> {
  const query = storedQuery(key);
  const { slopes, protection } = parseMapUrl(query);
  // next to the category
  const campTopo = CAMPTOPO_MODES.find((mode) => mode === first(query.campTopo));
  return {
    ...(slopes && { slopes }),
    ...(protection !== undefined && { protection }),
    ...(campTopo && { campTopo }),
  };
}

// the category of base layer chosen on this device; the devices that stored a layer (before the categories) keep its one
export function storedLayerCategory(key = ''): LayerCategory | undefined {
  const query = storedQuery(key);
  const category = first(query.category) as LayerCategory;
  if (LAYER_CATEGORIES.includes(category)) return category;
  const base = parseMapUrl(query).base;
  return base ? categoryOf(base) : undefined;
}

// a setting the user changed, kept with the stored ones: the others shown by the page (from its link) are not stored. Only
// what differs from the default is written; the overlays and the pinned side are not kept from a page to the next (a pin
// a device stored before is dropped at the next change)
export function storeMapSettings(
  change: Partial<Omit<MapUrlState, 'base' | 'overlays' | 'partnerTracks' | 'points' | 'pin'>> & {
    category?: LayerCategory;
  },
  defaultBase: string,
  key = ''
) {
  const { category = storedLayerCategory(key), ...settings } = change;
  const { protection, ...state } = { slopes: [], overlays: [], ...storedMapSettings(key), ...settings };
  try {
    const query: LocationQueryRaw = withMapUrl(
      {},
      { ...state, protection: false, base: defaultBase, pin: '' },
      defaultBase
    );
    // the choice of the user, shown or hidden: the pages have different defaults
    if (protection !== undefined) query.protection = protection ? '1' : '0';
    if (category && category !== categoryOf(defaultBase)) query.category = category;
    if (state.campTopo && state.campTopo !== 'base') query.campTopo = state.campTopo;
    preferences().set(`${key}settings`, query);
  } catch {
    // no storage (private window, full or blocked): the settings last as long as the page
  }
}

// The rest of what a map shows, kept on this device only for the maps that ask for it (the rememberDisplay of C2cMap: a tool
// one comes back to, as Yeti, not the page of a document): the base layer itself, not only its category, the "Tracks" and
// "Routes" overlays, the opacities, and a grey map of its own, apart from the setting of the account the others follow
export type MapDisplay = {
  base: string;
  // the setting of CampTopo, kept with the layer (and only while it is the one kept)
  campTopo: CampTopoMode;
  overlays: DensityType[];
  partnerTracks: boolean;
  // by title of layer
  slopesOpacity: Record<string, number>;
  protectionOpacity: number;
  // the map is grey, with or without slopes
  grey: boolean;
  // the map is grey whenever slopes are shown
  greyWithSlopes: boolean;
};

const isOpacity = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

function storedDisplay(key: string): Record<string, unknown> {
  const stored = preferences();
  // what another tab stored since this one read it
  stored.reload();
  const value = stored.get<unknown>(`${key}display`);
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function storedMapDisplay(key: string): Partial<MapDisplay> {
  const { layer, overlays, slopesOpacity, protectionOpacity, grey, greyWithSlopes } = storedDisplay(key);
  const display: Partial<MapDisplay> = {};
  const { base, campTopo } = parseMapUrl({ layer: first(layer) });
  if (base) display.base = base;
  if (campTopo) display.campTopo = campTopo;
  if (overlays !== undefined) {
    display.overlays = DENSITY_TYPES.filter((type) => list(overlays).includes(type));
    display.partnerTracks = list(overlays).includes(PARTNER_TRACKS_TOKEN);
  }
  if (slopesOpacity !== null && typeof slopesOpacity === 'object') {
    display.slopesOpacity = Object.fromEntries(
      Object.entries(slopesOpacity)
        .filter(([id, opacity]) => slopeTitles[id] && isOpacity(opacity))
        .map(([id, opacity]) => [slopeTitles[id], opacity as number])
    );
  }
  if (isOpacity(protectionOpacity)) display.protectionOpacity = protectionOpacity;
  if (typeof grey === 'boolean') display.grey = grey;
  if (typeof greyWithSlopes === 'boolean') display.greyWithSlopes = greyWithSlopes;
  return display;
}

/** What the user changed, kept with the rest: with the ids of the URL, as the settings */
export function storeMapDisplay(change: Partial<MapDisplay>, key: string) {
  const { base, campTopo, overlays, partnerTracks, slopesOpacity, ...others } = change;
  const kept = storedMapDisplay(key);
  const stored: Record<string, unknown> = { ...storedDisplay(key), ...others };
  if (base && BASE_IDS[base]) stored.layer = layerId(base, campTopo ?? kept.campTopo);
  if (overlays || partnerTracks !== undefined) {
    const partners = partnerTracks ?? kept.partnerTracks;
    stored.overlays = [...(overlays ?? kept.overlays ?? []), ...(partners ? [PARTNER_TRACKS_TOKEN] : [])].join(',');
  }
  if (slopesOpacity) {
    // the layers changed, with those already kept
    stored.slopesOpacity = Object.fromEntries(
      Object.entries({ ...kept.slopesOpacity, ...slopesOpacity }).map(([title, opacity]) => [SLOPE_IDS[title], opacity])
    );
  }
  try {
    preferences().set(`${key}display`, stored);
  } catch {
    // no storage (private window, full or blocked): what is shown lasts as long as the page
  }
}
