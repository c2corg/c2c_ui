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
          <hub-select
            :id="`${id}-hub`"
            v-model:origin="origin"
            :hubs="hubs"
            :hubs-loading="hubsLoading"
            :insee="insee"
            :hub-label="hubLabel"
            @select-saved="selectSavedHub"
          />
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
        <span class="hub-search-date">
          <input :id="`${id}-date`" v-model="date" type="date" class="input" :min="today" :max="maxDate" required />
          <!-- the return another day, or from elsewhere: the routes reached by the outbound -->
          <label class="checkbox hub-search-one-way" :title="$gettext('The return another day, or from elsewhere')">
            <input v-model="oneWay" type="checkbox" />
            {{ $gettext('One way') }}
          </label>
        </span>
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

import HubSelect from '@/components/itinevert/HubSelect.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch, useItinevertSearch } from '@/js/composables/itinevert-search';
import {
  ITINEVERT_POSITION_QUERY_KEY,
  ITINEVERT_QUERY_KEY,
  parsePositionValue,
  parseQueryValue,
  toPositionValue,
  toSearchQuery,
} from '@/js/itinevert-search';

const { $gettext } = useGlobalProperties();
const route = useRoute();
const router = useRouter();
const id = `hub-search-${useId()}`;
const { search: itinevert, panelOpen } = useItinevertSearch();

const activeSearch = computed(() => parseQueryValue(route.query[ITINEVERT_QUERY_KEY]));
// the address of the search in the url, when it has one (an old link has only the hub)
const urlPosition = computed(() => parsePositionValue(route.query[ITINEVERT_POSITION_QUERY_KEY]));

const {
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
} = useHubSearch(activeSearch.value?.date);

// a one-way trip: the routes reached by the outbound, from the same search (no other request of the timetables)
const oneWay = ref(!!activeSearch.value?.oneWay);
watch(
  () => activeSearch.value?.oneWay,
  (value) => {
    if (activeSearch.value) {
      oneWay.value = !!value;
    }
  }
);

// arriving with a search in the url (a link, a reload): the form is shown, to change or remove it
if (activeSearch.value) {
  panelOpen.value = true;
}

const searching = ref(false);
// the last submission or removal of the search: a search still computed when another starts, or when the search is
// removed, no longer changes the url
let submission = 0;

// The town field shows the town of the search of the url, which a link or a reload gives with the hub only: it is
// built again (the key) when the search is known
const townProposition = computed(() => {
  if (savedTown.value) {
    return savedTown.value;
  }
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
// (the address alone can change: back to the search of another address, with the same hub and date)
watch(
  [itinevert, urlPosition],
  ([answer]) => {
    const positionInForm =
      !urlPosition.value || (town.value !== null && toPositionValue(town.value) === toPositionValue(urlPosition.value));
    const inForm =
      answer?.origin === origin.value && answer?.date === date.value && town.value !== null && positionInForm;
    if (!answer || answer.origin !== activeSearch.value?.origin || inForm) {
      return;
    }
    town.value = urlPosition.value ?? { lon: answer.origin_lon, lat: answer.origin_lat };
    insee.value = answer.origin_insee;
    origin.value = answer.origin;
    date.value = answer.date;
    savedTown.value = null;
    townKey.value += 1;
    void loadHubs();
  },
  { immediate: true }
);

// whether each hub has its search of the new date in cache
watch(date, () => void loadHubs());

async function search() {
  if (!origin.value || !date.value) {
    return;
  }
  const current = ++submission;
  searching.value = true;
  errorMessage.value = null;
  const searchQuery = toSearchQuery(
    { origin: origin.value, date: date.value, ...(oneWay.value ? { oneWay: true } : {}) },
    town.value
  );
  try {
    // computed before the listing reads it
    await ensureItinevertSearch(searchQuery);
    if (current !== submission) {
      return;
    }
    rememberSelectedHub();
    const query: LocationQuery = { ...route.query, ...searchQuery };
    if (!(ITINEVERT_POSITION_QUERY_KEY in searchQuery)) {
      delete query[ITINEVERT_POSITION_QUERY_KEY];
    }
    delete query.offset;
    await router.push({ query });
  } catch (error) {
    if (current === submission) {
      errorMessage.value = errorMessageOf(error);
    }
  } finally {
    if (current === submission) {
      searching.value = false;
    }
  }
}

function clearSearch() {
  submission += 1;
  searching.value = false;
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

/* the date and the one-way trip on one line */
.hub-search-date {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;

  .input {
    width: auto;
  }
}

.hub-search-field .hub-search-one-way {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-weight: normal;
  white-space: nowrap;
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
