<template>
  <div class="hub-search">
    <p v-if="activeSearch && !editing" class="hub-search-active">
      <fa-icon icon="bus" aria-hidden="true" />
      <span>
        {{ $gettext('Reachable by public transport') }}
        <template v-if="activeHubName">· {{ $gettext('Leaving from') }} {{ activeHubName }}</template>
        ·
        {{ formatDate(activeSearch.date) }}
      </span>
      <button type="button" class="button is-small" @click="editing = true">{{ $gettext('Change') }}</button>
      <button type="button" class="button is-small" @click="clearSearch">{{ $gettext('Remove') }}</button>
    </p>

    <form v-else class="hub-search-form" @submit.prevent="search">
      <div class="hub-search-field">
        <!-- the input of input-address takes no id: a caption, not a label -->
        <span class="hub-search-caption">{{ $gettext('From the town') }}</span>
        <input-address
          :placeholder="$gettext('Enter a town')"
          :show-address-propositions="true"
          @update:props="selectTown"
        />
      </div>

      <div class="hub-search-field">
        <label :for="`${id}-date`">{{ $gettext('On') }}</label>
        <input :id="`${id}-date`" v-model="date" type="date" class="input" :min="today" required />
      </div>

      <fieldset v-if="hubs.length" class="hub-search-field hub-search-hubs">
        <legend>{{ $gettext('Leaving from') }}</legend>
        <label v-for="hub of hubs" :key="hub.id" class="hub-search-hub">
          <input v-model="origin" type="radio" name="hub" :value="hub.id" />
          <span>
            {{ hub.name }}
            <span class="hub-search-lines">{{ hubDescription(hub) }}</span>
            <span v-if="hub.cached" class="hub-search-cached">{{ $gettext('immediate result') }}</span>
          </span>
        </label>
      </fieldset>
      <p v-else-if="hubsLoading" class="hub-search-field">
        <fa-icon icon="circle-notch" spin aria-hidden="true" /> {{ $gettext('Looking for the transport hubs') }}
      </p>

      <div class="hub-search-actions">
        <button type="submit" class="button is-primary" :disabled="!origin || !date || searching">
          <fa-icon v-if="searching" icon="circle-notch" spin aria-hidden="true" />
          <span>{{ $gettext('Search the reachable routes') }}</span>
        </button>
        <button v-if="activeSearch" type="button" class="button" @click="editing = false">
          {{ $gettext('Cancel') }}
        </button>
      </div>
      <p v-if="searching && !selectedHub?.cached" class="hub-search-help">
        {{ $gettext('The timetables of the day are computed: up to half a minute for the first search of a day.') }}
      </p>
      <p v-if="errorMessage" class="hub-search-error">{{ errorMessage }}</p>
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
  getHubs,
  type Hub,
  ITINEVERT_QUERY_KEY,
  parseQueryValue,
  todayInFrance,
  toQueryValue,
} from '@/js/itinevert-search';

const { $gettext, $language } = useGlobalProperties();
const route = useRoute();
const router = useRouter();
const id = `hub-search-${useId()}`;
const { search: itinevert } = useItinevertSearch();

const today = todayInFrance();

/** The next Saturday, today if it is one: the default date */
function nextSaturday(): string {
  const day = new Date(`${today}T12:00:00`);
  day.setDate(day.getDate() + ((6 - day.getDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

const activeSearch = computed(() => parseQueryValue(route.query[ITINEVERT_QUERY_KEY]));

const editing = ref(false);
const town = ref<{ lon: number; lat: number } | null>(null);
const insee = ref<string | null>(null);
const date = ref(activeSearch.value?.date ?? nextSaturday());
const hubs = ref<Hub[]>([]);
const origin = ref<string | null>(null);
const hubsLoading = ref(false);
const searching = ref(false);
const errorMessage = ref<string | null>(null);

const selectedHub = computed(() => hubs.value.find((hub) => hub.id === origin.value));
const activeHubName = computed(() => {
  const active = activeSearch.value;
  if (!active) {
    return null;
  }
  // from the computed search, which a link or a reload gives without the hubs of the town
  if (itinevert.value?.origin === active.origin && itinevert.value.origin_name) {
    return itinevert.value.origin_name;
  }
  return hubs.value.find((hub) => hub.id === active.origin)?.name ?? null;
});

function formatDate(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString($language.current ?? undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function hubDescription(hub: Hub): string {
  const modes = Object.entries(hub.modes)
    .sort(([, a], [, b]) => b - a)
    .map(([mode]) => mode)
    .join(', ');
  return `${hub.lines} ${$gettext('lines')}: ${modes}`;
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
    // the hub chosen stays chosen; else the first already computed, else the first
    if (!data.hubs.some((hub) => hub.id === origin.value)) {
      origin.value = (data.hubs.find((hub) => hub.cached) ?? data.hubs[0])?.id ?? null;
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
  try {
    // computed before the listing reads it
    await ensureItinevertSearch({ [ITINEVERT_QUERY_KEY]: value });
    editing.value = false;
    const query: LocationQuery = { ...route.query, [ITINEVERT_QUERY_KEY]: value };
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
  delete query.offset;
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

.hub-search-hubs {
  border: none;
  padding: 0;
  margin: 0;
  width: 100%;
}

.hub-search-hub {
  display: flex;
  align-items: baseline;
  gap: 0.375rem;
  font-weight: normal !important;
}

.hub-search-lines {
  color: var(--c2c-grey-dark);
  font-size: var(--c2c-size-7);
}

.hub-search-cached {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--c2c-radius);
  background: var(--c2c-white-ter);
  font-size: var(--c2c-size-7);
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
