<template>
  <div>
    <p class="mb-4" v-translate>
      The routes, huts and climbing sites with no access linked, the most used first. Link one of the suggested
      accesses, search for another one, or tell that none is needed.
    </p>
    <p class="mb-4" v-translate>
      The routes of a climbing site are not listed: link the access to the site. A route with the access of its hut is:
      it may not start there.
    </p>

    <div class="buttons has-addons mb-4">
      <button
        type="button"
        class="button kind-routes"
        :class="{ 'is-primary is-selected': filters.kind === 'routes' }"
        :aria-pressed="filters.kind === 'routes'"
        @click="setKind('routes')"
      >
        {{ $filters.uppercaseFirstLetter($gettext('routes')) }}
      </button>
      <button
        type="button"
        class="button kind-huts"
        :class="{ 'is-primary is-selected': filters.kind === 'huts' }"
        :aria-pressed="filters.kind === 'huts'"
        @click="setKind('huts')"
        v-translate
      >
        Huts
      </button>
      <button
        type="button"
        class="button kind-climbing-sites"
        :class="{ 'is-primary is-selected': filters.kind === 'climbing_sites' }"
        :aria-pressed="filters.kind === 'climbing_sites'"
        @click="setKind('climbing_sites')"
        v-translate
      >
        Climbing sites
      </button>
    </div>

    <div class="columns is-multiline is-variable is-2 mb-2">
      <div v-if="filters.kind === 'routes'" class="column is-narrow">
        <label class="label" for="missing-access-activity" v-translate>Activity</label>
        <div class="select">
          <select id="missing-access-activity" v-model="filters.activity">
            <option value="">{{ $gettext('All') }}</option>
            <option v-for="activity of ACTIVITIES" :key="activity" :value="activity">
              {{ $filters.uppercaseFirstLetter($gettext(activity, 'activities')) }}
            </option>
          </select>
        </div>
      </div>
      <div class="column is-narrow">
        <label class="label" for="missing-access-area" v-translate>Range</label>
        <div class="select">
          <select id="missing-access-area" v-model="filters.area">
            <option value="">{{ $gettext('All') }}</option>
            <!-- the area chosen stays in the list, also without documents left (or before the ranges are loaded) -->
            <option v-if="filters.area && !areaListed" :value="filters.area">{{ areaTitle }}</option>
            <option v-for="range of ranges" :key="range.document_id" :value="String(range.document_id)">
              {{ range.title ?? '#' + range.document_id }} ({{ range.documents }})
            </option>
          </select>
        </div>
      </div>
      <div class="column is-narrow">
        <label class="label" for="missing-access-status" v-translate>Status</label>
        <div class="select">
          <select id="missing-access-status" v-model="filters.dismissed">
            <option value="">{{ $gettext('To process') }}</option>
            <option value="1">{{ $gettext('No access needed') }}</option>
          </select>
        </div>
      </div>
    </div>

    <p v-if="documents.length || !(page.loading || page.error)" class="has-text-grey is-size-7 mb-2 found">
      {{ $gettext('Found:') }} {{ total - done.size }}
    </p>

    <missing-access-item
      v-for="document of documents"
      :key="`${generation}-${document.document_id}`"
      :document="document"
      @saving="onSaving"
      @done="done.add(document.document_id)"
      @undone="done.delete(document.document_id)"
    />

    <p v-if="!page.loading && !page.error && !documents.length" class="has-text-grey" v-translate>
      Nothing with these filters.
    </p>

    <div v-if="page.error" class="notification is-danger">
      <span v-translate>The list could not be loaded.</span>
      <button type="button" class="button is-small ml-2" @click="loadMore" v-translate>Try again</button>
    </div>
    <div v-else class="has-text-centered mt-4">
      <button
        v-if="documents.length < total"
        type="button"
        class="button"
        :class="{ 'is-loading': page.loading }"
        :disabled="page.loading"
        data-scroll-top-avoid
        @click="loadMore"
        v-translate
      >
        More
      </button>
      <span v-else-if="page.loading" class="button is-loading is-white" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import MissingAccessItem from './MissingAccessItem.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type { MissingAccessKind } from '@/js/apis/c2c/ModeratorService';
import type { DocumentWithoutAccess, RangeWithoutAccess } from '@/js/apis/c2c/schemas';
import constants from '@/js/constants';

const PAGE_SIZE = 30;

// the routes of slacklining only are not listed: they have no access most often
const ACTIVITIES = constants.activities.filter((activity: string) => activity !== 'slacklining');

