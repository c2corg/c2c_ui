<template>
  <div class="section documents-view">
    <html-header :title="getDocumentTypeTitle(documentType)" />
    <div class="search-infos">
      <div class="header-section">
        <span>
          <span class="title is-3 is-ellipsed">
            {{ $filters.uppercaseFirstLetter(getDocumentTypeTitle(documentType)) }}
          </span>
          &nbsp;
          <br class="is-hidden-tablet" />
          <itinevert-page-selector
            :documents="filteredDocuments ?? undefined"
            :limit="limit"
            :offset="offset"
            @paginate="paginatePostNavitiaDocuments"
          />
        </span>
        <span class="is-pulled-right is-flex header-right" v-if="documentType != 'profile'">
          <span @click="toogleProperty('listMode')" class="header-item is-size-3 has-cursor-pointer is-hidden-mobile">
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
              :list-mode="Boolean(listMode)"
              :model-value="displayMode"
              @update:model-value="setProperty('displayMode', $event)"
            />

            <span class="is-size-3 is-hidden-tablet">
              <fa-icon
                :icon="displayMode === 'map' ? 'th' : 'map-marked-alt'"
                class="has-text-primary"
                @click="setProperty('displayMode', displayMode === 'map' ? 'both' : 'map')"
              />
            </span>
          </template>
        </span>
      </div>
      <query-items
        class="filter-section"
        :list-mode="Boolean(listMode)"
        :doc-type="documentType"
        :show-print-button="false"
      ></query-items>
    </div>
    <div
      class="columns result-section"
      :class="[
        'mobile-mode-' + displayMode,
        displayMode === 'map' ? 'fills-window' : 'fills-window-from-tablet',
        { 'query-has-tags': queryHasTags },
      ]"
    >
      <div
        v-if="showResults"
        class="column documents-container"
        :class="{
          'is-12': !showMap,
          'is-8 is-7-widescreen': showMap && listMode,
          'is-8 is-6-widescreen': showMap && !listMode,
        }"
      >
        <loading-notification :promise="promise" />

        <div v-if="filteredDocuments && !listMode" class="columns is-multiline is-variable is-1 cards-list">
          <div
            v-for="(document, index) in filteredDocuments.documents"
            :key="index"
            :class="{
              'is-full-mobile is-half-tablet': showMap,
              'is-full-mobile is-one-third-tablet is-one-quarter-widescreen': !showMap,
            }"
            class="column card-container"
            @mouseenter="highlightedDocument = document"
            @mouseleave="highlightedDocument = null"
          >
            <document-card :highlighted="highlightedDocument === document" :document="document" target="_blank" />
          </div>
        </div>

        <documents-table
          v-if="listMode"
          :documents="filteredDocuments ?? ({} as Documents)"
          :document-type="documentType"
          :highlighted-document="highlightedDocument ?? undefined"
          :open-in-new-tab="true"
          overlay-scope="itinevert"
          @highlight-document="highlightedDocument = $event"
          class="documents-table"
        />
      </div>
      <div v-if="showMap" class="column map-container">
        <lazy-map-view
          ref="map"
          :documents="documentsShownOnMap"
          :highlighted-document="highlightedDocument"
          :tracks-filters="overlayFilters.outing"
          :routes-filters="overlayFilters.route"
          :open-in-new-tab="true"
          @highlight-document="highlightedDocument = $event"
          show-filter-control
          show-center-on-geolocation
          show-recenter-on
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import DisplayModeSwitch from '../../views/documents/utils/DisplayModeSwitch.vue';

import ItinevertPageSelector from './ItinevertPageSelector.vue';

import type C2cMap from '@/components/map/C2cMap.vue';
import { searchOverlayFilters } from '@/components/map/density-overlays';
import { LazyMapView } from '@/components/map/lazy-map-view';
import itinevertService, { POLYGON_STYLE, type Query } from '@/js/apis/itinevert-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import QueryItems from '@/views/documents/utils/QueryItems.vue';

type Documents = { documents: C2cDocument[]; total: number };
type ResultPromise = { data: unknown; error: unknown; cancel: () => void };

// lazy (ag-grid is big): an async component, as Vue 3 no longer takes a plain function returning the import
const DocumentsTable = defineAsyncComponent(() => import('@/components/datatable/DocumentsTable.vue'));

// stored under the component name, as before: existing preferences are kept
const preferences = getPreferences('ItinevertResultView');

const props = defineProps({
  fields: {
    type: Array,
    default: () => [],
  },
  baseQuery: {
    type: Object,
    default: null,
  },
  documents: {
    type: Object as () => Documents | null,
    default: null,
  },
  documentType: {
    type: String,
    default: '',
  },
  // either the area geometry or the isochrone geometry
  polygonGeometry: {
    type: Object,
    default: null,
  },
  isochroneBbox: {
    type: String,
    default: '',
  },
});

