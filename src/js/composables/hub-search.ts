import { computed, ref, watch } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  errorId,
  formatKilometers,
  getHubs,
  type Hub,
  maxSearchDate,
  type Position,
  todayInFrance,
} from '@/js/itinevert-search';
import { rememberHub, type SavedHub } from '@/js/recent-hubs';
import { type Place, updatePlace } from '@/js/recent-places';

/** The next Saturday on or after `today` (YYYY-MM-DD): the default date of a search */
export function nextSaturday(today: string): string {
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ((6 - day.getUTCDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

/**
 * The state of the form of a search, shared by the one of the listings and the one of the landing page: the town (the
 * address), the exit gates (hubs) it proposes, the chosen one and the date.
 */
export function useHubSearch(initialDate?: string) {
  const { $gettext } = useGlobalProperties();

  const today = todayInFrance();
  const maxDate = maxSearchDate(today);

  const town = ref<Position | null>(null);
  const insee = ref<string | null>(null);
  const date = ref(initialDate ?? nextSaturday(today));
  const hubs = ref<Hub[]>([]);
  const origin = ref<string | null>(null);
  const hubsLoading = ref(false);
  const errorMessage = ref<string | null>(null);
  // the town field, built again (the key) to show the hub chosen without a town
  const townKey = ref(0);
  const savedTown = ref<{ properties: { name: string }; geometry: { coordinates: number[] } } | null>(null);

  const selectedHub = computed(() => hubs.value.find((hub) => hub.id === origin.value));
  const notComputedTitle = computed(() => $gettext('Result not cached yet: computing it can take up to 30 seconds'));

  /** The text of a hub in the list: its name, number of lines and distance from the address */
  function hubLabel(hub: Hub): string {
    const distance = hub.distance === undefined ? '' : `, ${formatKilometers(hub.distance)}`;
    return `${hub.name} (${hub.lines} ${$gettext('lines')}${distance})`;
  }

  function errorMessageOf(error: unknown): string {
    switch (errorId(error)) {
      case 'date_out_of_range':
        return $gettext('The timetables of this date are not known yet (about three months ahead).');
      case 'navitia_budget_exceeded':
      case 'navitia_disabled':
      case 'navitia_budget_unavailable':
        return $gettext('The public transport search is not available today. Please try again later.');
      case 'unknown_hub':
        return $gettext('Please choose the town again.');
      case 'itinevert_search_busy':
        return $gettext('This search is being computed: please try again in a minute.');
      case 'no_coverage':
        return $gettext('No public transport data for this town.');
      case 'itinevert_unavailable':
        return $gettext('The Itinévert search is not available on this server yet.');
      default:
        return $gettext('The search failed. Please try again later.');
    }
  }

  // the last request of hubs: the answer of an earlier one (another town, date), or of a town since cleared, is obsolete
  let loadGeneration = 0;

  async function loadHubs() {
    const generation = ++loadGeneration;
    const requested = town.value;
    if (!requested) {
      hubsLoading.value = false;
      return;
    }
    hubsLoading.value = true;
    errorMessage.value = null;
    try {
      const { data } = await getHubs(requested.lon, requested.lat, date.value, insee.value ?? undefined);
      if (generation !== loadGeneration) {
        return;
      }
      insee.value = data.insee;
      hubs.value = data.hubs;
      // the town of a place kept in this browser: its hubs are then read from the cache of the API, no Navitia call
      if (data.insee) {
        updatePlace(requested, { insee: data.insee });
      }
      // the hub chosen stays chosen; else the first: the API puts first the best for the address (a gate already
      // computed when it is nearly as good)
      if (!data.hubs.some((hub) => hub.id === origin.value)) {
        origin.value = data.hubs[0]?.id ?? null;
      }
      if (!data.hubs.length) {
        errorMessage.value = $gettext('No public transport stop found in this town.');
      }
    } catch (error) {
      if (generation === loadGeneration) {
        hubs.value = [];
        errorMessage.value = errorMessageOf(error);
      }
    } finally {
      if (generation === loadGeneration) {
        hubsLoading.value = false;
      }
    }
  }

  function selectTown(proposition: { geometry?: { coordinates?: number[] }; place?: Place } | '') {
    const coordinates = proposition ? proposition.geometry?.coordinates : undefined;
    // a place chosen before: its town and the hub chosen from it then
    const place = proposition ? proposition.place : undefined;
    town.value = coordinates ? { lon: coordinates[0], lat: coordinates[1] } : null;
    savedTown.value = null;
    insee.value = place?.insee ?? null;
    hubs.value = [];
    origin.value = place?.hub ?? null;
    void loadHubs();
  }

  /** A hub searched from before, chosen without its town: the hubs of its town, from the cache of the API */
  function selectSavedHub(hub: SavedHub) {
    town.value = { lon: hub.lon, lat: hub.lat };
    insee.value = hub.insee;
    hubs.value = [];
    origin.value = hub.id;
    savedTown.value = { properties: { name: hub.name }, geometry: { coordinates: [hub.lon, hub.lat] } };
    townKey.value += 1;
    void loadHubs();
  }

  /** Keep the hub of a search, proposed next time without the town */
  function rememberSelectedHub() {
    const hub = selectedHub.value;
    if (hub && insee.value) {
      rememberHub({ id: hub.id, name: hub.name, lon: hub.lon, lat: hub.lat, insee: insee.value });
    }
  }

  // the hub chosen from a place kept in this browser, proposed first next time
  watch(selectedHub, (hub) => {
    if (hub && town.value) {
      updatePlace(town.value, { hub: hub.id, hubName: hub.name });
    }
  });

  return {
    today,
    maxDate,
    town,
    insee,
    date,
    hubs,
    origin,
    hubsLoading,
    errorMessage,
    selectedHub,
    notComputedTitle,
    hubLabel,
    errorMessageOf,
    loadHubs,
    selectTown,
    townKey,
    savedTown,
    selectSavedHub,
    rememberSelectedHub,
  };
}
