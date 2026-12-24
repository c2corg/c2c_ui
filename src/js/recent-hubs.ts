import { ref } from 'vue';

import { getPreferences } from '@/js/vue-plugins/local-storage';

/**
 * A transport hub the user searched from, kept in this browser only: never sent to the API. Its town (insee) gives its
 * search again without choosing the town: the hubs of the town are then read from the cache of the API, without any
 * Navitia call while it is kept.
 */
export type SavedHub = {
  id: string;
  name: string;
  lon: number;
  lat: number;
  insee: string;
};

export const MAX_RECENT_HUBS = 5;
// a high limit: the favourites are chosen one by one, the oldest only goes beyond it
export const MAX_FAVOURITE_HUBS = 20;

const RECENT = 'recent';
const FAVOURITES = 'favourites';

const storage = () => getPreferences('hubs');

function isSavedHub(value: unknown): value is SavedHub {
  const hub = value as SavedHub;
  return (
    !!hub &&
    typeof hub.id === 'string' &&
    typeof hub.name === 'string' &&
    typeof hub.insee === 'string' &&
    Number.isFinite(hub.lon) &&
    Number.isFinite(hub.lat)
  );
}

function read(name: string): SavedHub[] {
  const stored = storage().get<unknown>(name);
  // anything else (another version, another script) is no list of hubs
  return Array.isArray(stored) ? stored.filter(isSavedHub) : [];
}

const recent = ref<SavedHub[]>([]);
const favourites = ref<SavedHub[]>([]);

/** Read the hubs again: another tab may have changed them */
function reload() {
  storage().reload();
  recent.value = read(RECENT);
  favourites.value = read(FAVOURITES);
}

function write(name: string, hubs: SavedHub[]) {
  try {
    storage().set(name, hubs);
  } catch {
    // the history is optional (storage full or blocked): the search it comes from must not fail for it
  }
  reload();
}

const saved = (hub: SavedHub): SavedHub => ({
  id: hub.id,
  name: hub.name,
  lon: hub.lon,
  lat: hub.lat,
  insee: hub.insee,
});

/** The favourite hubs and the recent ones, the last searched first */
export function useRecentHubs() {
  reload();
  return { recent, favourites, reload };
}

export function isFavouriteHub(id: string): boolean {
  return favourites.value.some((favourite) => favourite.id === id);
}

/** Keep a hub the user searched from, first of the recent ones */
export function rememberHub(hub: SavedHub) {
  reload();
  write(RECENT, [saved(hub), ...recent.value.filter((other) => other.id !== hub.id)].slice(0, MAX_RECENT_HUBS));
}

/** Add a hub to the favourites, or remove it; returns whether it is a favourite now */
export function toggleFavouriteHub(hub: SavedHub): boolean {
  reload();
  if (isFavouriteHub(hub.id)) {
    write(
      FAVOURITES,
      favourites.value.filter((favourite) => favourite.id !== hub.id)
    );
    return false;
  }
  write(FAVOURITES, [...favourites.value, saved(hub)].slice(-MAX_FAVOURITE_HUBS));
  return true;
}
