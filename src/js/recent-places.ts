import { ref } from 'vue';

import { getPreferences } from '@/js/vue-plugins/local-storage';

/**
 * An address the user chose in an address field (the search by public transport, the trip planner of a route), kept in
 * this browser only: never sent to the API. For the search by public transport, the town (insee: its exit gates are
 * then read from the cache of the API, without any Navitia call) and the transport hub chosen from it.
 */
export type Place = {
  label: string;
  lon: number;
  lat: number;
  insee?: string;
  hub?: string;
  hubName?: string;
};

export const MAX_RECENT_PLACES = 5;
// a high limit: the favourites are chosen one by one, the oldest only goes beyond it
export const MAX_FAVOURITE_PLACES = 20;

const RECENT = 'recent';
const FAVOURITES = 'favourites';

// about 10 m: enough to find a place again, two choices of the same address are the same place
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** What tells two places apart: their position */
export function placeKey(place: { lon: number; lat: number }): string {
  return `${round(place.lon)},${round(place.lat)}`;
}

const storage = () => getPreferences('places');

function isPlace(value: unknown): value is Place {
  const place = value as Place;
  return !!place && typeof place.label === 'string' && Number.isFinite(place.lon) && Number.isFinite(place.lat);
}

function read(name: string): Place[] {
  const stored = storage().get<unknown>(name);
  // anything else (another version, another script) is no list of places
  return Array.isArray(stored) ? stored.filter(isPlace) : [];
}

const recent = ref<Place[]>([]);
const favourites = ref<Place[]>([]);

/** Read the places again: another tab may have changed them */
function reload() {
  storage().reload();
  recent.value = read(RECENT);
  favourites.value = read(FAVOURITES);
}

function write(name: string, places: Place[]) {
  try {
    storage().set(name, places);
  } catch {
    // the history is optional (storage full or blocked): the search it comes from must not fail for it
  }
  reload();
}

/** The favourite places, then the recent ones which are not favourites, the last chosen first */
export function useRecentPlaces() {
  reload();
  return { recent, favourites, reload };
}

export function isFavourite(place: { lon: number; lat: number }): boolean {
  const key = placeKey(place);
  return favourites.value.some((favourite) => placeKey(favourite) === key);
}

/** Keep a place the user chose, first of the recent ones; a favourite is updated */
export function rememberPlace(place: Place) {
  reload();
  const key = placeKey(place);
  const stored = { ...place, lon: round(place.lon), lat: round(place.lat) };
  const previous = recent.value.find((other) => placeKey(other) === key);
  // what the search learnt about it (its town, its hub) is kept
  const kept = { ...previous, ...stored };
  write(RECENT, [kept, ...recent.value.filter((other) => placeKey(other) !== key)].slice(0, MAX_RECENT_PLACES));
  if (isFavourite(place)) {
    updatePlace(place, details(place));
  }
}

/** What is known of a place but its position, without the unknown values (which would erase the known ones) */
function details(place: Place): Partial<Omit<Place, 'lon' | 'lat'>> {
  return Object.fromEntries(
    Object.entries(place).filter(([name, value]) => name !== 'lon' && name !== 'lat' && value !== undefined)
  );
}

/** Change what is known of a place already kept (its town, its hub): nothing for a place not kept */
export function updatePlace(place: { lon: number; lat: number }, changes: Partial<Omit<Place, 'lon' | 'lat'>>) {
  reload();
  const key = placeKey(place);
  for (const [name, places] of [
    [RECENT, recent.value],
    [FAVOURITES, favourites.value],
  ] as const) {
    if (places.some((other) => placeKey(other) === key)) {
      write(
        name,
        places.map((other) => (placeKey(other) === key ? { ...other, ...changes } : other))
      );
    }
  }
}

/** Add a place to the favourites, or remove it; returns whether it is a favourite now */
export function toggleFavourite(place: Place): boolean {
  reload();
  const key = placeKey(place);
  if (isFavourite(place)) {
    write(
      FAVOURITES,
      favourites.value.filter((favourite) => placeKey(favourite) !== key)
    );
    return false;
  }
  const known = recent.value.find((other) => placeKey(other) === key);
  const favourite = { ...known, ...place, lon: round(place.lon), lat: round(place.lat) };
  write(FAVOURITES, [...favourites.value, favourite].slice(-MAX_FAVOURITE_PLACES));
  return true;
}

/** Forget a recent place */
export function forgetPlace(place: { lon: number; lat: number }) {
  reload();
  const key = placeKey(place);
  write(
    RECENT,
    recent.value.filter((other) => placeKey(other) !== key)
  );
}