const route = useRoute();

// the "Tracks" and "Routes" overlays of the map follow the filters of the results: the activities chosen in the form,
// unless changed
const overlayFilters = computed(() =>
  searchOverlayFilters(props.documentType, {
    ...(props.baseQuery?.act ? { act: props.baseQuery.act } : {}),
    ...route.query,
  })
);
const { $gettext } = useGlobalProperties();

const displayMode = ref('both');
const listMode = ref<boolean | null>(null);
const highlightedDocument = ref<C2cDocument | null>(null);
const filteredDocuments = ref<Documents | null>(null);
const filteredDocumentsBeforePagination = ref<Documents | null>(null);
const queryHasTags = ref(false);
const offset = ref(0);
const limit = ref(30);
const promise = ref<ResultPromise | Record<string, never>>({});
const map = useTemplateRef<InstanceType<typeof C2cMap>>('map');

const showMap = computed(() => ['both', 'map'].includes(displayMode.value));
const showResults = computed(() => ['result', 'both'].includes(displayMode.value));
const documentAreGeoLocalized = computed(
  () =>
    (constants.objectDefinitions as unknown as Record<string, { geoLocalized?: boolean }>)[props.documentType]
      .geoLocalized === true
);
const documentsShownOnMap = computed(() => {
  const mapDocuments: C2cDocument[] = [];
  if (props.polygonGeometry !== null) {
    // create an area document based on polygon geometry
    const areaDocument = {
      document_id: -1, // synthetic ID to avoid conflicts with real documents
      type: 'a',
      geometry: {
        version: 1,
        geom: JSON.stringify(props.polygonGeometry),
        geom_detail: JSON.stringify(props.polygonGeometry),
      },
      properties: {
        ...POLYGON_STYLE,
        nonInteractive: true,
      },
    };
    mapDocuments.push(areaDocument);
  }
  if (filteredDocuments.value) {
    return filteredDocuments.value?.documents?.concat(mapDocuments);
  } else {
    return props.documents?.documents?.concat(mapDocuments);
  }
});

// the display preferences: list or cards, map or not
const displayProperties = { listMode, displayMode } as const;
type DisplayProperty = keyof typeof displayProperties;

function setProperty(property: DisplayProperty, value: unknown) {
  (displayProperties[property] as { value: unknown }).value = value;
  preferences.set(`${props.documentType}.${property}`, value);
}

function toogleProperty(property: DisplayProperty) {
  setProperty(property, !displayProperties[property].value);
}

function getDocumentTypeTitle(documentType: string) {
  return $gettext(documentType + 's');
}

// when map container is resized (which happen when displayMode switchs between both and map),
// openLayer need an explicit resize
watch(displayMode, (newValue, oldValue) => {
  if ((newValue === 'map' && oldValue === 'both') || (newValue === 'both' && oldValue === 'map')) {
    nextTick(() => map.value?.resize());
  }
});

function paginatePostNavitiaDocuments(pagination: [number, number]) {
  offset.value = pagination[0];
  limit.value = pagination[1];
  // whenever a filter is applied, check if offset is < then total
  if (offset.value > filteredDocuments.value!.total) {
    offset.value = Math.max(filteredDocuments.value!.total - limit.value, 0);
  }

  // apply pagination
  filteredDocuments.value = {
    documents: filteredDocumentsBeforePagination.value!.documents.slice(offset.value, offset.value + limit.value),
    total: filteredDocuments.value!.total,
  };
}

