<template>
  <div class="itinevert-ideas">
    <div class="itinevert-ideas-filters">
      <div class="itinevert-ideas-activities" role="group" :aria-label="$gettext('Activity')">
        <button
          v-for="item of activities"
          :key="item"
          type="button"
          class="button itinevert-ideas-activity"
          :class="{ 'is-primary': activity === item }"
          :aria-pressed="activity === item"
          :title="$gettext(item, 'activities')"
          @click="activity = item"
        >
          <icon-activity :activity="item" aria-hidden="true" />
          <span>{{ $gettext(item, 'activities') }}</span>
        </button>
      </div>
      <div v-if="hasLevels(activity)" class="itinevert-ideas-levels" role="group" :aria-label="$gettext('My level')">
        <button
          v-for="item of levels"
          :key="item"
          type="button"
          class="button is-small"
          :class="{
            'is-primary': level === item && item !== dangerousLevel,
            'is-danger': level === item && item === dangerousLevel,
          }"
          :aria-pressed="level === item"
          @click="level = item"
        >
          {{ levelTitle(item) }}
        </button>
      </div>
    </div>

    <p v-if="!page" class="itinevert-ideas-muted">
      {{ $gettext('The ideas of outings show on the page of a town.') }}
    </p>
    <p v-else-if="noHub" class="itinevert-ideas-muted">
      {{
        $gettext(
          'Associate to this page the access points of the station and of the useful stops of the town: they become its transport hubs, and the ideas of outings start from them.'
        )
      }}
    </p>
    <p v-else-if="errorMessage" class="itinevert-ideas-error">{{ errorMessage }}</p>
    <p v-else-if="loading" class="itinevert-ideas-muted">
      <fa-icon icon="circle-notch" spin aria-hidden="true" />
      {{ $gettext('Looking for the routes reachable by public transport (up to 30 seconds the first time)') }}
    </p>
    <p v-else-if="!ideas.length" class="itinevert-ideas-muted">{{ $gettext('No route found for this level.') }}</p>
    <div v-else class="itinevert-ideas-routes">
      <document-card v-for="idea of ideas" :key="idea.document_id" :document="idea" />
    </div>

    <div v-if="searchQuery" class="itinevert-ideas-actions">
      <button type="button" class="button" :disabled="pool.length <= ideas.length" @click="draw">
        <fa-icon icon="shuffle" aria-hidden="true" />
        <span>{{ $gettext('Other random ideas') }}</span>
      </button>
      <router-link :to="{ name: 'routes', query: listingQuery }" class="button is-primary">
        {{ $gettext('See more') }}
      </router-link>
    </div>
    <p v-if="hub" class="itinevert-ideas-note">
      {{
        $gettext(
          'From %{hub}, with the timetables of a Saturday of the current season (they are only known about three months ahead). Check your date on the page of the route.',
          { hub: hub.name }
        )
      }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { nextSaturday, useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch } from '@/js/composables/itinevert-search';
import { buildListingQuery, drawAtRandom } from '@/js/itinevert-landing';
import {
  DANGEROUS_LEVEL,
  ITINEVERT_ACTIVITIES,
  type ItinevertActivity,
  type ItinevertLevelId,
  hasLevels,
  levelToQuery,
} from '@/js/itinevert-levels';
import { getHubsOfPage, type Hub, todayInFrance, toSearchQuery } from '@/js/itinevert-search';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/**
 * The module `ideas` of the texts (markdown-modules.ts), for the pages of the towns: routes reachable by public
 * transport from the main hub of the page (its access waypoints, v6_api #3053), drawn at random so as not to send
 * everybody to the same place. "See more" opens the topoguide with the search of the hub.
 */
const props = defineProps({
  // the page of the town: the article of the text
  page: { type: Number, default: undefined },
  count: { type: Number, default: 6 },
});

// the routes the ideas are drawn from: the first page of the search, the routes whose time on site fits first
const POOL = 30;

const { $gettext } = useGlobalProperties();
const { errorMessageOf } = useHubSearch();

const activities = ITINEVERT_ACTIVITIES;
const activity = ref<ItinevertActivity>('hiking');
const levels: ItinevertLevelId[] = ['family', 'regular', 'confirmed', 'expert'];
const dangerousLevel = DANGEROUS_LEVEL;
const level = ref<ItinevertLevelId>('family');

const hub = ref<Hub | null>(null);
const noHub = ref(false);
const searchQuery = ref<Record<string, string> | null>(null);
const pool = shallowRef<C2cDocument[]>([]);
const ideas = shallowRef<C2cDocument[]>([]);
const loading = ref(false);
const errorMessage = ref<string | null>(null);

// the module is gone: a search it was still waiting for must not replace the shared one of the page that took over
let unmounted = false;
onUnmounted(() => {
  unmounted = true;
});
// the last request of the routes: the answer of an earlier one (another activity or level) is obsolete
let ideasGeneration = 0;

const listingQuery = computed(() =>
  searchQuery.value ? buildListingQuery(searchQuery.value, level.value, activity.value) : {}
);

function levelTitle(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'family':
      return $gettext('Beginner or family');
    case 'regular':
      return $gettext('Regular');
    case 'confirmed':
      return $gettext('Confirmed');
    default:
      return $gettext('Expert: exposed alpine terrain');
  }
}

