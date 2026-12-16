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

      <div v-if="hubs.length" class="hub-search-field">
        <label :for="`${id}-hub`">{{ $gettext('Leaving from') }}</label>
        <span class="hub-search-hub">
          <span v-if="hubs.length === 1" :id="`${id}-hub`" class="hub-search-single">{{ hubLabel(hubs[0]) }}</span>
          <span v-else class="select">
            <select :id="`${id}-hub`" v-model="origin">
              <option v-for="hub of hubs" :key="hub.id" :value="hub.id">{{ hubLabel(hub) }}</option>
            </select>
          </span>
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
      <p v-else-if="hubsLoading" class="hub-search-field hub-search-loading">
        <fa-icon icon="circle-notch" spin aria-hidden="true" /> {{ $gettext('Looking for the transport hubs') }}
      </p>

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
import { useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch, useItinevertSearch } from '@/js/composables/itinevert-search';
import {
  ITINEVERT_POSITION_QUERY_KEY,
  ITINEVERT_QUERY_KEY,
  parsePositionValue,
  parseQueryValue,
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
} = useHubSearch(activeSearch.value?.date);

// arriving with a search in the url (a link, a reload): the form is shown, to change or remove it
if (activeSearch.value) {
  panelOpen.value = true;
}

const searching = ref(false);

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

// whether each hub has its search of the new date in cache
watch(date, () => void loadHubs());

async function search() {
  if (!origin.value || !date.value) {
    return;
  }
  searching.value = true;
  errorMessage.value = null;
  const searchQuery = toSearchQuery({ origin: origin.value, date: date.value }, town.value);
  try {
    // computed before the listing reads it
    await ensureItinevertSearch(searchQuery);
    const query: LocationQuery = { ...route.query, ...searchQuery };
    if (!(ITINEVERT_POSITION_QUERY_KEY in searchQuery)) {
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

.hub-search-single {
  font-weight: normal;
}

.hub-search-new {
  color: var(--c2c-grey-dark);
  cursor: help;
}

.hub-search-loading {
  align-self: center;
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
