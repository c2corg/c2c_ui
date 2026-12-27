<template>
  <div class="section metaskirando">
    <html-header :title="$gettext('Metaskirando')" />
    <snow-links-bar />

    <div class="search-infos">
      <div class="header-section">
        <div class="title-row">
          <div class="title-with-subtitle">
            <h1 class="title is-3">
              <fa-icon icon="rss" />
              {{ $gettext('Metaskirando') }}
            </h1>
            <p class="subtitle is-6">{{ $gettext('Outings from other sites') }}</p>
          </div>
          <activity-picker v-model="activities" @update:model-value="onActivities" />
        </div>
        <span class="is-flex header-right">
          <display-mode-switch
            class="header-item is-hidden-mobile"
            :model-value="displayMode"
            @update:model-value="setDisplayMode"
          />
          <button
            type="button"
            class="button is-small header-item is-hidden-tablet"
            data-test="map-toggle"
            :title="displayMode === 'map' ? $gettext('Show results') : $gettext('Show the map')"
            :aria-label="displayMode === 'map' ? $gettext('Show results') : $gettext('Show the map')"
            @click="setDisplayMode(displayMode === 'map' ? 'both' : 'map')"
          >
            <fa-icon :icon="displayMode === 'map' ? 'th' : 'map-marked-alt'" class="has-text-primary" />
          </button>
        </span>
      </div>

      <div class="filters">
        <div class="area-row">
          <span class="area-label">{{ $gettext('Area:') }}</span>
          <input-document
            v-model="areas"
            document-type="area"
            multiple
            clear-input-on-toggle
            @update:model-value="onFilter"
          />
          <div v-if="areas.length" class="tags selected-areas" data-test="areas">
            <span v-for="area of areas" :key="area.document_id" class="tag is-medium">
              <document-title :document="area" />
              <button
                type="button"
                class="delete is-small"
                :aria-label="$gettext('Remove')"
                @click="removeArea(area)"
              />
            </span>
          </div>
          <p v-if="user.isLogged" class="is-size-7 default-areas" data-test="preferred-areas">
            <router-link :to="{ name: 'settings', hash: '#account' }">
              {{ $gettext('Change my preferred areas') }}
            </router-link>
          </p>
          <p v-else-if="rememberLabel" class="is-size-7 default-areas">
            <button type="button" class="button is-small is-text" data-test="remember-areas" @click="toggleRemembered">
              {{ rememberLabel }}
            </button>
          </p>
        </div>
        <div class="filter-row">
          <span class="steep-filter">
            <input
              id="partner-outings-steep"
              class="switch is-rounded is-info is-small"
              type="checkbox"
              data-test="steep"
              :checked="store.filters.steep"
              @change="setSteep(($event.target as HTMLInputElement).checked)"
            />
            <label
              for="partner-outings-steep"
              :title="$gettext('Steep outings: ski rating 4.1 or more, or very steep')"
            >
              {{ $gettext('Steep') }}
            </label>
          </span>
          <!-- only when an outing of c2c loaded has conditions -->
          <span v-if="hasConditions" class="conditions-filter">
            <input
              id="partner-outings-conditions"
              class="switch is-rounded is-info is-small"
              type="checkbox"
              data-test="show-conditions"
              :checked="showConditions"
              @change="setShowConditions(($event.target as HTMLInputElement).checked)"
            />
            <label for="partner-outings-conditions">
              {{ $filters.uppercaseFirstLetter($gettext('conditions')) }}
            </label>
          </span>
          <input
            class="input is-small text-filter"
            type="search"
            data-test="text-filter"
            :value="store.filters.q"
            :placeholder="$gettext('Filter these outings')"
            :aria-label="$gettext('Filter these outings')"
            @input="setText(($event.target as HTMLInputElement).value)"
          />
        </div>
        <div class="source-chips" data-test="source-chips">
          <button
            v-for="source of store.sourceIds"
            :key="source"
            type="button"
            class="source-chip"
            :class="{ 'is-off': !isSourceOn(source) }"
            :aria-pressed="isSourceOn(source)"
            :data-source="source"
            @click="toggleSource(source)"
          >
            <source-badge :source="source" :title="siteName(source)" :site-name="siteName(source)" />
          </button>
          <button
            v-if="store.newIds.length"
            type="button"
            class="button is-small new-toggle"
            :class="{ 'is-warning': store.onlyNew }"
            :aria-pressed="store.onlyNew"
            data-test="only-new"
            @click="toggleOnlyNew"
          >
            {{ $gettext('New since last visit') }} ({{ store.newIds.length }})
          </button>
        </div>
      </div>
    </div>

    <div
      class="columns result-section"
      :class="['mobile-mode-' + displayMode, displayMode === 'map' ? 'fills-window' : 'fills-window-from-tablet']"
    >
      <div v-if="showResults" class="column documents-container" :class="showMap ? 'is-8 is-7-widescreen' : 'is-12'">
        <loading-animation v-if="store.loading || starting" data-test="loading" />
        <div v-else-if="store.error" class="notification is-danger is-light" data-test="error">
          {{ $gettext('An error occurred, please try again') }}
        </div>
        <p v-else-if="store.visibleItems.length === 0" class="has-text-centered is-italic empty" data-test="empty">
          {{ $gettext('No outing for these filters') }}
        </p>
        <div v-else>
          <p v-if="withoutLocation" class="is-size-7 is-italic without-location" data-test="without-location">
            {{ withoutLocationText }}
          </p>
          <div v-for="(outings, date) of store.itemsByDate" :key="date" data-test="day">
            <p class="outing-date-header is-4 is-italic has-text-weight-bold" data-test="date">
              {{ $filters.uppercaseFirstLetter($dateUtils.toLocalizedString(date, '@1')) }}
            </p>
            <div class="dashboard-list">
              <partner-outing-row
                v-for="outing of outings"
                :key="outing.id"
                :outing="outing"
                :is-new="store.newIds.includes(outing.id)"
                :show-conditions="hasConditions && showConditions"
                flow-on-mobile
                :data-outing-id="outing.id"
                :class="{ 'is-highlighted': outing.id === highlightedId }"
                @mouseenter="highlightedId = outing.id"
                @mouseleave="highlightedId = null"
              />
            </div>
          </div>
        </div>

        <!-- the list goes back one week at a time -->
        <div v-if="!store.loading && !starting && !store.error && store.weeks" class="has-text-centered more-weeks">
          <p v-if="store.since" class="is-size-7 has-text-grey" data-test="since">
            {{ $gettext('Outings since {date}').replace('{date}', $dateUtils.toLocalizedString(store.since, 'LL')) }}
          </p>
          <button
            type="button"
            class="button is-primary is-small"
            :class="{ 'is-loading': store.loadingMore }"
            :disabled="store.loadingMore"
            data-test="more-week"
            @click="loadMoreWeek"
          >
            {{ $gettext('Load one more week') }}
          </button>
        </div>

        <hr />
        <ul class="sources is-size-7" data-test="sources">
          <li v-for="source of store.sources" :key="source.source" :class="{ 'has-text-danger': !isHealthy(source) }">
            <a v-if="site(source).url" :href="site(source).url" target="_blank" rel="noopener external">
              <strong>{{ site(source).name }}</strong>
            </a>
            <strong v-else>{{ site(source).name }}</strong>:
            <template v-if="isHealthy(source) && source.last_success_at">
              {{ $gettext('Last updated {time}').replace('{time}', $dateUtils.timeAgo(source.last_success_at)) }}
            </template>
            <template v-else>{{ $gettext('Source unavailable') }}</template>
          </li>
        </ul>
      </div>
      <div v-if="showMap" class="column map-container">
        <partner-outings-map
          ref="map"
          :outings="store.visibleItems"
          :highlighted-id="highlightedId"
          :initial-extent="initialExtent"
          :track="track"
          :track-outing="trackOuting"
          @highlight="highlightedId = $event"
          @move="initialExtent = $event"
          @center-change="onCenterChange"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import PartnerOutingRow from './PartnerOutingRow.vue';