function draw() {
  ideas.value = drawAtRandom(pool.value, props.count);
}

/** The main hub of the page and its search on the next Saturday: computed by the first visitor, then in cache */
async function loadSearch() {
  ideasGeneration += 1;
  hub.value = null;
  noHub.value = false;
  searchQuery.value = null;
  pool.value = [];
  ideas.value = [];
  errorMessage.value = null;
  const page = props.page;
  if (!page) {
    return;
  }
  loading.value = true;
  try {
    const date = nextSaturday(todayInFrance());
    const { data } = await getHubsOfPage(page, date);
    if (unmounted || props.page !== page) {
      return;
    }
    hub.value = data.hubs[0] ?? null;
    if (!hub.value) {
      noHub.value = true;
      return;
    }
    const query = toSearchQuery({ origin: hub.value.id, date });
    await ensureItinevertSearch(query);
    if (unmounted || props.page !== page) {
      return;
    }
    searchQuery.value = query;
    await loadIdeas();
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    loading.value = false;
  }
}

/** The routes of the search for the activity and the level, to draw the ideas from */
async function loadIdeas() {
  if (!searchQuery.value) {
    return;
  }
  const query = searchQuery.value;
  const generation = ++ideasGeneration;
  try {
    const { data } = await (c2c.route as DocumentService).getAll({
      ...levelToQuery(level.value, activity.value),
      ...query,
      limit: POOL,
    });
    if (generation !== ideasGeneration || searchQuery.value !== query) {
      return;
    }
    pool.value = data.documents as C2cDocument[];
    errorMessage.value = null;
    draw();
  } catch (error) {
    // the failure of an obsolete request is not the one of the routes shown
    if (generation === ideasGeneration) {
      throw error;
    }
  }
}

watch(() => props.page, loadSearch, { immediate: true });

watch([level, activity], async () => {
  try {
    await loadIdeas();
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  }
});
</script>

<style scoped>
.itinevert-ideas-filters {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.itinevert-ideas-activities,
.itinevert-ideas-levels,
.itinevert-ideas-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.itinevert-ideas-activity {
  gap: 0.4rem;
}

.itinevert-ideas-routes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.itinevert-ideas-muted,
.itinevert-ideas-note {
  color: var(--c2c-grey-darker);
}

.itinevert-ideas-note {
  margin-top: 0.75rem;
  font-size: 0.9rem;
}

.itinevert-ideas-error {
  color: var(--c2c-danger);
}
</style>
