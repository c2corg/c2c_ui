<template>
  <div v-if="panelOpen" class="hub-search">
    <form class="hub-search-form" @submit.prevent="search">
      <div class="hub-search-field">
        <!-- the input of input-address takes no id: a caption, not a label -->
        <span class="hub-search-caption">{{ $gettext('From the town') }}</span>
        <input-address
          :key="townKey"
          :placeholder="$gettext('Enter a town')"
          :show-address-propositions="true"
          :default-address="townProposition"
          @update:props="selectTown"
        />
      </div>

      <!-- shown from the start, to tell the way the search goes: the town, then its hub -->
      <div class="hub-search-field">
        <label :for="`${id}-hub`">{{ $gettext('Leaving from') }}</label>
        <span class="hub-search-hub">
          <span class="select">
            <select :id="`${id}-hub`" v-model="origin" :disabled="!hubs.length">
              <option v-if="!hubs.length" :value="null" disabled>
                {{ hubsLoading ? $gettext('Looking for the transport hubs') : $gettext('Choose a town first') }}
              </option>
              <option v-for="hub of hubs" :key="hub.id" :value="hub.id">{{ hubLabel(hub) }}</option>
            </select>
          </span>
          <fa-icon v-if="hubsLoading" icon="circle-notch" spin aria-hidden="true" />
          <span
            v-if="selectedHub && !selectedHub.cached"
            class="hub-search-new"
            tabindex="0"
            role="img"
            :title="notComputedTitle"
            :aria-label="notComputedTitle"
          >
            <fa-icon icon="clock" aria-hidden="true" />
          </span>
        </span>
      </div>

      <div class="hub-search-field">
        <label :for="`${id}-date`">{{ $gettext('On') }}</label>
        <input :id="`${id}-date`" v-model="date" type="date" class="input" :min="today" :max="maxDate" required />
      </div>

      <div class="hub-search-actions">
        <button type="submit" class="button is-primary" :disabled="!origin || !date || searching">
          <fa-icon v-if="searching" icon="circle-notch" spin aria-hidden="true" />
          <span>{{ $gettext('Search') }}</span>
        </button>
        <button v-if="activeSearch" type="button" class="button" @click="clearSearch">
          {{ $gettext('Remove') }}
        </button>
      </div>
      <p v-if="errorMessage" class="hub-search-error">{{ errorMessage }}</p>
      <p v-if="activeSearch" class="hub-search-help">
        {{
          $gettext(
            'The times are approximate: they come from a computation kept in cache for a kind of day (day of the week, school holidays or season). Use the "Check accessibility" button of a route to check them on this date, from the address you entered.'
          )
        }}
      </p>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { type LocationQuery, useRoute, useRouter } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { ensureItinevertSearch, useItinevertSearch } from '@/js/composables/itinevert-search';
import {
  errorId,
  formatKilometers,
  getHubs,
  type Hub,
  ITINEVERT_POSITION_QUERY_KEY,
  ITINEVERT_QUERY_KEY,
  maxSearchDate,
  parsePositionValue,
  parseQueryValue,
  todayInFrance,
  toPositionValue,
  toQueryValue,
} from '@/js/itinevert-search';

const { $gettext } = useGlobalProperties();
const route = useRoute();
const router = useRouter();
const id = `hub-search-${useId()}`;
const { search: itinevert, panelOpen } = useItinevertSearch();

const today = todayInFrance();
const maxDate = maxSearchDate(today);

