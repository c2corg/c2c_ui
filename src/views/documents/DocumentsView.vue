<template>
  <div class="section documents-view">
    <html-header :title="getDocumentTypeTitle(documentType)" />
    <div class="search-infos">
      <!-- on a phone, the title of the list is in the top bar (MobileTopBar.vue) -->
      <div class="header-section" :class="{ 'is-phone': appSettings.isMobileShell }">
        <span>
          <template v-if="!appSettings.isMobileShell">
            <document-type-switch class="header-item">
              <template #default="{ title }">
                <span>
                  <span class="title is-3 is-ellipsed">{{ title }}</span>
                  <fa-icon icon="angle-down" aria-hidden="true" />
                </span>
              </template>
            </document-type-switch>
            &nbsp;
            <br class="is-hidden-tablet" />
          </template>
          <page-selector :key="documentType" :documents="documents" :hide-limit="appSettings.isMobileShell" />
        </span>
        <span class="is-pulled-right is-flex header-right" v-if="documentType != 'profile'">
          <span @click="setListMode(!listMode)" class="header-item is-size-3 has-cursor-pointer is-hidden-mobile">
            <fa-icon
              v-show="displayMode !== 'map'"
              icon="th-list"
              :class="listMode ? 'has-text-primary' : ''"
              :title="$gettext('List mode')"
            />
            <fa-icon
              v-show="displayMode !== 'map'"
              icon="th"
              :class="!listMode ? 'has-text-primary' : ''"
              :title="$gettext('Cards mode')"
            />
          </span>
          <template v-if="documentAreGeoLocalized">
            <display-mode-switch
              class="header-item is-hidden-mobile"
              :model-value="displayMode"
              @update:model-value="setDisplayMode"
            />

            <button
              type="button"
              class="button is-small header-item is-hidden-tablet"
              :title="displayMode === 'map' ? $gettext('Show results') : $gettext('Show the map')"
              :aria-label="displayMode === 'map' ? $gettext('Show results') : $gettext('Show the map')"
              @click="setDisplayMode(displayMode === 'map' ? 'both' : 'map')"
            >
              <fa-icon :icon="displayMode === 'map' ? 'th' : 'map-marked-alt'" class="has-text-primary" />
            </button>
          </template>

          <near-me-button v-if="documentAreGeoLocalized" class="header-item" />
          <print-button v-if="appSettings.isMobileShell" display="icon" class="header-item" />
        </span>
      </div>
      <itinevert-search-summary v-if="documentType === 'route'" :total="documents?.total" />

      <!-- the map is hidden in the list of a phone: its filter on the extent, when on, is told and removed here (C2cMap) -->
      <query-items
        class="filter-section"
        :list-mode="listMode"
        :total="documents?.total"
        sheets-on-phone
        @documents-load="onQueryDocumentsLoad"
      >
        <template #map-filter>
          <div v-if="documentAreGeoLocalized" id="map-filter-slot" class="map-filter-slot" />
        </template>
      </query-items>
      <hub-search-form v-if="documentType === 'route'" />
    </div>

    <div
      ref="resultSection"
      class="columns result-section"
      :class="[
        'mobile-mode-' + displayMode,
        displayMode === 'map' ? 'fills-window' : 'fills-window-from-tablet',
        { 'query-has-tags': queryHasTags, 'has-splitter': showSplitter, 'is-resizing': splitter.resizing.value },
      ]"
    >
      <div
        v-if="showResults"
        ref="documentsContainer"
        class="column documents-container"
        :class="{
          'is-12': !showMap,
          'is-8 is-7-widescreen': showMap && listMode,
          'is-8 is-6-widescreen': showMap && !listMode,
          'has-custom-width': hasCustomWidth,
        }"
        :style="hasCustomWidth ? { '--results-width': `${splitter.width.value}%` } : undefined"
      >
        <template v-if="showSkeletons">
          <p class="is-sr-only" role="status">{{ $gettext('Loading...') }}</p>
          <div class="columns is-multiline is-variable is-1 cards-list">
            <div v-for="n in 6" :key="n" class="column card-container" :class="cardColumnClass">
              <skeleton-card :image="false" />
            </div>
          </div>
        </template>
        <loading-notification v-else :promise="promise" />

        <image-cards
          v-if="documents && !listMode && documentType === 'image'"
          :documents="documents"
          class="documents-image-cards"
        />

        <div
          v-if="documents && !listMode && documentType !== 'image'"
          class="columns is-multiline is-variable is-1 cards-list"
        >
          <div
            v-for="(document, index) in documents.documents"
            :key="index"
            :class="cardColumnClass"
            class="column card-container"
            @mouseenter="highlightedDocument = document"
            @mouseleave="highlightedDocument = undefined"
          >
            <document-card :highlighted="highlightedDocument === document" :document="document" />
          </div>
        </div>

        <documents-table
          v-if="listMode"
          :documents="documents ? documents : {}"
          :document-type="documentType"
          :highlighted-document="highlightedDocument"
          @highlight-document="highlightedDocument = $event"
          class="documents-table"
        />

        <page-navigation v-if="documents" :documents="documents" class="documents-navigation" />
      </div>
      <div
        v-if="showSplitter"
        class="results-splitter"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="$gettext('Resize the map')"
        :aria-valuenow="splitter.valueNow.value"
        :aria-valuemin="MIN_RESULTS_WIDTH"
        :aria-valuemax="MAX_RESULTS_WIDTH"
        :title="$gettext('Drag to resize the map, double-click to reset')"
        @pointerdown="splitter.onPointerDown"
        @keydown="splitter.onKeydown"
        @dblclick="splitter.reset"
      />
      <div v-if="showMap" class="column map-container">
        <lazy-map-view
          ref="mapInstance"
          :documents="documentsShownOnMap"
          :highlighted-document="highlightedDocument"
          :tracks-filters="overlayFilters.outing"
          :routes-filters="overlayFilters.route"
          :overlay-scope="listOverlayScope(documentType)"
          :snow-overlays="snowOverlays"
          airspaces-overlay
          sync-url
          @highlight-document="highlightedDocument = $event ?? undefined"
          :show-filter-control="showResults"
          :filter-control-target="$screen.isMobile ? '#map-filter-slot' : ''"
          :force-filter="!showResults"
          show-center-on-geolocation
          show-recenter-on
          show3d
        />
        <button
          v-if="$screen.isMobile && !showResults && documents"
          type="button"
          class="button is-primary is-rounded map-results-button"
          @click="setDisplayMode('both')"
        >
          {{ $gettext('Show results') }} ({{ documents.total }})
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import DisplayModeSwitch from './utils/DisplayModeSwitch.vue';
import DocumentTypeSwitch from './utils/DocumentTypeSwitch.vue';
import ImageCards from './utils/ImageCards.vue';
import NearMeButton from './utils/NearMeButton.vue';
import PageNavigation from './utils/PageNavigation.vue';
import PageSelector from './utils/PageSelector.vue';
import PrintButton from './utils/PrintButton.vue';
import QueryItems from './utils/QueryItems.vue';
import { normalizedPageQuery } from './utils/page-query';
import { MAX_RESULTS_WIDTH, MIN_RESULTS_WIDTH, useResultsSplitter } from './utils/results-splitter';

