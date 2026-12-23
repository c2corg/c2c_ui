<template>
  <div class="section itinevert-city">
    <html-header :title="city ? $gettext('Without a car from %{city}', { city: city.name }) : $gettext('Itinévert')" />

    <nav class="itinevert-breadcrumb" :aria-label="$gettext('Breadcrumb')">
      <router-link :to="{ name: 'itinevert' }">Itinévert</router-link>
      <span aria-hidden="true">›</span>
      <span>{{ city?.name }}</span>
    </nav>

    <div v-if="!city" class="notification is-warning">
      {{ $gettext('This town has no page yet.') }}
      <router-link :to="{ name: 'itinevert' }">{{ $gettext('Search from your town') }}</router-link>
    </div>

    <template v-else>
      <header class="box">
        <h1 class="title is-3">{{ $gettext('Without a car from %{city}', { city: city.name }) }}</h1>
        <p v-if="hub" class="subtitle is-5">
          {{ $gettext('From %{hub}, the largest transport hub of the town.', { hub: hub.name }) }}
        </p>
      </header>

      <section class="box itinevert-city-word">
        <div class="itinevert-city-header">
          <h2 class="title is-4">{{ $gettext('The word of the members') }}</h2>
          <router-link
            v-if="articleId"
            :to="{ name: 'article-edit', params: { id: articleId, lang: $language.current } }"
            class="button"
          >
            <fa-icon icon="edit" aria-hidden="true" />
            <span>{{ $gettext('Edit') }}</span>
          </router-link>
        </div>
        <p v-if="articleId">
          <router-link :to="{ name: 'article', params: { id: articleId } }">
            {{ $gettext('The useful networks, the summer lines to the mountains, the good deals of the members') }}
          </router-link>
        </p>
        <p v-else>
          {{
            $gettext(
              'The useful networks, the summer lines to the mountains, the seasonal shuttles and the favourite outings of the members: this part is a collaborative article, nobody has written it yet. Write it in the category "Soft mobility", and associate to it the access points of the station and of the useful stops: they become the transport hubs of the town.'
            )
          }}
          <router-link :to="{ name: 'article-add', params: { lang: $language.current } }">
            {{ $gettext('Write it') }}
          </router-link>
        </p>
      </section>

      <section class="itinevert-city-ideas">
        <div class="itinevert-city-header">
          <h2 class="title is-4">{{ $gettext('Random ideas') }}</h2>
          <span class="itinevert-city-muted">
            {{ $gettext('Drawn at random so as not to send everybody to the same place') }}
          </span>
        </div>
        <div class="itinevert-city-levels" role="group" :aria-label="$gettext('My level')">
          <button
            v-for="item of levels"
            :key="item"
            type="button"
            class="button"
            :class="{
              'is-primary': level === item && item !== 'expert',
              'is-danger': level === item && item === 'expert',
            }"
            :aria-pressed="level === item"
            @click="level = item"
          >
            {{ levelTitle(item) }}
          </button>
        </div>

        <p v-if="errorMessage" class="itinevert-city-error">{{ errorMessage }}</p>
        <p v-else-if="loading" class="itinevert-city-muted">
          <fa-icon icon="circle-notch" spin aria-hidden="true" />
          {{ $gettext('Looking for the routes reachable by public transport (up to 30 seconds the first time)') }}
        </p>
        <p v-else-if="!ideas.length" class="itinevert-city-muted">{{ $gettext('No route found for this level.') }}</p>
        <div v-else class="itinevert-city-routes">
          <document-card v-for="idea of ideas" :key="idea.document_id" :document="idea" />
        </div>

        <div class="itinevert-city-actions">
          <button type="button" class="button is-primary" :disabled="pool.length <= ideas.length" @click="draw">
            <fa-icon icon="shuffle" aria-hidden="true" />
            <span>{{ $gettext('Other random ideas') }}</span>
          </button>
          <router-link :to="{ name: 'itinevert' }">{{ $gettext('Search for a precise date') }}</router-link>
        </div>
        <p class="itinevert-city-note">
          {{
            $gettext(
              'Timetables of a Saturday of the current season (the timetables are only known about three months ahead). Check your date on the page of the route or with the search.'
            )
          }}
        </p>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { nextSaturday, useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch } from '@/js/composables/itinevert-search';