import PartnerOutingsMap from './PartnerOutingsMap.vue';
import SnowLinksBar from './SnowLinksBar.vue';
import SourceBadge from './SourceBadge.vue';
import { grantedPosition } from './browser-position';
import { loadDefaultAreas } from './default-areas';
import {
  readDefaultAreaIds,
  readShowConditions,
  writeDefaultAreaIds,
  writeShowConditions,
} from './metaskirando-storage';
import { outingConditions } from './outing-conditions';
import { markersOf } from './partner-outings-map';

import ActivityPicker from '@/components/generics/inputs/ActivityPicker.vue';
import { MAP_URL_KEYS, VIEW_URL_KEY } from '@/components/map/map-url-keys';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { PartnerSourceHealth } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { usePartnerOutingsStore } from '@/stores/partner-outings';
import { useUserStore } from '@/stores/user';
import DisplayModeSwitch from '@/views/documents/utils/DisplayModeSwitch.vue';

const { $gettext, $ngettext, $language } = useGlobalProperties();
const route = useRoute();
const router = useRouter();
const store = usePartnerOutingsStore();
const user = useUserStore();

// the selected areas as documents (the filter of the store keeps their ids), and the activities
const areas = ref<C2cDocument[]>([]);
const activities = ref<string[]>([]);