import SkeletonCard from '@/components/cards/SkeletonCard.vue';
import HubSearchForm from '@/components/itinevert/HubSearchForm.vue';
import ItinevertSearchSummary from '@/components/itinevert/ItinevertSearchSummary.vue';
import type C2cMap from '@/components/map/C2cMap.vue';
import { searchOverlayFilters } from '@/components/map/density-overlays';
import { LazyMapView } from '@/components/map/lazy-map-view';
import { VIEW_URL_KEY, withoutDisplaySettings } from '@/components/map/map-url-keys';
import { listOverlayScope } from '@/components/map/waypoints-overlay';
import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { ensureItinevertSearch, resetItinevertSearch, useItinevertSearch } from '@/js/composables/itinevert-search';
import { usePullRefresh } from '@/js/composables/pull-refresh';
import constants from '@/js/constants';
import bus from '@/js/event-bus';
import { checkDocuments, checkExtent } from '@/js/itinevert-journey';
import { ITINEVERT_POSITION_QUERY_KEY, ITINEVERT_QUERY_KEY, parseQueryValue } from '@/js/itinevert-search';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { hasWinterActivity } from '@/js/winter-activities';
import { useAppSettingsStore } from '@/stores/app-settings';

// lazy (ag-grid is big): an async component, as Vue 3 no longer takes a plain function returning the import
const DocumentsTable = defineAsyncComponent(() => import('@/components/datatable/DocumentsTable.vue'));

