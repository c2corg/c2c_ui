<template>
  <section :id="ACCESS_PANEL_ID" class="access-panel" :aria-label="texts.question" tabindex="-1">
    <div class="question" role="status">
      <template v-if="linked.length">
        <p class="has-text-weight-semibold">
          <fa-icon icon="check" class="has-text-success mr-1" />
          <span>{{ $ngettext('Access added', 'Accesses added', linked.length) }}</span>
        </p>
        <p>{{ texts.added }}</p>
      </template>
      <template v-else>
        <p class="has-text-weight-semibold">{{ texts.question }}</p>
        <p>
          {{ hint }}
          <translated-parts
            v-if="status === 'ready' && suggestions.length"
            :message="$gettext('When no suggested access matches, you can %{create}.')"
          >
            <template #create>
              <button type="button" class="create-new" @click="creating = true">
                {{ $gettext('create a new one', 'access') }}
              </button>
            </template>
          </translated-parts>
        </p>
      </template>
    </div>

    <div class="content-box">
      <ul v-if="rows.length" class="accesses">
        <li v-for="(row, i) of rows" :key="row.document_id" class="row">
          <span class="rank" aria-hidden="true">{{ i + 1 }}</span>
          <div class="row-text">
            <router-link
              :to="{ name: 'waypoint', params: { id: row.document_id } }"
              target="_blank"
              class="has-text-weight-semibold"
            >
              {{ titleOf(row) }}
            </router-link>
            <p class="details">{{ describeAccess(row, $gettext) }}</p>
            <p v-if="row.outings" class="details from-tracks">
              <fa-icon icon="route" class="mr-1" />
              <span>{{
                $ngettext(
                  'The track of %{n} outing starts or ends nearby',
                  'The tracks of %{n} outings start or end nearby',
                  row.outings
                )
              }}</span>
            </p>
            <p v-if="row.access_of" class="details access-of">
              {{
                $gettext('Access of %{waypoint}', {
                  waypoint: row.access_of.title || '#' + row.access_of.document_id,
                })
              }}
            </p>
          </div>
          <button
            v-if="isLinked(row)"
            type="button"
            class="button is-small row-action unlink"
            :aria-label="$gettext('Undo: %{title}', { title: titleOf(row) })"
            @click="access.unlink(row)"
          >
            <fa-icon icon="check" class="has-text-success mr-1" />
            <span>{{ $gettext('Undo') }}</span>
          </button>
          <button
            v-else
            type="button"
            class="button is-small is-primary row-action link"
            :aria-label="$gettext('Link: %{title}', { title: titleOf(row) })"
            @click="access.link(row)"
          >
            <fa-icon icon="link" class="mr-1" />
            <span>{{ $gettext('Link') }}</span>
          </button>
        </li>
      </ul>

      <!-- always the same buttons at the same place: what they open comes under them -->
      <div class="actions">
        <button v-if="status === 'error'" type="button" class="button is-small retry" @click="access.retry()">
          {{ $gettext('Retry') }}
        </button>
        <button v-if="hiddenCount" type="button" class="button is-small more-accesses" @click="allShown = true">
          <fa-icon icon="plus" class="mr-1" />
          <span>{{ $ngettext('%{n} more access', '%{n} more accesses', hiddenCount) }}</span>
        </button>
        <button
          v-if="rows.length"
          type="button"
          class="button is-small show-map"
          :aria-expanded="mapShown"
          @click="mapShown = !mapShown"
        >
          <fa-icon icon="map" class="mr-1" />
          <span>{{ $gettext('Map') }}</span>
        </button>
        <button
          type="button"
          class="button is-small search-access"
          :aria-expanded="searching"
          @click="searching = !searching"
        >
          <fa-icon icon="search" class="mr-1" />
          <span>{{ rows.length ? $gettext('Another access') : $gettext('Search for an access') }}</span>
        </button>
        <button
          type="button"
          class="button is-small create-access"
          :aria-expanded="creating"
          :disabled="savingCreation"
          @click="creating = !creating"
        >
          <fa-icon icon="plus" class="mr-1" />
          <span>{{ $gettext('Create the access') }}</span>
        </button>
      </div>

      <div v-if="searching" class="search">
        <label class="label" :for="searchId">{{ $gettext('Search for an access') }}</label>
        <input-document
          document-type="waypoint"
          waypoint-type="access"
          :input-id="searchId"
          :placeholder="$gettext('Car park, village, bus stop…')"
          :model-value="null"
          @update:model-value="onPicked"
        />
        <p v-if="notAnAccess" class="help is-danger" role="alert">
          {{ $gettext('This waypoint is not an access.') }}
        </p>
      </div>

      <access-creation
        v-if="creating"
        v-model:saving="savingCreation"
        :reached="document"
        :blocked="documentSaving"
        @created="onCreated"
        @cancel="creating = false"
      />

      <div v-if="mapShown && rows.length && !creating" class="map">
        <lazy-map-view ref="map" :documents="mapDocuments" @loaded="loadedMap = map" />
      </div>
    </div>
  </section>
