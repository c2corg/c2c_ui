<template>
  <!-- on a phone: one line of buttons, each opens its filters in a sheet -->
  <div v-if="inSheets" class="query-items">
    <div class="phone-filters">
      <button
        v-for="category of categorizedFields"
        :key="category.name"
        type="button"
        class="button phone-filter"
        aria-haspopup="dialog"
        @click="sheet = category.name"
      >
        {{ $filters.uppercaseFirstLetter($gettext(category.name)) }}
        <span v-if="category.activeCount" class="phone-filter-count">{{ category.activeCount }}</span>
      </button>
      <button
        v-if="associations.length"
        type="button"
        class="button phone-filter"
        aria-haspopup="dialog"
        :aria-label="$gettext('Multi-criteria search')"
        @click="sheet = MULTI_SEARCH"
      >
        <fa-icon icon="search" />
        <span v-if="tags.length" class="phone-filter-count">{{ tags.length }}</span>
      </button>
      <button
        v-if="isSortable"
        type="button"
        class="button phone-filter"
        :class="{ 'is-sorted': $route.query.sort }"
        aria-haspopup="dialog"
        :aria-label="$gettext('Sort by')"
        @click="sheet = SORT"
      >
        <fa-icon :icon="['miscs', 'sort']" />
      </button>
    </div>
    <slot name="map-filter" />

    <bottom-sheet :open="sheet !== null" :title="sheetTitle" @close="sheet = null">
      <template v-if="sheetCategory">
        <load-user-preferences-button v-if="sheetCategory.name === 'General'" class="mb-4" />
        <!-- the filters depend on the activities, or on the type of the waypoints: chosen here too -->
        <template v-else-if="typeField && (sheetCategory.name === 'ratings' || !sheetCategory.fields.length)">
          <p v-if="!sheetCategory.fields.length" class="mb-3">
            {{
              documentType === 'waypoint'
                ? $gettext('Select a waypoint type to see its filters')
                : $gettext('Select an activity to see its filters')
            }}
          </p>
          <query-item :field="typeField" class="sheet-item" />
        </template>
        <query-item
          v-for="field of sheetCategory.fields"
          :key="field.name"
          :field="field"
          class="sheet-item"
          :class="{ 'is-filtering': $route.query[field.url!] !== undefined }"
        />
      </template>
      <template v-else-if="sheet === MULTI_SEARCH">
        <association-query-item class="sheet-search mb-4" :document-types="associations" @add="addTag" />
        <query-tags :documents="tags" @remove="removeTag" />
      </template>
      <query-sort-options v-else-if="sheet === SORT" />

      <template #footer>
        <button type="button" class="button" :disabled="!sheetIsFiltering" @click="resetSheet">
          {{ $gettext('Reset') }}
        </button>
        <button type="button" class="button is-primary" @click="sheet = null">
          {{ $gettext('Show results') }}<template v-if="total !== undefined"> ({{ total }})</template>
        </button>
      </template>
    </bottom-sheet>
  </div>

  <div v-else class="query-items">
    <div class="query-items-filters">
      <query-item
        v-if="fields.title"
        :field="fields.title"
        class="title-input is-hidden-mobile query-item-component"
        hide-label
      />

      <activity-query-item
        v-if="fields.activities?.url"
        :key="documentType"
        :field="fields.activities"
        class="query-item-component"
      />

      <!-- the activities and the areas of the user: next to the filters they set -->
      <load-user-preferences-button class="is-hidden-mobile query-item-component" />

      <dropdown-button
        v-for="category of categorizedFields"
        :key="category.name"
        class="query-item-component"
        :disabled="category.fields.length === 0"
      >
        <template #button>
          <span class="button is-size-7-mobile" :disabled="category.fields.length === 0 || null">
            <fa-icon :icon="categoryIcon[category.name]" />
            <span class="is-hidden-mobile">
              <!-- $gettext('General') -->
              <!-- $gettext('ratings') -->
              <!-- $gettext('Terrain') -->
              &nbsp;{{ $gettext(category.name) }}
            </span>
            <span v-if="category.activeCount != 0"> &nbsp;({{ category.activeCount }}) </span>
            <span>&nbsp;</span>
            <fa-icon icon="angle-down" aria-hidden="true" />
          </span>
        </template>

        <div class="sub-query-items" :class="{ 'is-wide': category.fields.length > WIDE_MENU_FIELDS }">
          <query-item
            v-for="field of category.fields"
            :key="field.name"
            :field="field"
            class="dropdown-item"
            :class="field.name === 'title' ? 'is-hidden-tablet' : ''"
          />
        </div>
      </dropdown-button>
      <!-- only the lists with association filters have one: else its menu would open empty -->
      <dropdown-button
        v-if="associations.length !== 0"
        key="multi-search"
        class="query-item-component is-hidden-tablet"
      >
        <template #button>
          <span class="button is-size-7-mobile">
            <fa-icon :icon="categoryIcon['MultiSearch']" />
            <span>&nbsp;</span>
            <fa-icon icon="angle-down" aria-hidden="true" />
          </span>
        </template>
        <div class="sub-query-items">
          <association-query-item class="dropdown-item" :document-types="associations" @add="addTag" />
          <div class="query-items-tags dropdown-item">
            <query-tags :documents="tags" @remove="removeTag"></query-tags>
          </div>
        </div>
      </dropdown-button>

      <query-sort-dropdown v-if="isSortable" class="query-item-component" />

      <!-- the page can put a control on this line, after the filters (the map's switch on a phone, DocumentsView.vue) -->
      <slot name="map-filter" />

      <association-query-item
        class="query-item-component is-hidden-mobile"
        :document-types="associations"
        @add="addTag"
      />
      <div class="is-hidden-mobile" style="display: inline">
        <export-csv-button v-if="listMode" class="is-small-mobile query-item-component"></export-csv-button>
        <print-button v-show="showPrintButton" class="query-item-component" />
        <div class="query-items-tags is-inline-block">
          <query-tags :documents="tags" @remove="removeTag"></query-tags>
        </div>
      </div>
      <dropdown-button ref="moreMenu" class="is-hidden-tablet is-pulled-right">
        <template #button>
          <span class="button is-white is-size-7-mobile">
            <fa-icon icon="ellipsis-vertical" />
          </span>
        </template>
        <!-- the menu closes once an action is chosen -->
        <div class="dropdown-items is-flex is-flex-direction-column" @click="moreMenu!.isActive = false">
          <load-user-preferences-button display="dropdown" />
          <print-button display="dropdown" v-show="showPrintButton" />
        </div>
      </dropdown-button>
    </div>
  </div>
</template>

<script lang="ts">
// a document of the association filters, loaded once for all the lists (<script setup> runs per instance)
type CachedDocument = { document_id: number; type?: string; loading: boolean; [property: string]: unknown };
const documentsCache: Record<string, CachedDocument> = {};
</script>

<script setup lang="ts">
import { computed, reactive, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';

import ActivityQueryItem from './ActivityQueryItem.vue';
import AssociationQueryItem from './AssociationQueryItem.vue';
import ExportCsvButton from './ExportCsvButton.vue';
import LoadUserPreferencesButton from './LoadUserPreferencesButton.vue';
import PrintButton from './PrintButton.vue';
import QueryItem from './QueryItem.vue';
import QuerySortDropdown from './QuerySortDropdown.vue';
import QuerySortOptions from './QuerySortOptions.vue';
import QueryTags from './QueryTags.vue';

import BottomSheet from '@/components/bottom-sheet/BottomSheet.vue';
import { withoutDisplaySettings } from '@/components/map/map-url-keys';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useUrlFilters } from '@/js/composables/url-filters';
import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { uppercaseFirstLetter } from '@/js/vue-plugins/filters';
import { useAppSettingsStore } from '@/stores/app-settings';

// the fields of each document type, per category
const fieldsByCategory: Record<string, Record<string, string[]>> = {
  area: constants.categorizedFieldsDefault,
  article: constants.categorizedFieldsDefault,
  book: constants.categorizedFieldsDefault,
  image: constants.categorizedFieldsDefault,
  map: constants.categorizedFieldsDefault,
  outing: constants.categorizedFieldsDefault,
  profile: constants.categorizedFieldsDefault,
  route: constants.categorizedFieldsDefault,
  waypoint: constants.categorizedFieldsDefault,
  xreport: constants.categorizedFieldsDefault,
};

const categoryIcon: Record<string, string | string[]> = {
  General: 'filter',
  MultiSearch: 'search',
  Terrain: ['waypoint', 'summit'],
  ratings: 'tachometer-alt',
};

// a longer menu has two columns, else it goes under the bottom of the window, where the list does not scroll
const WIDE_MENU_FIELDS = 6;

const props = defineProps({
  listMode: {
    type: Boolean,
    default: false,
  },
  showPrintButton: {
    type: Boolean,
    default: true,
  },
  // on a phone, the filters open in sheets from the bottom of the screen
  sheetsOnPhone: {
    type: Boolean,
    default: false,
  },
  // the number of results, once known
  total: {
    type: Number,
    default: undefined,
  },
});

const emit = defineEmits(['documents-load']);

// the "more" menu of mobile, closed once one of its actions is chosen
const moreMenu = useTemplateRef<{ isActive: boolean }>('moreMenu');

const route = useRoute();
const router = useRouter();
const { $documentUtils, $gettext } = useGlobalProperties();
const { documentType, fields, fieldIsVisible } = useUrlFilters();

const tags = ref<CachedDocument[]>([]);

const associations = computed(() => {
  if (documentType.value === 'outing') {
    return ['area', 'route', 'waypoint', 'profile', 'article'];
  }

  if (documentType.value === 'route') {
    return ['area', 'waypoint'];
  }

  if (documentType.value === 'waypoint') {
    return ['area'];
  }

  return [];
});

const categorizedFields = computed(() => {
  const result = [];

  for (const category of Object.keys(fieldsByCategory[documentType.value])) {
    const temp = {
      name: category,
      // the keys of all its filters in the URL, also those of the filters hidden without their activity
      keys: [] as string[],
      activeCount: 0,
      fields: [] as (typeof fields.value)[string][],
    };

    let addCategory = false;

    // the activities have their own button on the line of the filters
    for (const name of fieldsByCategory[documentType.value][category].filter((name) => name !== 'activities')) {
      const field = fields.value[name];
      if (field !== undefined && field.url) {
        addCategory = true;
        temp.keys.push(field.url);

        const active = route.query[field.url] !== undefined;
        if (active) {
          temp.activeCount += 1;
        }

        // set before a type was chosen: still shown, to be able to remove it
        if (fieldIsVisible(field) || (active && field.visibleWithoutType)) {
          temp.fields.push(field);
        }
      }
    }

    if (addCategory) {
      result.push(temp);
    }
  }

  return result;
});

const isSortable = computed(() => ['waypoint', 'route', 'image', 'outing'].includes(documentType.value));

// --- the sheets of the phone: a category of filters, the multi-criteria search or the sort

const MULTI_SEARCH = 'MultiSearch';
const SORT = 'Sort';

const appSettings = useAppSettingsStore();
const inSheets = computed(() => props.sheetsOnPhone && appSettings.isMobileShell);
const sheet = ref<string | null>(null);
// a phone turned on its side, or a list of another type: the sheet is not there any more
watch([inSheets, documentType], () => (sheet.value = null));

const sheetCategory = computed(() => categorizedFields.value.find((category) => category.name === sheet.value));
const sheetTitle = computed(() => {
  if (sheet.value === MULTI_SEARCH) return $gettext('Multi-criteria search');
  if (sheet.value === SORT) return $gettext('Sort by');
  return sheet.value ? uppercaseFirstLetter($gettext(sheet.value)) : '';
});
// the field most filters depend on
const typeField = computed(() => fields.value[documentType.value === 'waypoint' ? 'waypoint_type' : 'activities']);

// what the sheet sets in the URL
const sheetKeys = computed<string[]>(() => {
  if (sheet.value === MULTI_SEARCH) return associations.value.map((type) => constants.objectDefinitions[type].letter);
  if (sheet.value === SORT) return ['sort'];
  return sheetCategory.value?.keys ?? [];
});
const sheetIsFiltering = computed(() => sheetKeys.value.some((key) => route.query[key] !== undefined));

function resetSheet() {
  const query: LocationQueryRaw = { ...route.query, offset: undefined };
  for (const key of sheetKeys.value) query[key] = undefined;
  router.push({ query });
}

function getUrlValue(documentType: string) {
  const key = constants.objectDefinitions[documentType].letter;

  return route.query[key];
}

function setUrlValue(documentType: string, value: string) {
  const key = constants.objectDefinitions[documentType].letter;

  const query: LocationQueryRaw = Object.assign({}, route.query);
  query[key] = value === '' ? undefined : value;

  if (query[key] !== route.query[key]) {
    router.push({ query });
  }
}

function getValue(documentType: string) {
  const urlValue = getUrlValue(documentType);

  return urlValue
    ? String(urlValue)
        .split(',')
        .map((num) => parseInt(num, 10))
    : [];
}

function setValue(documentType: string, value: number[]) {
  setUrlValue(documentType, value.join(','));
}

function load() {
  tags.value = [];

  for (const documentType of associations.value) {
    for (const documentId of getValue(documentType)) {
      tags.value.push(getDocument(documentType, documentId));
    }
  }

  emitDocumentsLoad();
}

function getDocument(documentType: string, documentId: number) {
  const key = `${documentType}#${documentId}`;

  if (documentsCache[key] === undefined) {
    // reactive: the tags show the title as soon as the document is loaded, not only when the page is displayed again
    documentsCache[key] = reactive({
      document_id: documentId,
      // the type is needed to remove the tag before the document is loaded
      type: constants.objectDefinitions[documentType].letter,
      loading: true,
    });

    (c2c as unknown as Record<string, DocumentService>)[documentType].get(documentId).then((response) => {
      documentsCache[key].loading = false;
      Object.assign(documentsCache[key], response.data);
      emitDocumentsLoad();
    });
  }

  return documentsCache[key];
}

function addTag(document: C2cDocument) {
  const documentType = $documentUtils.getDocumentType(document.type);

  const value = getValue(documentType);

  if (value.includes(document.document_id!)) {
    return;
  }

  value.push(document.document_id!);

  setValue(documentType, value);
}

function removeTag(document: C2cDocument) {
  const documentType = $documentUtils.getDocumentType(document.type);
  const value = getValue(documentType);
  // remove
  value.splice(value.indexOf(document.document_id!), 1);

  setValue(documentType, value);
}

function emitDocumentsLoad() {
  emit('documents-load', tags.value);
}

// not for how the list is shown (the view, the settings of the map), in the query too
watch(() => JSON.stringify([route.path, withoutDisplaySettings(route.query), route.hash]), load, { immediate: true });
</script>

<style scoped>
@import '@/assets/css/media.css';

/* one line, that scrolls where the names are long */
.phone-filters {
  display: flex;
  gap: 0.35rem;
  overflow-x: auto;
  scrollbar-width: none;
}

.phone-filter {
  flex: none;
  height: 2.25rem;
  padding: 0 0.65rem;
  font-size: 0.9rem;

  &.is-sorted {
    border-color: var(--c2c-color-base-c2c);
  }
}

.phone-filter-count {
  min-width: 1.25rem;
  margin-left: 0.35rem;
  padding: 0 0.3rem;
  border-radius: 0.625rem;
  background: var(--c2c-link);
  color: white;
  font-size: 0.75rem;
  line-height: 1.25rem;
}

.sheet-item {
  margin-bottom: 1.25rem;
  /* the round handles of the sliders go over their ends */
  padding: 0 0.5rem;

  &.is-filtering :deep(:is(.label, .query-label)) {
    color: var(--c2c-link-text);
    font-weight: 700;
  }
}

.sheet-search {
  width: 100%;
}

.query-items-filters {
  font-size: 0;

  > div {
    font-size: 1rem;
  }
}

.query-item-component {
  margin-bottom: 0.5rem;
}

/* the button of the activities, as high and as square as the other filters */
.activity-query-item {
  --picker-height: 2.214rem;
  --picker-disc: 1.714rem;
  --picker-overlap: 0.625rem;
  --picker-padding: 0.0625rem;
  --picker-radius: 0.375rem;

  vertical-align: top;
}

.title-input {
  display: inline-flex;
  margin-bottom: 0 !important;
}

.sub-query-items {
  @media screen and (--c2c-min-tablet) {
    min-width: 300px;

    &.is-wide {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 640px;
    }
  }

  @media screen and (--c2c-max-tablet) {
    overflow-y: scroll;
    overflow-x: hidden;
    /*
      max-height should be calculated:
      100vh-(var(--c2c-header-height))-height(.search-infos)
      but .search-infos height is not fixed
    */
    max-height: 70vh;

    scrollbar-width: none; /* Firefox */

    &::-webkit-scrollbar {
      display: none; /* Chrome, Safari and Opera */
    }
  }
}

@media screen and (--c2c-min-tablet) {
  .query-item-component {
    margin-right: 0.75em;
  }
}

@media screen and (--c2c-max-tablet) {
  /* the buttons are small there (is-size-7-mobile) */
  .activity-query-item {
    --picker-height: 1.786rem;
    --picker-disc: 1.357rem;
    --picker-overlap: 0.5rem;
  }

  .query-item-component {
    margin-right: 0.25em;
  }
}
</style>
