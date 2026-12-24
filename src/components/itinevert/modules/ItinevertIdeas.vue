<template>
  <div class="itinevert-ideas">
    <div class="itinevert-ideas-filters">
      <!-- the hubs of the page: all by default, or one -->
      <div v-if="hubs.length > 1" class="itinevert-ideas-hubs" role="group" :aria-label="$gettext('Transport hub')">
        <button
          type="button"
          class="button is-small itinevert-ideas-hub"
          :class="{ 'is-primary': !selectedHub }"
          :aria-pressed="!selectedHub"
          @click="selectedHub = null"
        >
          {{ $gettext('All the hubs') }}
        </button>
        <button
          v-for="item of hubs"
          :key="item.id"
          type="button"
          class="button is-small itinevert-ideas-hub"
          :class="{ 'is-primary': selectedHub === item.id }"
          :aria-pressed="selectedHub === item.id"
          @click="selectedHub = item.id"
        >
          {{ item.name }}
        </button>
      </div>
      <!-- no activity chosen by default: ideas of every kind; a second click leaves the activity -->
      <div class="itinevert-ideas-activities" role="group" :aria-label="$gettext('Activity')">
        <button
          v-for="item of activities"
          :key="item"
          type="button"
          class="button itinevert-ideas-activity"
          :class="{ 'is-primary': activity === item }"
          :aria-pressed="activity === item"
          :title="$gettext(item, 'activities')"
          @click="activity = activity === item ? null : item"
        >
          <icon-activity :activity="item" aria-hidden="true" />
          <span>{{ $gettext(item, 'activities') }}</span>
        </button>
      </div>
      <div
        v-if="activity && hasLevels(activity)"
        class="itinevert-ideas-levels"
        role="group"
        :aria-label="$gettext('My level')"
      >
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
          'To get ideas of outings without a car, associate to this page the access waypoint of a station of the town, served by public transport: the ideas start from it, and from the other stops served nearby.'
        )
      }}
    </p>
    <p v-else-if="errorMessage" class="itinevert-ideas-error">{{ errorMessage }}</p>
    <p v-else-if="loading" class="itinevert-ideas-muted">
      <fa-icon icon="circle-notch" spin aria-hidden="true" />
      {{ $gettext('Looking for the routes reachable by public transport (up to 30 seconds the first time)') }}
    </p>
    <p v-else-if="!ideas.length" class="itinevert-ideas-muted">{{ $gettext('No route found for these filters.') }}</p>
    <div v-else class="itinevert-ideas-routes">
      <document-card v-for="idea of ideas" :key="idea.document_id" :document="idea" />
    </div>

    <div v-if="ready" class="itinevert-ideas-actions">
      <button type="button" class="button" :disabled="pool.length <= ideas.length" @click="draw">
        <fa-icon icon="shuffle" aria-hidden="true" />
        <span>{{ $gettext('Other random ideas') }}</span>
      </button>
      <router-link :to="{ name: 'routes', query: listingQuery }" class="button is-primary">
        {{ $gettext('See more') }}
      </router-link>
    </div>
    <p v-if="ready && shownHubs.length" class="itinevert-ideas-note">
      {{
        $gettext(
          'From %{hub}, with the timetables of a Saturday of the current season (they are only known about three months ahead). Check your date on the page of the route.',
          { hub: shownHubs.map((item) => item.name).join(', ') }
        )
      }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, provide, ref, shallowRef, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { nextSaturday, useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch, ITINEVERT_CHECKABLE } from '@/js/composables/itinevert-search';
import { buildListingQuery, drawAtRandom, drawDiverse } from '@/js/itinevert-landing';
import {
  DANGEROUS_LEVEL,
  hasLevels,
  ITINEVERT_ACTIVITIES,
  type ItinevertActivity,
  type ItinevertLevelId,
  levelToQuery,
} from '@/js/itinevert-levels';
import { getHubsOfPage, type Hub, todayInFrance, toSearchQuery } from '@/js/itinevert-search';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/**
 * The module `ideas` of the texts (markdown-modules.ts), for the pages of the towns: routes reachable by public
 * transport from the hubs of the page (its stations and the stops served around, v6_api), drawn at random so as not to
 * send everybody to the same place. Every activity and level by default, mixed; one hub, an activity and a level may be
 * chosen. "See more" opens the topoguide with the search of the hub.
 */
const props = defineProps({
  // the page of the town: the article of the text
  page: { type: Number, default: undefined },
  count: { type: Number, default: 6 },
});

// the routes the ideas are drawn from, per hub: the first page of its search, the routes whose time on site fits first
const POOL = 30;
// the hubs searched at most: each new one is a search of the timetables (Navitia), computed once for the season
const MAX_HUBS = 3;

const { $gettext } = useGlobalProperties();
const { errorMessageOf } = useHubSearch();
// no address nor date entered here: nothing of the user's to check the times against
provide(ITINEVERT_CHECKABLE, false);

const activities = ITINEVERT_ACTIVITIES;
const activity = ref<ItinevertActivity | null>(null);
const levels: ItinevertLevelId[] = ['family', 'regular', 'confirmed', 'expert'];
const dangerousLevel = DANGEROUS_LEVEL;
const level = ref<ItinevertLevelId>('family');

const hubs = shallowRef<Hub[]>([]);
// the hub chosen; none: all of them
const selectedHub = ref<string | null>(null);
const noHub = ref(false);
// the date of the searches: their timetables are computed, the routes can be asked
const date = ref<string | null>(null);
const pool = shallowRef<C2cDocument[]>([]);
const ideas = shallowRef<C2cDocument[]>([]);
const loading = ref(false);
const errorMessage = ref<string | null>(null);

// the module is gone: a search it was still waiting for must not replace the shared one of the page that took over
let unmounted = false;
onUnmounted(() => {
  unmounted = true;
});
// the last request of the routes: the answer of an earlier one (another filter) is obsolete
let ideasGeneration = 0;

const ready = computed(() => !!date.value && hubs.value.length > 0);
const shownHubs = computed(() =>
  selectedHub.value ? hubs.value.filter((item) => item.id === selectedHub.value) : hubs.value
);
const searchOf = (item: Hub) => toSearchQuery({ origin: item.id, date: date.value! });
const filters = () => (activity.value ? levelToQuery(level.value, activity.value) : {});
// the listing shows the search of one hub: the one chosen, else the first
const listingQuery = computed(() => {
  if (!ready.value) {
    return {};
  }
  const search = searchOf(shownHubs.value[0]);
  return activity.value ? buildListingQuery(search, level.value, activity.value) : search;
});

function levelTitle(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'family':
      return $gettext('Beginner or family');
    case 'regular':
      return $gettext('Regular');
    case 'confirmed':
      return $gettext('Confirmed');
    default:
      return $gettext('Expert');
  }
}