</template>

<script lang="ts">
export const ACCESS_PANEL_ID = 'access-panel';

/** Shows the panel, its section of the form open */
export function showAccessPanel(section: { expand(): void } | null) {
  section?.expand();
  const panel = document.getElementById(ACCESS_PANEL_ID);
  panel?.scrollIntoView({ block: 'start' });
  panel?.focus({ preventScroll: true });
}
</script>

<script setup lang="ts">
// Where people start from: the accesses to link, in the form of a route, a hut or a climbing site without any
// (access-suggestions.ts)
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';

import AccessCreation from './AccessCreation.vue';

import { LazyMapView } from '@/components/map/lazy-map-view';
import {
  type Access,
  type AccessSuggestions,
  describeAccess,
  type Reached,
  reachedKind,
} from '@/js/composables/access-suggestions';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { nextUid } from '@/js/uid';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useAppSettingsStore } from '@/stores/app-settings';

const props = defineProps<{
  access: AccessSuggestions;
  document: C2cDocument;
  /** The document is being saved: an access linked meanwhile would not be in it */
  documentSaving?: boolean;
}>();

const { $gettext } = useGlobalProperties();

const searchId = `access-search-${nextUid()}`;

const status = computed(() => props.access.status.value);
const linked = computed(() => props.access.linked.value);
const suggestions = computed(() => props.access.suggestions.value);

const TEXTS: Record<Reached, () => { question: string; hint: string; added: string; unplaced: string }> = {
  route: () => ({
    question: $gettext('Where does this route start?'),
    hint: $gettext('Link the place where it starts: the route then shows how to get there, and its public transport.'),
    added: $gettext('It is saved with the route. A traverse? Add the access at the other end too.'),
    unplaced: $gettext('Place the route on the map: the nearest accesses are listed here.'),
  }),
  hut: () => ({
    question: $gettext('Where do people leave from to reach this hut?'),
    hint: $gettext('Link the car park, the village or the stop where the walk starts.'),
    added: $gettext('It is saved with the hut. Several usual starts? Add them too.'),
    unplaced: $gettext('Place the hut on the map: the nearest accesses are listed here.'),
  }),
  climbing_site: () => ({
    question: $gettext('Where do people leave from to reach this climbing site?'),
    hint: $gettext('Link the car park, the village or the stop where the walk starts.'),
    added: $gettext('It is saved with the climbing site. Several usual starts? Add them too.'),
    unplaced: $gettext('Place the climbing site on the map: the nearest accesses are listed here.'),
  }),
};
const texts = computed(() => TEXTS[reachedKind(props.document) ?? 'route']());
const hint = computed(() => {
  switch (status.value) {
    case 'unplaced':
      return texts.value.unplaced;
    case 'loading':
      return $gettext('Looking for the nearest accesses…');
    case 'error':
      return $gettext('The suggestions are unavailable for now.');
    default:
      return suggestions.value.length ? texts.value.hint : $gettext('No access within 20 km.');
  }
});

const titleOf = (access: Access) => access.title || '#' + access.document_id;
const isLinked = (access: Access) => linked.value.some(({ document_id }) => document_id === access.document_id);

// the first ones, and those linked: suggested further down the list, or found by their names
const SHOWN = 3;
const allShown = ref(false);
const rows = computed<Access[]>(() => {
  const shown = suggestions.value.filter((access, i) => allShown.value || i < SHOWN || isLinked(access));
  const ids = new Set(shown.map((access) => access.document_id));
  return [...shown, ...linked.value.filter((access) => !ids.has(access.document_id))];
});
const hiddenCount = computed(
  () => suggestions.value.filter((access) => !rows.value.some((row) => row.document_id === access.document_id)).length
);