// what the page shows, as the lists of documents do (DocumentsView): the results, the map or both. On a phone the map is
// under the results when both are shown. Written in the URL (view=map), but for the default
const DISPLAY_MODES = ['result', 'both', 'map'];
const displayMode = ref('both');
const showMap = computed(() => ['both', 'map'].includes(displayMode.value));
const showResults = computed(() => ['result', 'both'].includes(displayMode.value));

const mapComponent = useTemplateRef<{ resize(): void }>('map');

// the outing under the pointer, in the list or on the map
const highlightedId = ref<string | null>(null);

// the track of the outing under the pointer, when the API stores one (loaded once)
const trackOuting = computed(
  () => store.items.find((item) => item.id === highlightedId.value && item.has_track) ?? null
);
const trackId = computed(() => trackOuting.value?.id ?? null);
const track = computed(() => (trackId.value ? (store.tracks[trackId.value] ?? null) : null));
watch(trackId, (id) => id && store.loadTrack(id));

// the map (C2cMap) filters the outings with its extent when asked to: it writes it in the link (bbox), which the page
// follows as its other filters. The extent the map opens at when it is shown again: the last one of the map
const initialExtent = ref<number[] | null>(null);

// the user changed the page: a request of the defaults still running does not apply to it any more
let pageEpoch = 0;
// the page is left: nothing of it writes the query of the next one
let mounted = true;

const located = computed(() => markersOf(store.visibleItems));
const withoutLocation = computed(() => located.value.withoutLocation);
const withoutLocationText = computed(() =>
  $ngettext('%{n} outing without location', '%{n} outings without location', withoutLocation.value)
);

function readDisplayMode() {
  const view = String(route.query[VIEW_URL_KEY] ?? '');
  displayMode.value = DISPLAY_MODES.includes(view) ? view : 'both';
}

function setDisplayMode(value: string) {
  pageEpoch++;
  displayMode.value = value;
  writeQuery();
  // the map was hidden or resized
  nextTick(() => mapComponent.value?.resize());
}

// the outings of a day are sorted from the centre of the map once the user moved it, else from the position the
// browser gives without asking, else from the Alps (the default of the store)
let centerMoved = false;
function onCenterChange(center: [number, number]) {
  centerMoved = true;
  store.center = center;
}

async function centerOnBrowser() {
  const position = await grantedPosition();
  if (position && mounted && !centerMoved) {
    store.center = position;
  }
}

// the query of the filters (a list can be shared), the display mode, and the layers of the map as it wrote them
function writeQuery() {
  const view = displayMode.value === 'both' ? undefined : displayMode.value;
  const mapSettings = Object.fromEntries(Object.entries(route.query).filter(([key]) => MAP_URL_KEYS.includes(key)));
  router.replace({ query: { ...mapSettings, ...store.toRouteQuery(), [VIEW_URL_KEY]: view } });
}

// a source that answered recently enough to be shown
const isHealthy = (source: PartnerSourceHealth) => ['ok', 'degraded'].includes(source.status);

// the name of a source, linked to its site, from the list of sources; the id when that did not load
function site(source: PartnerSourceHealth) {
  const info = store.sourceSites[source.source];
  return { name: info?.site_name ?? source.site_name ?? source.source, url: info?.site_url };
}

function removeArea(area: C2cDocument) {
  areas.value = areas.value.filter((a) => a.document_id !== area.document_id);
  return onFilter();
}

function reload() {
  return store.load($language?.current);
}

function loadMoreWeek() {
  return store.loadMoreWeek($language?.current);
}