const route = useRoute();
const router = useRouter();

/** The filters of the address, each one checked: an unknown value is no filter */
function filtersOfRoute() {
  const { kind, activity, area, dismissed } = route.query;
  const known: MissingAccessKind = kind === 'huts' || kind === 'climbing_sites' ? kind : 'routes';
  return {
    kind: known,
    // the waypoints have no activity
    activity: known === 'routes' && ACTIVITIES.includes(activity as string) ? (activity as string) : '',
    area: typeof area === 'string' && /^\d+$/.test(area) ? area : '',
    dismissed: dismissed === '1' ? '1' : '',
  };
}

// in the address: a page loaded again keeps them
const filters = reactive<{ kind: MissingAccessKind; activity: string; area: string; dismissed: string }>(
  filtersOfRoute()
);

const documents = ref<DocumentWithoutAccess[]>([]);
const total = ref(0);
// the ranges of the documents, for the area filter: those of the first page (all the filters but the area)
const ranges = ref<RangeWithoutAccess[]>([]);
// the titles of the ranges listed so far: the area chosen may not be in the list of the other filters
const rangeTitles = new Map<string, string | null>();
const areaListed = computed(() => ranges.value.some(({ document_id }) => String(document_id) === filters.area));
const areaTitle = computed(() => {
  const areas = documents.value.flatMap((document) => document.areas);
  return (
    rangeTitles.get(filters.area) ??
    areas.find(({ document_id }) => String(document_id) === filters.area)?.title ??
    '#' + filters.area
  );
});
// the documents linked or dismissed (or listed again) here: they stay shown, to undo it, but have left the list of the
// API, so the next page starts that many documents earlier
const done = reactive(new Set<number>());
// the changes sent so far, and when they are all saved
// a change without answer does not hold the list for longer
const SAVE_WAIT = 5000;
let changes = 0;
let saved: Promise<unknown> = Promise.resolve();
// a page answered after the filters changed is dropped
const generation = ref(0);
const page = shallowRef<ApiData>(load());

function onSaving(change: Promise<unknown>) {
  changes += 1;
  const tooLong = new Promise((resolve) => setTimeout(resolve, SAVE_WAIT));
  saved = Promise.allSettled([saved, Promise.race([change, tooLong])]);
}

/** Waits for the changes being saved, and gives how many were sent */
async function changesSaved() {
  let count: number;
  do {
    count = changes;
    await saved;
    // `done` is up to date: the items tell it before the next render
    await nextTick();
  } while (count !== changes);
  return count;
}

function load(): ApiData {
  return new ApiData(loadPage());
}

async function loadPage() {
  const asked = generation.value;
  for (;;) {
    // a change saved while the page is asked moves the documents of the list, and some would be missed: the page is
    // asked once the changes are saved, and again if there was another one meanwhile
    const changesBefore = await changesSaved();
    const response = await c2c.moderator.getMissingAccesses(documents.value.length - done.size, PAGE_SIZE, {
      kind: filters.kind,
      activity: filters.activity,
      area: filters.area ? Number(filters.area) : undefined,
      dismissed: !!filters.dismissed,
    });
    if (asked !== generation.value) {
      return response;
    }
    if (changesBefore === changes) {
      const known = new Set(documents.value.map((document) => document.document_id));
      documents.value.push(...response.data.documents.filter((document) => !known.has(document.document_id)));
      // with those done here, that the API counts no more
      total.value = response.data.total + done.size;
      if (response.data.ranges) {
        response.data.ranges.forEach(({ document_id, title }) => rangeTitles.set(String(document_id), title));
        ranges.value = response.data.ranges;
      }
      return response;
    }
  }
}

function loadMore() {
  page.value = load();
}

watch(
  () => ({ ...filters }),
  (now) => {
    const query = { ...route.query };
    for (const [key, value] of Object.entries(now)) {
      if (value && value !== 'routes') {
        query[key] = value;
      } else {
        delete query[key];
      }
    }
    router.replace({ query });
    generation.value += 1;
    documents.value = [];
    done.clear();
    total.value = 0;
    page.value = load();
  }
);

// the address changed otherwise (the tab clicked again): the filters follow it
watch(
  () => route.query,
  () => {
    if (route.params.tab === 'missing-access') {
      Object.assign(filters, filtersOfRoute());
    }
  }
);

function setKind(kind: MissingAccessKind) {
  Object.assign(filters, { kind, activity: '' });
}
</script>