/** The next Saturday, today if it is one: the default date */
function nextSaturday(): string {
  const day = new Date(`${today}T12:00:00`);
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

const activeSearch = computed(() => parseQueryValue(route.query[ITINEVERT_QUERY_KEY]));
// the address of the search in the url, when it has one (an old link has only the hub)
const urlPosition = computed(() => parsePositionValue(route.query[ITINEVERT_POSITION_QUERY_KEY]));

// arriving with a search in the url (a link, a reload): the form is shown, to change or remove it
if (activeSearch.value) {
  panelOpen.value = true;
}

const town = ref<{ lon: number; lat: number } | null>(null);
const insee = ref<string | null>(null);
const date = ref(activeSearch.value?.date ?? nextSaturday());
const hubs = ref<Hub[]>([]);
const origin = ref<string | null>(null);
const hubsLoading = ref(false);
const searching = ref(false);
const errorMessage = ref<string | null>(null);

const selectedHub = computed(() => hubs.value.find((hub) => hub.id === origin.value));
/** The text of a hub in the list: its name, number of lines and distance from the address */
function hubLabel(hub: Hub): string {
  const distance = hub.distance === undefined ? '' : `, ${formatKilometers(hub.distance)}`;
  return `${hub.name} (${hub.lines} ${$gettext('lines')}${distance})`;
}

const notComputedTitle = computed(() => $gettext('Result not cached yet: computing it can take up to 30 seconds'));

// The town field shows the town of the search of the url, which a link or a reload gives with the hub only: it is
// built again (the key) when the search is known
const townKey = ref(0);
const townProposition = computed(() => {
  const answer = itinevert.value;
  if (!activeSearch.value || answer?.origin !== activeSearch.value.origin) {
    return null;
  }
  return {
    properties: { name: answer.origin_name ?? '' },
    geometry: {
      coordinates: urlPosition.value
        ? [urlPosition.value.lon, urlPosition.value.lat]
        : [answer.origin_lon, answer.origin_lat],
    },
  };
});

// the form follows the search of the url: its town, hub and date, to change any of them
watch(
  itinevert,
  (answer) => {
    const inForm = answer?.origin === origin.value && answer?.date === date.value && town.value !== null;
    if (!answer || answer.origin !== activeSearch.value?.origin || inForm) {
      return;
    }
    town.value = urlPosition.value ?? { lon: answer.origin_lon, lat: answer.origin_lat };
    insee.value = answer.origin_insee;
    origin.value = answer.origin;
    date.value = answer.date;
    townKey.value += 1;
    void loadHubs();
  },
  { immediate: true }
);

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

async function loadHubs() {
  if (!town.value) {
    return;
  }
  hubsLoading.value = true;
  errorMessage.value = null;
  try {
    const { data } = await getHubs(town.value.lon, town.value.lat, date.value, insee.value ?? undefined);
    insee.value = data.insee;
    hubs.value = data.hubs;
    // the hub chosen stays chosen; else the first: the API puts first the best for the address (a gate already
    // computed when it is nearly as good)
    if (!data.hubs.some((hub) => hub.id === origin.value)) {
      origin.value = data.hubs[0]?.id ?? null;
    }
    if (!data.hubs.length) {
      errorMessage.value = $gettext('No public transport stop found in this town.');
    }
  } catch (error) {
    hubs.value = [];
    errorMessage.value = errorMessageOf(error);
  } finally {
    hubsLoading.value = false;
  }
}

function selectTown(proposition: { geometry?: { coordinates?: number[] } } | '') {
  const coordinates = proposition ? proposition.geometry?.coordinates : undefined;
  town.value = coordinates ? { lon: coordinates[0], lat: coordinates[1] } : null;
  insee.value = null;
  hubs.value = [];
  origin.value = null;
  void loadHubs();
}

// whether each hub has its search of the new date in cache
watch(date, () => void loadHubs());

async function search() {
  if (!origin.value || !date.value) {
    return;
  }
  searching.value = true;
  errorMessage.value = null;
  const value = toQueryValue({ origin: origin.value, date: date.value });
  // the address, rounded (about 100 m): the exact one is not put in an url that can be shared
  const position = town.value ? toPositionValue(town.value) : undefined;
  try {
    // computed before the listing reads it
    await ensureItinevertSearch({ [ITINEVERT_QUERY_KEY]: value, [ITINEVERT_POSITION_QUERY_KEY]: position });
    const query: LocationQuery = { ...route.query, [ITINEVERT_QUERY_KEY]: value };
    if (position) {
      query[ITINEVERT_POSITION_QUERY_KEY] = position;
    } else {
      delete query[ITINEVERT_POSITION_QUERY_KEY];
    }
    delete query.offset;
    await router.push({ query });
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    searching.value = false;
  }
}

function clearSearch() {
  const query = { ...route.query };
  delete query[ITINEVERT_QUERY_KEY];
  delete query[ITINEVERT_POSITION_QUERY_KEY];
  delete query.offset;
  panelOpen.value = false;
  void router.push({ query });
}
</script>

<style scoped>
.hub-search {
  margin: 0.5rem 0;
}

.hub-search-active {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.hub-search-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
}

.hub-search-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 12rem;

  label,
  legend,
  .hub-search-caption {
    font-weight: bold;
  }
}

.hub-search-hub {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
}

.hub-search-new {
  color: var(--c2c-grey-dark);
  cursor: help;
}

.hub-search-actions {
  display: flex;
  gap: 0.5rem;
}

.hub-search-help,
.hub-search-error {
  width: 100%;
}

.hub-search-help {
  color: var(--c2c-grey-dark);
  font-style: italic;
}

.hub-search-error {
  color: var(--c2c-danger);
}
</style>