// another access than the suggested ones
const searching = ref(false);
const notAnAccess = ref(false);

function onPicked(waypoint: C2cDocument | null) {
  if (!waypoint?.document_id) {
    return;
  }
  notAnAccess.value = waypoint.waypoint_type !== 'access';
  if (!notAnAccess.value) {
    searching.value = false;
    props.access.link(waypoint);
  }
}

// one that is not on the site yet: its map takes the place of the one of the list
const creating = computed({
  get: () => props.access.creating.value,
  set: (open) => (props.access.creating.value = open),
});
const savingCreation = computed({
  get: () => props.access.savingCreation.value,
  set: (saving) => (props.access.savingCreation.value = saving),
});
// the document left meanwhile: its form tells nothing more
onBeforeUnmount(() => {
  creating.value = false;
  savingCreation.value = false;
});

function onCreated(created: C2cDocument) {
  creating.value = false;
  props.access.link(created);
  // the form closed under the finger: back to the list, where it is linked
  void nextTick(() => showAccessPanel(null));
}

// on a phone, the map waits to be asked: it would push the form far down
const mapShown = ref(!useAppSettingsStore().isMobileShell);
const map = useTemplateRef<{ fitMapToDocuments(force?: boolean): unknown }>('map');
const mapDocuments = computed(() => {
  const { document_id, type, waypoint_type, locales, activities, geometry } = props.document;
  return [
    ...(geometry?.geom || geometry?.geom_detail
      ? [{ document_id, type, waypoint_type, locales, activities, geometry }]
      : []),
    // numbered as in the list
    ...rows.value.flatMap((access, i) =>
      access.geometry
        ? [{ ...access, type: 'w', waypoint_type: 'access', properties: { number: i + 1 } } as unknown as C2cDocument]
        : []
    ),
  ];
});

// all of them in view, when others are listed. A map still loading fits them itself
const loadedMap = shallowRef<typeof map.value>(null);
watch(
  () => rows.value.map((access) => access.document_id).join(),
  () => {
    if (map.value && map.value === loadedMap.value) {
      map.value.fitMapToDocuments(true);
    }
  },
  { flush: 'post' }
);
</script>

<style scoped>
@import '@/assets/css/media.css';

.access-panel {
  /* the gap between the cards above, whose columns end with a margin of -0.75rem */
  margin-block: 1.5rem;
  border: 1px solid var(--app-border);
  border-radius: var(--c2c-radius);
  background: var(--app-surface);
  color: var(--c2c-text);
  /* under the navigation, when the reminder scrolls to it */
  scroll-margin-top: 5rem;
}

.question {
  /* the panel does not clip it: the results of the search go over its edge */
  border-radius: var(--c2c-radius) var(--c2c-radius) 0 0;
  padding: 0.75rem 1rem;
  background: var(--app-accent-background);
}

.content-box {
  padding: 0 1rem 0.875rem;
}

/* a link in the sentence */
.create-new {
  border: 0;
  padding: 0;
  background: none;
  color: var(--c2c-link);
  font: inherit;
  cursor: pointer;
}

.create-new:hover {
  text-decoration: underline;
}

.row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--app-border);
}

.rank {
  flex: none;
  width: 1.5rem;
  border-radius: 50%;
  background: var(--c2c-primary);
  color: var(--c2c-white);
  font-size: var(--c2c-size-7);
  font-weight: 700;
  line-height: 1.5rem;
  text-align: center;
}

.row-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.details {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

/* the same width to link and to undo: the button stays under the pointer */
.row-action {
  flex: none;
  min-width: 6.5rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding-top: 0.75rem;
}

.actions [aria-expanded='true'] {
  border-color: var(--c2c-primary);
}

.search {
  max-width: 28rem;
  margin-top: 0.75rem;
}

.map {
  height: 20rem;
  margin-top: 0.75rem;
}

@media screen and (--c2c-mobile) {
  .row-action,
  .actions .button {
    min-height: 44px;
  }
}
</style>