// the areas of the query that the input does not hold yet; the id stands for the title of one that cannot be read
async function loadAreas() {
  const placeholder = (id: number) =>
    ({ document_id: id, type: 'a', locales: [{ lang: 'en', title: `#${id}` }] }) as C2cDocument;
  const held = new Set(areas.value.map((area) => area.document_id));
  const missing = store.filters.areas.filter((id) => !held.has(id));
  // at once: the areas no longer selected go, and a missing one shows by its id until its document arrives
  areas.value = store.filters.areas.map((id) => areas.value.find((area) => area.document_id === id) ?? placeholder(id));
  const loaded = await Promise.all(
    missing.map(async (id) => {
      try {
        return (await (c2c.area as DocumentService).get(id)).data as unknown as C2cDocument;
      } catch {
        return placeholder(id);
      }
    })
  );
  // the document replaces its placeholder, if the id is still selected
  areas.value = areas.value.map((area) => loaded.find((doc) => doc.document_id === area.document_id) ?? area);
}

// the page opened, and the default areas are not known yet
const starting = ref(true);

// the default areas of an anonymous visitor, as remembered in the browser
const rememberedAreas = ref<number[]>(readDefaultAreaIds());

const sameIds = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));

// the button of an anonymous visitor: remember the areas of the filter, or forget them
const rememberLabel = computed(() => {
  const current = areas.value.map((area) => area.document_id!);
  if (current.length && !sameIds(current, rememberedAreas.value)) {
    return $gettext('Use these areas by default');
  }
  return rememberedAreas.value.length && sameIds(current, rememberedAreas.value)
    ? $gettext('Forget my default areas')
    : null;
});

function toggleRemembered() {
  const current = areas.value.map((area) => area.document_id!);
  rememberedAreas.value = current.length && !sameIds(current, rememberedAreas.value) ? current : [];
  writeDefaultAreaIds(rememberedAreas.value);
}

const isSourceOn = (source: string) => !store.filters.sources.length || store.filters.sources.includes(source);
const siteName = (source: string) => store.sourceSites[source]?.site_name;

function toggleSource(source: string) {
  pageEpoch++;
  store.toggleSource(source);
  writeQuery();
  return reload();
}

// the conditions of the outings of c2c, under their line: the switch only when one of those loaded has some, off by
// default, the choice kept in the browser (no request: the API gives them with the outings)
const hasConditions = computed(() => store.visibleItems.some((outing) => outingConditions(outing) !== null));
const showConditions = ref(readShowConditions());
function setShowConditions(shown: boolean) {
  showConditions.value = shown;
  writeShowConditions(shown);
}

function setSteep(value: boolean) {
  pageEpoch++;
  store.filters = { ...store.filters, steep: value };
  writeQuery();
  return reload();
}

// the text filter works on the outings already loaded: no request
function setText(value: string) {
  pageEpoch++;
  store.filters = { ...store.filters, q: value.trim() };
  // the outings the text now shows are the ones seen by this visit
  // (not while the outings reload: the ones of the list are those of the previous filters, and hidden)
  if (!store.loading) {
    store.recordShown();
  }
  writeQuery();
}

// the new outings of a visit are not part of a link: this filter lives in the page
function toggleOnlyNew() {
  store.onlyNew = !store.onlyNew;
}

// the default areas apply to a link that names no area nor extent
async function defaultAreasOfLink() {
  if (route.query.a !== undefined || route.query.bbox !== undefined) {
    return null;
  }
  const defaults = await loadDefaultAreas(user.isLogged);
  return defaults.ids.length ? defaults : null;
}

function syncFromRoute(
  defaults: Awaited<ReturnType<typeof loadDefaultAreas>> | null = null,
  chosen: string[] | null = null
) {
  // before the defaults are written in the query: they keep the display mode of the link
  readDisplayMode();
  store.fromRouteQuery(route.query);
  if (defaults) {
    areas.value = defaults.documents;
    store.filters = { ...store.filters, areas: defaults.ids };
    writeQuery();
  }
  if (store.filters.bbox) {
    initialExtent.value = store.filters.bbox;
  }
  // chosen while the page was starting, and not searched yet: it stands over the link
  if (chosen) {
    store.filters = { ...store.filters, activities: chosen };
    writeQuery();
  }
  dropPendingActivities();
  activities.value = [...store.filters.activities];
  loadAreas();
  return reload();
}

// a filter changed: the query follows (a list can be shared), and the outings load again
function onFilter() {
  dropPendingActivities();
  pageEpoch++;
  store.filters = {
    areas: areas.value.map((area) => area.document_id!),
    activities: [...activities.value],
    bbox: store.filters.bbox,
    steep: store.filters.steep,
    sources: store.filters.sources,
    q: store.filters.q,
  };
  writeQuery();
  return reload();
}

