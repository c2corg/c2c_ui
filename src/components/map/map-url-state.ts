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
import { baseLayers, categoryOf, LAYER_CATEGORIES, mapSlopeLayers, type LayerCategory } from './map-layers';
import { MAP_URL_KEYS } from './map-url-keys';

import { getPreferences } from '@/js/vue-plugins/local-storage';

// the overlays of points, the avalanche bulletins and the ski routes, in the key of the overlays of the tracks
// (?overlays=outing,nivoses): their ids are part of the URLs people shared, never change one (default-overlays.ts has the
// layers they stand for). Yeti writes its bulletins and ski routes in a key of its own (yeti-url.ts)
export const POINT_OVERLAY_IDS = [
  'bulletins',
  'data-avalanche',
  'winter-routes',
  'nivoses',
  'romma',
  'flowcapt',
  'ffvl',
] as const;
export type PointOverlayId = (typeof POINT_OVERLAY_IDS)[number];
// the tracks of the partner outings in the "Tracks" (outings) overlay: a token of the same key (?overlays=outing,partners),
// which only counts with the outings overlay (no key of its own: the unknown ones end up in the filters of a list)
export const PARTNER_TRACKS_TOKEN = 'partners';

export type MapUrlState = {
  base: string;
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
};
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

  const base = baseTitles[first(query.layer)];
  if (base && baseLayers.some((layer) => layer.title === base)) state.base = base;

  if (query.slopes !== undefined) {
    const known = new Set(mapSlopeLayers.map((layer) => layer.title));
    state.slopes = list(query.slopes)
      .map((id) => slopeTitles[id])
      .filter((title) => title && known.has(title));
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

  if (state.base !== defaultBase && BASE_IDS[state.base]) result.layer = BASE_IDS[state.base];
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
  const { slopes, protection } = parseMapUrl(storedQuery(key));
  return { ...(slopes && { slopes }), ...(protection !== undefined && { protection }) };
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
    preferences().set(`${key}settings`, query);
  } catch {
    // no storage (private window, full or blocked): the settings last as long as the page
  }
}