function filterPostNavitiaDocuments(newQuery: Query) {
  const paginateDoc = () => {
    const filtered = filteredDocuments.value!;
    filtered.total = filtered.documents.length;

    filteredDocumentsBeforePagination.value = filtered;

    // whenever a filter is applied, check if offset is < then total
    if (offset.value > filtered.total) {
      offset.value = Math.max(filtered.total - limit.value, 0);
    }

    // apply pagination
    filteredDocuments.value = {
      documents: filtered.documents.slice(offset.value, offset.value + limit.value),
      total: filtered.total,
    };
  };

  let query = itinevertService.enhanceQuery(props.baseQuery, newQuery);
  if (props.isochroneBbox !== '' && !query.bbox) {
    query.bbox = props.isochroneBbox;
  }

  let needToQuery = false;
  // working with routes
  // the base query has activites choosen during form step
  // there is no need to query if no extra filters are set
  // extra filters being other filters (not act), or when you unselect a base activity
  // if you add more activites than base, we do not query still, since this will never show more documents than all post navitia documents
  if (props.baseQuery['act']) {
    if (Object.keys(newQuery).length === 1) {
      // no activities selected and no extra filters, so we display all documents
      needToQuery = false;
    } else if (Object.keys(newQuery).length > 2) {
      needToQuery = true;
    } else {
      const newQueryAct = (newQuery['act'] as string | undefined)?.split(',') ?? [];
      const baseQueryAct = (props.baseQuery['act'] as string | undefined)?.split(',') ?? [];

      // check if all new activites match base activities
      for (const activity of baseQueryAct) {
        if (!newQueryAct.includes(activity)) {
          needToQuery = true;
        }
      }
    }
  } else {
    // working with waypoints
    // the base query has no filters
    // there is no need to query if no extra filters are set
    needToQuery = Object.keys(newQuery).length !== 1; // (1 because documentType)
  }

  // if no need to query, we just display base documents
  if (!needToQuery) {
    // no filters set → display all documents
    filteredDocuments.value = {
      documents: props.documents!.documents,
      total: props.documents!.total,
    };
    paginateDoc();
    if (promise.value) {
      promise.value.cancel?.();
      promise.value.data = filteredDocuments.value;
    }
  } else {
    // Select API function based on document type
    const functionToFetch =
      props.documentType === 'route'
        ? itinevertService.getAllReachableRoutes
        : itinevertService.getAllReachableWaypoints;

    // get list of previous document IDs
    const oldIds = props.documents?.documents?.map((doc) => doc.document_id) ?? [];

    // reset filtered list
    filteredDocuments.value!.documents = [];

    // cancel ongoing promise
    promise.value?.cancel?.();

    // remove undefined values
    query = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined));

    // launch new API request
    const p = functionToFetch.call(itinevertService, query);

    // activate loader
    const loader: ResultPromise = {
      data: null,
      error: null,
      cancel: p.cancel,
    };
    promise.value = loader;

    p.then((data) => {
      // fill loader data (hides loader)
      promise.value.data = data;

      // filter only matching old IDs
      for (const item of data as C2cDocument[]) {
        if (oldIds.includes(item.document_id)) {
          filteredDocuments.value!.documents.push(item);
        }
      }

      paginateDoc();
    }).catch((err) => {
      promise.value.error = err;
    });
  }
}

watch(
  () => route.query,
  (newQuery) => filterPostNavitiaDocuments(newQuery)
);

onMounted(() => {
  // init filtered documents
  if (!props.documents) {
    filteredDocuments.value = { documents: [], total: 0 };
    filteredDocumentsBeforePagination.value = { documents: [], total: 0 };
    promise.value = { data: filteredDocuments.value, error: null, cancel: () => {} };
    return;
  }
  filteredDocumentsBeforePagination.value = {
    documents: props.documents.documents,
    total: props.documents.total,
  };
  filteredDocuments.value = {
    documents: props.documents.documents.slice(offset.value, offset.value + limit.value),
    total: props.documents.total,
  };
  promise.value = {
    data: filteredDocuments.value,
    error: null,
    cancel: () => {},
  };
});
</script>

<style scoped>
@import '@/assets/css/media.css';

/*
 * As the list of the documents (DocumentsView.vue): the results and the map take what the headers and the filters leave
 * of the window (.fills-window, App.vue), and the list scrolls in its container from the tablet width. On phones the
 * page scrolls, but the map alone fills the window.
 */

.header-section {
  padding-bottom: 1.5rem;
}

.header-right {
  align-items: center;
}

.header-item:not(:first-child) {
  margin-bottom: 0;
  margin-left: 0.75rem;
}

/* the page selector (ItinevertPageSelector.vue) hides its "per page" choice when the header is narrow. Until Chrome 129, Firefox 133
   and Safari 18.4, a container is also a stacking context: the header takes a level above the map (its controls go up
   to 4), else the map covers the menus of the header (near me, filters). Under the site notice (20, App.vue) */
.search-infos {
  container: documents-header / inline-size;
  position: relative;
  z-index: 10;
}

.filter-section {
  padding-bottom: 0.5rem;
  clear: both;
}

@media screen and (--c2c-max-tablet) {
  .search-infos {
    position: fixed;
    top: calc(var(--c2c-header-height) + var(--c2c-itinevert-header-height));
    left: 0;
    right: 0;
    /* under the site notice (20, App.vue) */
    z-index: 19;
    background-color: var(--c2c-body-background-color);
    padding-top: 0.5rem;
  }

  .result-section {
    padding-top: calc(var(--c2c-header-height) + var(--c2c-itinevert-header-height) + 3.75rem);
  }

  .documents-view {
    padding-top: 0.5rem;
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
  .result-section {
    margin-top: 0;
    margin-bottom: 0;

    .documents-container {
      height: 100%;
      overflow: auto;
      padding-top: 0;
      padding-bottom: 0;

      .cards-list {
        padding-top: 2px;
        height: 100%;
      }

      .documents-table {
        height: 100%;
      }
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
