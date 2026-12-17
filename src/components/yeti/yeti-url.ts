// What Yeti shows over the map, in the query of its page (?yeti=coverage,bulletins,winter-routes), for a link to share: the
// layers of the common map (?layer, ?slopes, ?overlays) and the view (?bbox) are written by the map itself. The risk is not
// in it: it is computed for an area and a date, and a link cannot carry it. The ids are part of the links people share
import type { LocationQuery } from 'vue-router';

import { YETI_URL_KEY } from '@/components/map/map-url-keys';

export { YETI_URL_KEY };

// the id of each layer, and the setting of the store that shows it
export const YETI_URL_LAYERS = [
  { id: 'coverage', flag: 'showAreas', setter: 'setShowAreas' },
  { id: 'bulletins', flag: 'showAvalancheBulletins', setter: 'setShowAvalancheBulletins' },
  { id: 'winter-routes', flag: 'showWinterRoute', setter: 'setShowWinterRoute' },
] as const;

export type YetiUrlLayerId = (typeof YETI_URL_LAYERS)[number]['id'];

// the layers a link asks for, undefined when it says nothing (what this device shows stays); an unknown id is ignored
export function parseYetiUrl(query: LocationQuery): YetiUrlLayerId[] | undefined {
  const value = Array.isArray(query[YETI_URL_KEY]) ? query[YETI_URL_KEY][0] : query[YETI_URL_KEY];
  if (typeof value !== 'string') return undefined;
  const asked = value.split(',').map((id) => id.trim());
  return YETI_URL_LAYERS.map(({ id }) => id).filter((id) => asked.includes(id));
}

// the query with the layers shown, and the other parameters untouched; no key when none is shown
export function withYetiUrl(query: LocationQuery, shown: readonly YetiUrlLayerId[]): LocationQuery {
  const result = { ...query };
  delete result[YETI_URL_KEY];
  return shown.length ? { ...result, [YETI_URL_KEY]: shown.join(',') } : result;
}