function draw() {
  // every activity: as many of each as can be, the levels mixed with them
  ideas.value = activity.value ? drawAtRandom(pool.value, props.count) : drawDiverse(pool.value, props.count);
}

/** The hubs of the page and their searches on the next Saturday: computed by the first visitor, then in cache */
async function loadSearch() {
  ideasGeneration += 1;
  hubs.value = [];
  selectedHub.value = null;
  noHub.value = false;
  date.value = null;
  pool.value = [];
  ideas.value = [];
  errorMessage.value = null;
  const page = props.page;
  if (!page) {
    return;
  }
  loading.value = true;
  try {
    const day = nextSaturday(todayInFrance());
    const { data } = await getHubsOfPage(page, day);
    if (unmounted || props.page !== page) {
      return;
    }
    const found = data.hubs.slice(0, MAX_HUBS);
    if (!found.length) {
      noHub.value = true;
      return;
    }
    // one after the other, the first last: the search shared with the route cards is the one of the main hub
    for (const item of [...found].reverse()) {
      await ensureItinevertSearch(toSearchQuery({ origin: item.id, date: day }));
      if (unmounted || props.page !== page) {
        return;
      }
    }
    hubs.value = found;
    date.value = day;
    await loadIdeas();
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    loading.value = false;
  }
}

/** The routes of the searches of the hubs shown, for the filters, to draw the ideas from */
async function loadIdeas() {
  if (!ready.value) {
    return;
  }
  const generation = ++ideasGeneration;
  const shown = shownHubs.value;
  try {
    const answers = await Promise.all(
      shown.map((item) => (c2c.route as DocumentService).getAll({ ...filters(), ...searchOf(item), limit: POOL }))
    );
    if (generation !== ideasGeneration) {
      return;
    }
    // a route reachable from two hubs, once
    const routes = new Map<number | undefined, C2cDocument>();
    for (const { data } of answers) {
      for (const route of data.documents as C2cDocument[]) {
        if (!routes.has(route.document_id)) {
          routes.set(route.document_id, route);
        }
      }
    }
    pool.value = [...routes.values()];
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
watch([level, activity, selectedHub], async () => {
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

.itinevert-ideas-hubs,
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