// stored under the component name, as before: existing preferences are kept
const preferences = getPreferences('DocumentsView');

const route = useRoute();
const router = useRouter();
const appSettings = useAppSettingsStore();
const { $gettext, $screen } = useGlobalProperties();

// the map component: OpenLayers needs an explicit resize when its container changes
const mapInstance = useTemplateRef<InstanceType<typeof C2cMap>>('mapInstance');
// the list scrolls in its own container on large screens, which the router knows nothing about
const documentsContainer = useTemplateRef<HTMLElement>('documentsContainer');

const promise = ref<ApiData | { data?: undefined; error?: undefined }>({});
const displayMode = ref('both');
const listMode = ref(false);
const highlightedDocument = ref<C2cDocument>();
const filteredWaypoints = ref<C2cDocument[]>([]);
const queryHasTags = ref(false);

const showMap = computed(() => ['both', 'map'].includes(displayMode.value));
const showResults = computed(() => ['result', 'both'].includes(displayMode.value));

// on desktop, the results and the map share the width as the user drags it, one width for the list and one for the
// cards, for all the document types
const resultSection = useTemplateRef<HTMLElement>('resultSection');
const splitter = useResultsSplitter({
  preferences,
  key: computed(() => (listMode.value ? 'resultsListWidth' : 'resultsGridWidth')),
  row: resultSection,
  results: documentsContainer,
  onResize: () => mapInstance.value?.resize(),
});
const showSplitter = computed(() => showResults.value && showMap.value && !$screen.isMobile && !$screen.isTablet);
const hasCustomWidth = computed(() => showSplitter.value && splitter.width.value !== undefined);
// narrowed results: one card per row instead of two (the default widths always fit two)
const CARDS_SINGLE_COLUMN_BELOW = 640;
const cardsSingleColumn = computed(
  () => hasCustomWidth.value && (splitter.pixelWidth.value ?? Infinity) < CARDS_SINGLE_COLUMN_BELOW
);
// the width of a card, with or without the map beside
const cardColumnClass = computed(() => ({
  'is-full': showMap.value && cardsSingleColumn.value,
  'is-full-mobile is-half-tablet': showMap.value && !cardsSingleColumn.value,
  'is-full-mobile is-one-third-tablet is-one-quarter-widescreen': !showMap.value,
}));
const documents = computed(() => promise.value.data);
// grey cards while the documents load; the images have no card shape, the list has its table
const showSkeletons = computed(
  () => !promise.value.data && !promise.value.error && !listMode.value && documentType.value !== 'image'
);
const documentType = computed(() => String(route.name).slice(0, -1));
const documentAreGeoLocalized = computed(() => constants.objectDefinitions[documentType.value].geoLocalized === true);

// the search filters: the query of the page, but for how it is shown (the view, the settings of the map)
const searchQuery = computed(() => withoutDisplaySettings(route.query));
// the page the results are those of: how they are shown does not change them
const searchKey = computed(() => JSON.stringify([route.path, searchQuery.value, route.hash]));

// the avalanches, the bulletins and the ski routes: for a list filtered on an activity of winter
const snowOverlays = computed(() => hasWinterActivity(String(route.query.act ?? '').split(',')));
// the "Tracks" and "Routes" overlays of the map follow the search
const overlayFilters = computed(() => searchOverlayFilters(documentType.value, route.query));

