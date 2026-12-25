<template>
  <div class="section content">
    <html-header :title="$gettext('Recent changes')" />

    <div class="links">
      <association-history-link :user-id="userId" v-translate>Associations history</association-history-link>
    </div>

    <div class="whatsnew-filters">
      <div class="buttons type-chips" role="group" :aria-label="$gettext('Document types')">
        <button
          v-for="type of TYPES"
          :key="type"
          type="button"
          class="button is-small is-rounded"
          :class="{ 'is-primary is-light': chosenTypes.includes(letter(type)) }"
          :aria-pressed="chosenTypes.includes(letter(type))"
          @click="toggleType(letter(type))"
        >
          <icon-document :document-type="type" />&nbsp;{{ $filters.uppercaseFirstLetter($gettext(type + 's')) }}
        </button>
      </div>
      <div class="columns is-multiline">
        <div class="column is-half-tablet is-4-desktop">
          <query-item :field="langField" />
        </div>
        <div class="column is-half-tablet is-4-desktop">
          <query-item :field="qualityField" />
        </div>
        <div v-if="filtering" class="column is-narrow">
          <button type="button" class="button is-small" @click="clearFilters">
            {{ $gettext('Clear the filters') }}
          </button>
        </div>
      </div>
    </div>

    <table v-infinite-scroll="{ load, disabled: disableInfiniteSCroll, distance: 100 }">
      <tr>
        <th v-translate translate-context="modification date">Modified the</th>
        <th v-translate>contributor</th>
        <th v-translate>Links</th>
        <th />
        <th>
          <span v-translate>title</span>
          :
          <span v-translate>comment</span>
        </th>
      </tr>
      <tr v-for="(change, index) of feed" :key="index">
        <td>
          <version-link
            :document-type="change.document.documentType"
            :id="change.document.document_id"
            :version="change.version_id"
            :lang="change.lang"
          >
            {{ $dateUtils.toTechnicalString(change.written_at) }}
          </version-link>
        </td>
        <td>
          <contributor-link :contributor="change.user" />
        </td>
        <td>
          <document-link :document="change.document" :lang="change.lang"> last </document-link>

          <diff-link
            :document-type="change.document.documentType"
            :id="change.document.document_id"
            :lang="change.lang"
            version-from="prev"
            :version-to="change.version_id"
          />

          <history-link :document="change.document" :lang="change.lang" />
        </td>
        <td>
          <marker-quality :quality="change.document.quality" />
          {{ change.lang }}
        </td>
        <td>
          <colored-icon-document :document-type="change.document.documentType" />
          {{ change.document.title }}
          :
          <span v-if="change.comment">
            {{ change.comment }}
          </span>
          <span v-else v-translate>empty comment</span>
        </td>
      </tr>
    </table>

    <p v-if="filtering && endOfFeed && !feed.length" class="has-text-centered has-text-grey">
      {{ $gettext('No change matches these filters.') }}
    </p>

    <loading-notification :promise="promise" :small="feed.length > 0" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import ColoredIconDocument from './utils/ColoredIconDocument.vue';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useNoRobots } from '@/js/composables/head';
import { useQueryItem } from '@/js/composables/query-item';
import constants from '@/js/constants';
import Field from '@/js/constants/Field';
import infiniteScroll from '@/js/directives/infinite-scroll';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import QueryItem from '@/views/documents/utils/QueryItem.vue';

const vInfiniteScroll = infiniteScroll;

useNoRobots();

const route = useRoute();
const router = useRouter();
const { $documentUtils } = useGlobalProperties();

// a change of the feed (version, author, comment...), with the type of its document
type Change = { document: C2cDocument & { type: string; documentType: string }; [property: string]: any };

// The filters, in the URL as the API takes them: the types (t), the languages of the changed locales (l) and the
// quality of the documents (qa, a range as in the document lists). The API lists all types but the outings when none
// is chosen; the profiles are never listed.
const TYPES = ['route', 'waypoint', 'image', 'article', 'book', 'xreport', 'area', 'map', 'outing'];
const FILTERS = ['t', 'l', 'qa'];
const letter = (type: string) => constants.objectDefinitions[type].letter;
const typesField = new Field('Document types', {
  url: 't',
  queryMode: 'multiSelect',
  values: TYPES.map(letter),
  i18n: false,
});
const langField = constants.objectDefinitions.route.fields.lang;
const qualityField = constants.objectDefinitions.route.fields.quality;
const typesQuery = useQueryItem(() => typesField).value;
const chosenTypes = computed(() => typesQuery.value as string[]);

function toggleType(type: string) {
  const types = chosenTypes.value;
  typesQuery.value = types.includes(type) ? types.filter((item) => item !== type) : [...types, type];
}

const filtering = computed(() => FILTERS.some((key) => route.query[key]));

function clearFilters() {
  const query = { ...route.query };
  for (const key of FILTERS) {
    delete query[key];
  }
  router.push({ query });
}

const promise = ref<ApiData | { loading?: boolean; data?: undefined }>({});
const feed = ref<Change[]>([]);
const endOfFeed = ref(false);

const userId = computed(() => (route.query.u ? parseInt(String(route.query.u)) : null));
const loading = computed(() => (promise.value ? Boolean(promise.value.loading) : false));
const disableInfiniteSCroll = computed(() => loading.value || endOfFeed.value);

const nextQuery = computed(() => {
  if (!promise.value.data) {
    return route.query;
  }

  return Object.assign({}, route.query, { token: promise.value.data.pagination_token });
});

// the filters changed while a page was loading: its answer is left out
let generation = 0;
// the filters of the feed shown, user included, to tell a new filter from another change of the URL
let shownFilters: string | null = null;
const filtersOf = () => JSON.stringify(['u', ...FILTERS].map((key) => route.query[key] ?? null));

function initialize() {
  generation++;
  feed.value = [];
  endOfFeed.value = false;
  // a new feed: no pagination token, and the loading of the previous one no longer blocks
  promise.value = {};

  if (route.hash) {
    // keep compatible with v6 AngularJs hacks...
    router.replace(route.fullPath.replace('#', '?'));
    // route watcher will call load
    return;
  }

  const filters = filtersOf();
  if (shownFilters !== null && filters !== shownFilters && route.query.token) {
    // a token in the URL is a page of the previous filters
    const query = { ...route.query };
    delete query.token;
    router.replace({ query });
    return;
  }
  shownFilters = filters;

  load();
}

function load() {
  if (promise.value && promise.value.loading) {
    return;
  }

  if (endOfFeed.value) {
    return;
  }

  const request = c2c.getRecentChanges(nextQuery.value as Record<string, string>);
  const requestGeneration = generation;
  promise.value = request;
  request.then(() => {
    if (requestGeneration === generation) {
      onLoad(request);
    }
  });
}

function onLoad(request: ApiData) {
  for (const change of request.data!.feed as Change[]) {
    change.document.documentType = $documentUtils.getDocumentType(change.document.type);
    feed.value.push(change);
  }

  endOfFeed.value = request.data!.feed.length === 0;
}

watch(() => route.fullPath, initialize, { immediate: true });
</script>

<style scoped>
.whatsnew-filters {
  margin-bottom: 1rem;
}

td {
  white-space: nowrap;
}

td:last-child {
  width: 100%;
  white-space: normal;
}

td:last-child > span:last-child,
th:last-child > span:last-child {
  font-style: italic;
}
</style>