import { drawAtRandom, findCity } from '@/js/itinevert-cities';
import { type ItinevertLevelId, levelToQuery } from '@/js/itinevert-levels';
import { getHubs, type Hub, todayInFrance, toSearchQuery } from '@/js/itinevert-search';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const IDEAS = 6;
// the routes the ideas are drawn from: the first page of the search, the routes whose time on site fits first
const POOL = 30;

const { $gettext } = useGlobalProperties();
const route = useRoute();
const { errorMessageOf } = useHubSearch();

const city = computed(() => findCity(route.params.city));

// the levels of hiking of the mockup
const levels: ItinevertLevelId[] = ['family', 'regular', 'confirmed', 'expert'];
const level = ref<ItinevertLevelId>('family');

const hub = ref<Hub | null>(null);
// the page of the town: the collaborative article of soft mobility whose access points chose its hubs
const articleId = ref<number | undefined>(undefined);
const searchQuery = ref<Record<string, string> | null>(null);
const pool = shallowRef<C2cDocument[]>([]);
const ideas = shallowRef<C2cDocument[]>([]);
const loading = ref(false);
const errorMessage = ref<string | null>(null);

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
  ideas.value = drawAtRandom(pool.value, IDEAS);
}

/** The main hub of the town and its search on the next Saturday: computed by the first visitor, then in cache */
async function loadSearch() {
  hub.value = null;
  articleId.value = undefined;
  searchQuery.value = null;
  pool.value = [];
  ideas.value = [];
  errorMessage.value = null;
  const town = city.value;
  if (!town) {
    return;
  }
  loading.value = true;
  try {
    const date = nextSaturday(todayInFrance());
    const { data } = await getHubs(town.lon, town.lat, date, town.insee);
    if (city.value !== town) {
      return;
    }
    hub.value = data.hubs[0] ?? null;
    articleId.value = data.hubs.find((other) => other.page)?.page;
    if (!hub.value) {
      errorMessage.value = $gettext('No public transport stop found in this town.');
      return;
    }
    const query = toSearchQuery({ origin: hub.value.id, date });
    await ensureItinevertSearch(query);
    searchQuery.value = query;
    await loadIdeas();
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    loading.value = false;
  }
}

/** The routes of the search of the level, to draw the ideas from */
async function loadIdeas() {
  if (!searchQuery.value) {
    return;
  }
  const query = searchQuery.value;
  const { data } = await (c2c.route as DocumentService).getAll({
    ...levelToQuery(level.value, 'hiking'),
    ...query,
    limit: POOL,
  });
  if (searchQuery.value !== query) {
    return;
  }
  pool.value = data.documents as C2cDocument[];
  draw();
}

watch(() => route.params.city, loadSearch, { immediate: true });

watch(level, async () => {
  try {
    await loadIdeas();
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  }
});
</script>

<style scoped>
.itinevert-breadcrumb {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.itinevert-city-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  margin-bottom: 0.75rem;

  .title {
    margin-bottom: 0;
  }
}

.itinevert-city-ideas {
  margin: 1.5rem 0;
}

.itinevert-city-levels {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.itinevert-city-routes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1rem;
}

.itinevert-city-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  margin-top: 1rem;
}

.itinevert-city-muted {
  color: var(--c2c-grey-dark);
}

.itinevert-city-note {
  margin-top: 0.75rem;
  font-size: 0.85rem;
  font-style: italic;
  color: var(--c2c-grey-dark);
}

.itinevert-city-error {
  color: var(--c2c-danger);
}
</style>