// the documents of the last search that came, which the map keeps showing while the next one loads: it does not blink at
// each search (each move of the map, with the filter on its extent). A search is a new request, its data empty until
// the response: the results below show their loading state, not the map. The data of a search replaced is not looked at
// (the stale responses are ignored), and the documents of another type are not those of the map
const lastMapSearch = ref<{ type: string; documents: C2cDocument[] }>();
watch(
  () => [promise.value.data, promise.value.error] as const,
  ([data, error]) => {
    if (data) lastMapSearch.value = { type: documentType.value, documents: data.documents };
    // a failed search: the map does not keep showing what the results no longer are
    else if (error) lastMapSearch.value = undefined;
  },
  { immediate: true }
);
const mapSearchDocuments = computed(() =>
  lastMapSearch.value?.type === documentType.value ? lastMapSearch.value.documents : []
);

// the journey of the route checked last (Itinévert): its lines, and the times where they are taken
const { shownCheck, mapRequest } = useItinevertSearch();
const journeyDocuments = computed(() =>
  documentType.value === 'route' ? (checkDocuments(shownCheck.value) as C2cDocument[]) : []
);

const documentsShownOnMap = computed(() =>
  filteredWaypoints.value.concat(mapSearchDocuments.value, journeyDocuments.value)
);

/** The map fitted to the journey shown, once drawn; the map loaded after (asked on a phone): once it is there */
let journeyFitPending = false;
async function fitToJourney() {
  const extent = checkExtent(shownCheck.value);
  if (!extent) {
    return;
  }
  await nextTick();
  if (!mapInstance.value) {
    journeyFitPending = true;
    return;
  }
  journeyFitPending = false;
  // clear of the controls at the top left; the times are written right of their points
  mapInstance.value.fitLonLat(extent, { top: 90, right: 170, bottom: 40, left: 60 });
}
watch(mapInstance, (instance) => {
  if (instance && journeyFitPending) {
    void fitToJourney();
  }
});
// a journey found: shown at once on the map beside the list
watch(shownCheck, (check) => {
  if (check && showMap.value) {
    void fitToJourney();
  }
});
// asked from the card of the route ("See on the map"): the map shown, on a phone in place of the list
watch(mapRequest, async () => {
  if ($screen.isMobile && displayMode.value !== 'map') {
    await setDisplayMode('map');
  }
  void fitToJourney();
});

usePullRefresh(() => {
  load();
  return promise.value;
});

// what the list shows: what its URL says (a shared link, back), else the preference of this document type. The
// documents without a location only have their results
const DISPLAY_MODES = ['result', 'both', 'map'];
function readDisplayMode() {
  const fromUrl = String(route.query[VIEW_URL_KEY] ?? '');
  if (!documentAreGeoLocalized.value) {
    displayMode.value = 'result';
  } else if (DISPLAY_MODES.includes(fromUrl)) {
    displayMode.value = fromUrl;
  } else {
    displayMode.value = preferences.get(documentType.value + '.displayMode', 'both') as string;
  }
}

function load() {
  readDisplayMode();
  listMode.value = preferences.get(documentType.value + '.listMode', false) as boolean;

  if (route.hash) {
    // keep compatible with v6 AngularJs hacks...
    router.replace(route.fullPath.replace('#', '?'));
    // the route watcher will call load
    return;
  }

  // offset in the middle of a page (old link...): go to the page it belongs to before loading anything
  const pageQuery = normalizedPageQuery(route, null);
  if (pageQuery) {
    router.replace(pageQuery);
    // the route watcher will call load
    return;
  }

  const requested = searchKey.value;
  const service = (c2c as unknown as Record<string, DocumentService>)[documentType.value];
  // the query of this load: a search started meanwhile has its own, and its search is not computed yet
  const query = searchQuery.value;
  const getAll = () => service.getAll(query);
  type ListResponse = NonNullable<ReturnType<typeof getAll>['response']>;

  // the routes reachable by public transport (itv=): the listing reads their search, computed first (up to half a
  // minute the first time), whose wait and errors are those of the listing. Without one, the shared search is cleared
  const itinevert = documentType.value === 'route' ? ensureItinevertSearch(route.query) : null;
  const withSearch = documentType.value === 'route' && parseQueryValue(route.query[ITINEVERT_QUERY_KEY]) !== null;

  promise.value = (
    withSearch && itinevert
      ? new ApiData(
          itinevert.then(() => new Promise<ListResponse>((resolve, reject) => getAll().then(resolve, reject)))
        )
      : getAll()
  ).then((response) => {
    // past the last page, which happens when the map is moved to a sparser area: show the last page instead
    const lastPageQuery = normalizedPageQuery(route, response.data.total);
    if (lastPageQuery && searchKey.value === requested) {
      router.replace(lastPageQuery);
      // the route watcher will call load
      return;
    }

    // the list has its height: back from a document, the router can restore the scroll position
    bus.emit('trigger-scroll');
  });
}