// several activities are often chosen in a row: one request for them
let activitiesTimer: ReturnType<typeof setTimeout> | undefined;
function onActivities() {
  pageEpoch++;
  dropPendingActivities();
  activitiesTimer = setTimeout(onFilter, 300);
}

function dropPendingActivities() {
  clearTimeout(activitiesTimer);
  activitiesTimer = undefined;
}

// the back button, or a link: only when the query is not the one of the filters
watch(
  () => route.query,
  (query) => {
    readDisplayMode();
    const current = JSON.stringify(store.toRouteQuery());
    store.fromRouteQuery(query);
    if (JSON.stringify(store.toRouteQuery()) !== current) {
      syncFromRoute();
    }
  }
);

onMounted(async () => {
  mounted = true;
  store.startVisit();
  store.loadSources();
  centerOnBrowser();
  const epoch = pageEpoch;
  const defaults = await defaultAreasOfLink();
  starting.value = false;
  if (!mounted) {
    return;
  }
  // the visitor changed the page meanwhile: the query holds that change, so the defaults do not apply over it
  return syncFromRoute(epoch === pageEpoch ? defaults : null, activitiesTimer ? [...activities.value] : null);
});

onBeforeUnmount(() => {
  mounted = false;
  dropPendingActivities();
  store.leave();
  pageEpoch++;
});
</script>

<style scoped>
@import '@/assets/css/media.css';

/* The results and the map share what the header leaves of the window, as in the lists of documents (DocumentsView):
   from the tablet width the list scrolls in its column; on phones the page scrolls, and the map alone fills the window */

.header-section {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
}

.header-section .title {
  margin-bottom: 0;
}

/* the subtitle beside the title, under it when there is no room */
.title-with-subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.75rem;
}

.title-with-subtitle .title + .subtitle {
  margin: 0;
}

.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.5rem;
}

.header-item:not(:first-child) {
  margin-left: 0.75rem;
}

/* the lines of the filters, evenly spaced */
.filters {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.more-weeks {
  margin-top: var(--c2c-size-6);
}

.more-weeks .button {
  margin-top: var(--c2c-size-7);
}

.area-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.area-label {
  font-weight: 600;
}

.area-row .default-areas,
.area-row .selected-areas {
  margin-top: 0;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.text-filter {
  max-width: 16rem;
}

.source-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.source-chip {
  border: 0;
  padding: 0;
  background: none;
  cursor: pointer;
}

.source-chip.is-off {
  opacity: 0.4;
}

.outing-date-header {
  margin-top: var(--c2c-size-6);
  margin-bottom: var(--c2c-size-7);
  border-bottom: solid var(--c2c-color-base-c2c) 2px;
}

/* the first day right under the filters */
[data-test='day']:first-of-type .outing-date-header {
  margin-top: 0;
}

.empty {
  margin: var(--c2c-size-6) 0;
}

.without-location {
  color: var(--c2c-grey-light);
}

.dashboard-list > :nth-child(2n + 1) {
  background-color: var(--c2c-body-background-color);
}

.partner-outing-row.is-highlighted {
  background-color: var(--c2c-grey-lighter);
}

.sources > li {
  color: var(--c2c-grey-light);
}

@media screen and (--c2c-mobile) {
  /* the activities on the line of the title, the subtitle under it */
  .title-row {
    column-gap: 0.75rem;
  }

  .title-with-subtitle {
    flex-direction: column;
  }
}

@media screen and (--c2c-max-tablet) {
  .section.metaskirando {
    padding-left: 0.5rem;
    padding-right: 0.5rem;
  }

  .map-container {
    padding: 0;
  }

  .mobile-mode-map {
    margin-top: 0;

    .map-container {
      height: 100%;
    }
  }

  .mobile-mode-result,
  .mobile-mode-both {
    .map-container {
      /* a map does not like display none: hidden, without height */
      visibility: hidden;
      height: 0;
      min-height: 0;
      overflow: hidden;
    }
  }
}

@media screen and (--c2c-min-tablet) {
  .result-section {
    margin-top: 0;
    margin-bottom: 0;

    .documents-container {
      height: 100%;
      overflow: auto;
      padding-top: 0;
    }

    .map-container {
      min-height: 100%;
      padding-left: 0;
      padding-top: 0;
      padding-bottom: 0;
    }
  }
}
</style>