// as soon as another page is asked for, not once its results are loaded
function scrollResultsToTop() {
  if (documentsContainer.value) {
    documentsContainer.value.scrollTop = 0;
  }
}

// the display preferences, per document type
function setListMode(value: boolean) {
  listMode.value = value;
  preferences.set(`${documentType.value}.listMode`, value);
}

// kept for this document type, and in the URL of the list to share it (the page is the same: replaced, not added to the
// history), but for the default view
// the view is in the URL before the map is told the results are hidden or shown: the bbox it then writes in the URL
// (the filter forced or released) starts from the query with the new view, which it would otherwise undo
async function setDisplayMode(value: string) {
  preferences.set(`${documentType.value}.displayMode`, value);
  const view = value === 'both' ? undefined : value;
  if (view !== route.query[VIEW_URL_KEY]) await router.replace({ query: { ...route.query, [VIEW_URL_KEY]: view } });
  displayMode.value = value;
}

function getDocumentTypeTitle(documentType: string) {
  return $gettext(documentType + 's');
}

// when map container is resized (which happen when displayMode switchs between both and map),
// openLayer need an explicit resize
function updateMapSize(newValue: string, oldValue: string) {
  if ((newValue === 'map' && oldValue === 'both') || (newValue === 'both' && oldValue === 'map')) {
    nextTick(() => mapInstance.value?.resize());
  }
}

function onQueryDocumentsLoad(documents: C2cDocument[]) {
  queryHasTags.value = documents.length > 0;
  filteredWaypoints.value = documents.filter((document) => document.type === 'w');

  // do not display waypoints associated
  filteredWaypoints.value.forEach((document) => delete document.associations);
}

watch(searchKey, load, { immediate: true });
// only the address of the search changed (back or forward): its checks are those of the new one, the listing is the same
// (the address is no search filter of the API)
watch(
  () => route.query[ITINEVERT_POSITION_QUERY_KEY],
  () => {
    if (documentType.value === 'route') {
      void ensureItinevertSearch(route.query);
    }
  }
);
// the times of the search are not those of the routes shown after it
onUnmounted(resetItinevertSearch);
watch(displayMode, updateMapSize);
watch(() => route.query[VIEW_URL_KEY], readDisplayMode);
watch(() => [route.query.offset, route.query.limit], scrollResultsToTop);
</script>

<style scoped>
@import '@/assets/css/media.css';

/*
 * The results and the map take what the header and the filters leave of the window (.fills-window, App.vue), whatever
 * their height (the filters can wrap on two lines, the text size of the app settings): from the tablet width, the list
 * scrolls in its container and the pagination stays below it. On phones the page scrolls under the search bars, which
 * stick on top, but the map alone fills the window.
 */

.header-section {
  padding-bottom: 1.5rem;
}

.header-right {
  align-items: center;
}

/* one line, its buttons for a finger */
.header-section.is-phone {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .header-item:not(:first-child) {
    margin-left: 0.35rem;
  }

  :deep(.button) {
    height: 2.25rem;
    min-width: 2.25rem;
    font-size: 0.9rem;
  }
}

/* over the map, under what opens on it */
.map-results-button {
  position: absolute;
  bottom: 1rem;
  left: 50%;
  z-index: 1;
  transform: translateX(-50%);
  box-shadow: var(--c2c-floating-shadow);
}

.map-container:has(.map-document-sheet) .map-results-button {
  display: none;
}

.header-item:not(:first-child) {
  margin-bottom: 0;
  margin-left: 0.75rem;
}

/* the page selector (PageSelector.vue) hides its "per page" choice when the header is narrow. Until Chrome 129, Firefox 133
   and Safari 18.4, a container is also a stacking context: the header takes a level above the map (its controls go up
   to 4), else the map covers the menus of the header (near me, filters). Under the site notice (20, App.vue) */
.search-infos {
  container: documents-header / inline-size;
  position: relative;
  z-index: 10;
}

/* inline, on the line of the filters: it wraps with them. Hidden while nothing is teleported into it (the map is not shown) */
.map-filter-slot {
  display: inline-block;
  max-width: 100%;
}

.map-filter-slot:empty {
  display: none;
}

.filter-section {
  padding-bottom: 0.5rem;
  clear: both;
}

@media screen and (--c2c-max-tablet) {
  /* sticky, not fixed: a fixed bar would hide the top of the ad, which is in the flow above the page. Above the results,
     under the site notice (20, App.vue), else it hides the notice and its close button */
  .search-infos {
    position: sticky;
    top: var(--c2c-header-height);
    z-index: 19;
    background-color: var(--c2c-body-background-color);
    padding-top: 0.5rem;
  }

  .documents-view {
    padding-top: 0;
    padding-left: 0;
    padding-right: 0;
    padding-bottom: 0;
  }

  .filter-section,
  .header-section {
    padding-left: 0.5rem;
    padding-right: 0.5rem;
    padding-bottom: 0.5rem;
  }

  .header-right {
    line-height: 1em;
  }

  .map-container {
    position: relative;
    padding: 0;
  }

  .mobile-mode-map {
    margin-top: 0;
    .map-container {
      height: 100%;
    }

    .documents-container {
      display: none;
    }
  }

  .mobile-mode-result,
  .mobile-mode-both {
    .map-container {
      /* map does not like to be in a display none: hidden and without height, so that it leaves no blank page under the list */
      visibility: hidden;
      height: 0;
      overflow: hidden;
    }
  }
}

@media screen and (--c2c-min-tablet) {
  .search-infos {
    flex: 0 0 auto;
  }

  .result-section {
    margin-top: 0;
    margin-bottom: 0;

    .documents-container {
      height: 100%;
      overflow: auto;
      display: flex;
      flex-direction: column;
      padding-top: 0;
      padding-bottom: 0;

      .cards-list {
        padding-top: 2px;
      }

      .cards-list,
      .documents-image-cards {
        flex: 0 0 auto;
      }

      /* the table scrolls by itself: it takes the room left by the navigation */
      .documents-table {
        flex: 1 1 0;
        min-height: 0;
      }

      .documents-navigation {
        flex: 0 0 auto;
      }
    }

    .map-container {
      min-height: 100%;
      padding-left: 0;
      padding-top: 0;
      padding-bottom: 0;
    }

    /* the splitter takes most of the gutter between the results and the map: by default, the widths do not change */
    &.has-splitter .documents-container {
      padding-right: 0.25rem;
    }

    .documents-container.has-custom-width {
      flex: none;
      width: var(--results-width);
      /* one card, or a few columns of the table, whatever the width of the screen the width was chosen on */
      min-width: 20rem;
    }

    .results-splitter {
      flex: 0 0 0.5rem;
      position: relative;
      cursor: col-resize;
      touch-action: none;

      &::after {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(50% - 1px);
        width: 2px;
        border-radius: 1px;
        background-color: var(--c2c-grey-lighter);
        transition: background-color 0.15s;
      }

      &:hover::after,
      &:focus-visible::after {
        background-color: var(--c2c-primary);
      }
    }

    &.is-resizing {
      cursor: col-resize;
      user-select: none;

      .results-splitter::after {
        background-color: var(--c2c-primary);
      }
    }
  }
}
</style>
