<template>
  <div
    ref="root"
    class="dropdown control"
    :class="{ 'is-active': isOpen }"
    :style="sheetOpen ? { height: `${placeholderHeight}px` } : undefined"
  >
    <!-- on a phone held upright, the search fills the screen: the input at the top, the results under it, above the
    keyboard (in a form, the input is often low on the screen, and the keyboard hid the results) -->
    <div class="input-document-body" :class="{ 'is-sheet': sheetOpen }">
      <div class="sheet-bar">
        <button
          v-if="sheetOpen"
          type="button"
          class="sheet-back"
          :aria-label="$gettext('Close the search')"
          @click="closeSheet"
        >
          <fa-icon icon="chevron-left" />
        </button>
        <div class="control has-icons-left input-container">
          <input
            :id="inputId ?? undefined"
            ref="input"
            class="input"
            :class="{ 'is-danger': hasError, 'is-small': isSmall }"
            type="text"
            :placeholder="placeholder || $gettext('Search ...')"
            :value="searchText"
            @input="onTextInput"
            @focus="onFocus"
            @keydown.down="focusFirstOption"
          />
          <span class="icon is-left">
            <fa-icon icon="search" />
          </span>
        </div>
      </div>
      <div class="dropdown-menu" role="menu" v-if="isOpen && showOptions">
        <div class="dropdown-content">
          <div v-for="group of groups" :key="group.key">
            <div v-if="group.header" class="dropdown-item has-text-weight-bold is-size-5">
              <!-- if several type are requested, add an header; the suggestions have their own, if given -->
              {{ group.label ?? $filters.uppercaseFirstLetter($gettext(group.type + 's')) }}
            </div>
            <!-- a link (linkOptions: the search of the top bar): Ctrl, Cmd, middle click and long press open it elsewhere;
                 a plain click picks it, and the parent goes to it (not the link too: one navigation) -->
            <component
              :is="linkOptions ? 'a' : 'div'"
              v-for="document of group.documents"
              :key="document.document_id"
              :href="linkOptions ? $router.resolve(documentLocation(document)).href : undefined"
              v-on="
                linkOptions
                  ? { click: (event: MouseEvent) => onOptionClick(event, document) }
                  : { mousedown: (event: MouseEvent) => onOptionMousedown(event, document) }
              "
              :tabindex="linkOptions ? undefined : 0"
              :role="linkOptions ? undefined : 'option'"
              @keydown.enter="onOptionKey($event, document)"
              @keydown.space="onOptionKey($event, document)"
              @keydown.down.prevent="focusSibling($event, 1)"
              @keydown.up.prevent="focusSibling($event, -1)"
              class="dropdown-item dropdown-item-option dropdown-item-result columns is-mobile is-gapless is-vcentered has-cursor-pointer"
            >
              <div v-if="isSelected(document)" class="column has-text-success is-size-1 is-narrow">
                <fa-icon icon="check-circle" />
              </div>

              <div class="column is-size-6 option-text">
                <document-title :document="document" />
                <template v-if="document.forum_username">
                  <span class="has-text-grey-light">·</span>
                  <span class="is-italic">@{{ document.forum_username }}</span>
                </template>
                <div
                  v-if="
                    shortRating(document) ||
                    elevation(document) ||
                    document.height_diff_up ||
                    document.area_type ||
                    mainArea(document)
                  "
                  class="option-details"
                >
                  <span v-if="shortRating(document)" class="option-rating" :title="$gettext('ratings')">
                    <icon-ratings class="has-text-primary" />
                    {{ shortRating(document) }}
                  </span>
                  <span v-else-if="elevation(document)">
                    <span :title="$gettext('elevation_max')">
                      <fa-icon icon="sort-amount-up" class="has-text-primary" />
                    </span>
                    {{ elevation(document) }}&nbsp;m
                  </span>

                  <span v-if="document.height_diff_up">
                    <icon-height-diff-up class="has-text-primary" />
                    {{ document.height_diff_up }}&nbsp;m
                  </span>
                  <!-- the full name in a tooltip, as a long one is cut -->
                  <span v-if="mainArea(document)" class="option-area" :title="mainArea(document)">
                    <icon-area class="has-text-primary" />
                    {{ mainArea(document) }}
                  </span>
                  <span v-if="document.area_type" class="is-italic">
                    {{ $filters.uppercaseFirstLetter($gettext(document.area_type, 'area_types')) }}
                  </span>
                </div>
              </div>

              <div class="column has-text-primary is-size-2 is-narrow">
                <!-- the icon of the type only tells something when several types are searched -->
                <template v-if="document.type == 'u' || document.type == 'a'">
                  <icon-document
                    v-if="documentTypes_.length > 1"
                    :document-type="document.type == 'u' ? 'profile' : 'area'"
                  />
                </template>
                <activities
                  v-else-if="document.activities"
                  :activities="document.activities"
                  class="has-text-secondary"
                />
                <icon-waypoint-type v-else-if="document.waypoint_type" :waypoint-type="document.waypoint_type" />
              </div>
            </component>
            <router-link
              v-if="showMoreResultsLink && group.searched"
              :to="{ name: group.type + 's', query: { q: searchText } }"
              class="dropdown-item is-italic has-text-centered"
              @click="closeDropdown"
              v-translate
            >
              See more results
            </router-link>
          </div>

          <div v-if="proposeCreation">
            <hr v-if="groups.length > 0" class="dropdown-divider" />
            <div class="dropdown-item has-text-weight-bold is-size-5" v-translate>No match?</div>
            <add-link
              v-for="type of creatableTypes"
              :key="type + '_add'"
              :document-type="type"
              class="dropdown-item dropdown-item-option is-size-6"
            />
          </div>

          <div v-else-if="groups.length == 0" class="dropdown-item is-size-6" v-translate>No result found</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { type PropType, computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue';

import { arrayInputProps, baseInputProps } from './input-value';

import c2c from '@/js/apis/c2c';
import { useBackCloses } from '@/js/composables/back-closes';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';
import debounce from '@/js/debounce';
import { opensInNewTab } from '@/js/new-tab';
import { shortRating as shortRouteRating } from '@/js/ratings';
import { isSearchable } from '@/js/search-text';
import { documentLocation, type C2cDocument } from '@/js/vue-plugins/document-utils';
import { useAppSettingsStore } from '@/stores/app-settings';

const MAX_RESULTS = 7;
// the API has no filter by waypoint type: as many results as it gives, then those of the type are kept
const API_MAX_RESULTS = 50;

type SearchResults = Record<string, { documents: C2cDocument[] } | undefined>;

const props = defineProps({
  ...baseInputProps,
  ...arrayInputProps,
  modelValue: {
    type: [Array, Object],
    default: null,
  },
  multiple: {
    type: Boolean,
    default: false,
  },
  documentType: {
    type: [Array, String],
    required: true,
  },
  proposeCreation: {
    type: Boolean,
    default: false,
  },
  showMoreResultsLink: {
    type: Boolean,
    default: false,
  },
  showOptions: {
    type: Boolean,
    default: true,
  },
  isSmall: {
    type: Boolean,
    default: false,
  },
  clearInputOnToggle: {
    type: Boolean,
    default: false,
  },
  // documents proposed as soon as the input has the focus, before the search results (e.g. the recent partners of
  // the user); loaded on the first focus
  loadSuggestions: {
    type: Function as PropType<() => Promise<C2cDocument[]>>,
    default: null,
  },
  // the header of the suggestions (none without it)
  suggestionsHeader: {
    type: String,
    default: null,
  },
  // the text searched first (the words selected in the editor, for the link dialog)
  initialText: {
    type: String,
    default: '',
  },
  // on a phone held upright, fill the screen while searching (not for an input already at the top of the screen)
  sheetOnPhone: {
    type: Boolean,
    default: true,
  },
  // the id of the input, for its label
  inputId: {
    type: String,
    default: null,
  },
  // only the waypoints of this type are proposed
  waypointType: {
    type: String,
    default: null,
  },
  // the results are links to the documents (the search of the top bar), not only options to pick
  linkOptions: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['add', 'update:modelValue', 'load-options']);

const { $documentUtils, $language } = useGlobalProperties();

const searchText = ref(props.initialText);
const promise = ref<{ data?: SearchResults | null }>({});
const input = useTemplateRef<HTMLInputElement>('input');
const rootElement = useTemplateRef<HTMLElement>('root');
const appSettings = useAppSettingsStore();

// the full screen search of the phone layout, and the height its input leaves in the page meanwhile
const sheetOpen = ref(false);
const placeholderHeight = ref(0);
// the back button of the phone closes it, instead of leaving the page (a form, whose input would be lost)
const backCloses = useBackCloses('c2cSearchSheet', () => closeSheet());

function openSheet() {
  // without its own results (the merge window lists them itself, under the input), the sheet would be empty and hide
  // them
  if (sheetOpen.value || !props.sheetOnPhone || !props.showOptions || !appSettings.isMobileShell) {
    return;
  }
  placeholderHeight.value = rootElement.value?.offsetHeight ?? 0;
  sheetOpen.value = true;
  backCloses.opened();
  // the page under it does not scroll
  document.body.style.overflow = 'hidden';
  // the input is the same element, moved by CSS only: it keeps the focus, and the keyboard stays
  void nextTick(() => input.value?.focus());
}

function closeSheet() {
  if (!sheetOpen.value) {
    return;
  }
  // the blur first: it ends the word the phone keyboard is still composing, whose input event would write the text
  // back after it is cleared (and open the sheet again)
  input.value?.blur();
  sheetOpen.value = false;
  backCloses.closed();
  document.body.style.overflow = '';
  closeDropdown();
  searchText.value = '';
}

const value_ = computed({
  get: () => (props.multiple ? (props.modelValue ?? []) : props.modelValue) as C2cDocument[] | C2cDocument | null,
  set(value) {
    if (!props.disabled) {
      emit('update:modelValue', value);
    }
  },
});

const documentTypes_ = computed(
  () => (Array.isArray(props.documentType) ? props.documentType : [props.documentType]) as string[]
);

// the areas are created by the moderators: not proposed to everyone
const creatableTypes = computed(() => documentTypes_.value.filter((type) => type !== 'area'));

// the suggestions, null until loaded, and whether they are shown (from the focus until the dropdown is closed)
const suggestions = ref<C2cDocument[] | null>(null);
const showSuggestions = ref(false);
let suggestionsRequested = false;

// lower case, without accents
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// the suggestions matching the typed words, on their name or their forum name (users), or their title (documents)
const shownSuggestions = computed(() => {
  if (!showSuggestions.value || !suggestions.value) {
    return [];
  }
  // each word typed, in any of them: "refuge ecrins" finds the Refuge des Écrins
  const words = normalize(searchText.value).split(/\s+/).filter(Boolean);
  return suggestions.value.filter((document) => {
    const names = normalize([document.name, document.forum_username, suggestionTitle(document)].join(' '));
    return words.every((word) => names.includes(word));
  });
});

// the title of a suggested document (a user has none: its name is searched)
const suggestionTitle = (document: C2cDocument) =>
  document.type && document.type !== 'u' ? $documentUtils.getDocumentTitle(document) : null;

type Group = {
  key: string;
  type: string;
  header: boolean;
  // the header shown instead of the type's
  label?: string;
  searched: boolean;
  documents: C2cDocument[];
};

// what the dropdown lists: the suggestions first, then the search results not already among them
const groups = computed<Group[]>(() => {
  const result: Group[] = [];
  const header = documentTypes_.value.length > 1;
  const suggested = new Set(shownSuggestions.value.map((document) => document.document_id));

  if (shownSuggestions.value.length) {
    result.push({
      key: 'suggestions',
      type: documentTypes_.value[0]!,
      header: Boolean(props.suggestionsHeader),
      label: props.suggestionsHeader ?? undefined,
      searched: false,
      documents: shownSuggestions.value,
    });
  }

  const data = promise.value.data;
  for (const type of data ? documentTypes_.value : []) {
    const documents = (data![type + 's']?.documents ?? [])
      .filter((document) => !props.waypointType || document.waypoint_type === props.waypointType)
      .slice(0, MAX_RESULTS)
      .filter((document) => !suggested.has(document.document_id));
    if (documents.length) {
      result.push({ key: type, type, header, searched: true, documents });
    }
  }

  return result;
});

const isOpen = computed(() => Boolean(promise.value.data) || shownSuggestions.value.length > 0);

const letterTypes = computed(() =>
  documentTypes_.value.map(
    (item) => constants.objectDefinitions[item as keyof typeof constants.objectDefinitions].letter
  )
);

function focus() {
  input.value!.focus();
}

function closeDropdown() {
  promise.value = {};
  showSuggestions.value = false;
}

// the search typed last: the answer of an older one, coming after it, is dropped
let lastSearch = 0;

// not v-model: v-model waits for the end of a composition, and a phone keyboard composes the word being typed
// until a space or Enter, so the search would only start then
function onTextInput(event: Event) {
  searchText.value = (event.target as HTMLInputElement).value;
  // the pending answers are of an older text, even before the debounced search of this one starts
  lastSearch++;
  onFocus();
}

// the focus given back to the input after a result picked with the keyboard: the results stay closed
let quietFocus = false;

function onFocus() {
  if (quietFocus) {
    quietFocus = false;
    return;
  }
  openSheet();
  if (props.loadSuggestions) {
    showSuggestions.value = true;
    if (!suggestionsRequested) {
      suggestionsRequested = true;
      props.loadSuggestions().then(
        (documents) => {
          suggestions.value = documents;
        },
        () => {
          // a shortcut only: the search works without it; tried again on the next focus
          suggestionsRequested = false;
        }
      );
    }
  }
  onInput();
}

function onWindowClick(event: MouseEvent) {
  // close dropdown when clicked outside
  if (!sheetOpen.value && !rootElement.value?.contains(event.target as Node)) {
    closeDropdown();
  }
}

function loadOptions() {
  const search = ++lastSearch;
  promise.value = c2c
    .search({
      q: searchText.value,
      t: letterTypes.value.join(','),
      limit: props.waypointType ? API_MAX_RESULTS : MAX_RESULTS,
      l: $language.current,
      pl: $language.current,
    })
    .then((response) => {
      if (search !== lastSearch) {
        return;
      }
      response.data.profiles = response.data.users;
      emit('load-options', response.data);
    });
}

const onInput = debounce(() => {
  if (!isSearchable(searchText.value)) {
    promise.value = {};
    return;
  }

  loadOptions();
}, 300);

// a route shows its difficulty rather than its highest point, which the result of its summit already gives
function shortRating(document: C2cDocument): string {
  return document.type === 'r' ? shortRouteRating(document) : '';
}

function elevation(document: C2cDocument) {
  return document.type === 'r' ? null : document.elevation || document.elevation_max;
}

// waypoints and routes share names (Côte Belle…): the range tells them apart, else the province, else the country
const AREA_TYPES_BY_PRIORITY = ['range', 'admin_limits', 'country'];

function mainArea(document: C2cDocument): string | undefined {
  if ((document.type !== 'w' && document.type !== 'r') || !document.areas) {
    return undefined;
  }
  for (const areaType of AREA_TYPES_BY_PRIORITY) {
    const titles = document.areas
      .filter((area) => area.area_type === areaType)
      .map((area) => $documentUtils.getLocaleSmart(area)?.title)
      .filter((title): title is string => !!title);
    if (titles.length) {
      // a route may cross several ranges
      return titles.join(', ');
    }
  }
  return undefined;
}

function isSelected(value: C2cDocument) {
  if (props.multiple) {
    return $documentUtils.isInArray(value_.value as C2cDocument[], value);
  } else {
    return props.modelValue ? (props.modelValue as C2cDocument).document_id === value.document_id : false;
  }
}

function toggle(value: C2cDocument) {
  if (!props.multiple) {
    value_.value = value;
    if (value) {
      emit('add', value);
    }
  } else {
    const newValue = [];
    let removed = false;

    for (const document of value_.value as C2cDocument[]) {
      if (document.document_id === value.document_id) {
        removed = true;
      } else {
        newValue.push(document);
      }
    }

    if (!removed) {
      newValue.push(value);
      emit('add', value);
    }

    value_.value = newValue;
  }
  // in the full screen search, several documents are picked one after the other from the same results, their check
  // marks showing what is picked; one document ends the search
  if (sheetOpen.value) {
    if (props.multiple) {
      return;
    }
    closeSheet();
    return;
  }
  closeDropdown();
  if (props.clearInputOnToggle) {
    searchText.value = '';
  }
}

function onOptionMousedown(event: MouseEvent, document: C2cDocument) {
  // in the full screen search, the input keeps the focus, so that the keyboard stays to search the next one
  if (sheetOpen.value && props.multiple) {
    event.preventDefault();
  }
  toggle(document);
}

// a plain click (or Enter) picks the document, and the parent goes to it: the link is not followed too; with a
// modifier or the middle button, the browser opens the link in another tab and the search stays as it is
function onOptionClick(event: MouseEvent, document: C2cDocument) {
  if (opensInNewTab(event) || event.altKey || event.button !== 0) {
    return;
  }
  event.preventDefault();
  toggle(document);
}

// Enter or Space on a result which is not a link picks it (a link follows its click)
function onOptionKey(event: KeyboardEvent, document: C2cDocument) {
  if (props.linkOptions) {
    return;
  }
  event.preventDefault();
  // a key held down picks once
  if (event.repeat) {
    return;
  }
  // the results close (but in the full screen search of several documents): the focus goes back to the input, to
  // search the next one, rather than to the page with the result removed
  const staysOpen = sheetOpen.value && props.multiple;
  toggle(document);
  if (!staysOpen) {
    quietFocus = true;
    input.value?.focus();
    if (input.value && globalThis.document.activeElement === input.value) {
      ignoreRepeats(input.value, event.key);
    } else {
      quietFocus = false;
    }
  }
}

// the key which picked a result, still held when the focus is back in the input, repeats there: its repeats are
// neither typed (Space) nor handled (Enter) until it is released
function ignoreRepeats(target: HTMLInputElement, key: string) {
  const stop = () => {
    target.removeEventListener('keydown', onKeydown, true);
    target.removeEventListener('keyup', onKeyup);
    target.removeEventListener('blur', stop);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== key) {
      return;
    }
    if (!event.repeat) {
      // a new press: the key was released elsewhere
      stop();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onKeyup = (event: KeyboardEvent) => {
    if (event.key === key) {
      stop();
    }
  };
  target.addEventListener('keydown', onKeydown, true);
  target.addEventListener('keyup', onKeyup);
  // released while the focus is elsewhere: not seen here
  target.addEventListener('blur', stop);
}

// the keyboard: Down from the input to the first result, then Up and Down between the results, not the creation links
// (Enter picks it; Space too when the results are not links)
function options(): HTMLElement[] {
  return [...(rootElement.value?.querySelectorAll<HTMLElement>('.dropdown-item-result') ?? [])];
}

function focusFirstOption(event: KeyboardEvent) {
  const first = options()[0];
  if (first) {
    event.preventDefault();
    first.focus();
  }
}

function focusSibling(event: KeyboardEvent, step: number) {
  const all = options();
  const index = all.indexOf(event.currentTarget as HTMLElement) + step;
  if (index < 0) {
    input.value?.focus();
  } else {
    all[index]?.focus();
  }
}

window.addEventListener('click', onWindowClick);

onBeforeUnmount(() => {
  window.removeEventListener('click', onWindowClick);
  if (sheetOpen.value) {
    document.body.style.overflow = '';
  }
});

defineExpose({ focus });
</script>

<style scoped>
/* overwrite bulma value */
.dropdown-item {
  padding: 0.2rem 1rem; /* 0.375rem 1rem */
}

.dropdown-item-option:hover,
.dropdown-item-option:focus-visible {
  background: var(--c2c-grey-lightest); /* TODO variables */
}

/* the results that are links keep the text colour of the others, and their layout: Bulma gives a link item no
   wrapping and a wide right padding, so a long title ran under the icons */
a.dropdown-item-option {
  color: inherit;
  white-space: normal;
  padding-right: 1rem;
}

.input-container {
  width: 100%;
}

/* not wider than the window on mobile, where the input is near its left edge */
.dropdown-menu {
  width: min(30rem, calc(100vw - 2rem));
  min-width: 0;
}
.dropdown-content {
  max-height: 80vh;
  overflow-y: auto;
}

.columns {
  margin-bottom: 0 !important;
}

/* the text column may shrink, so that a long area name is cut with an ellipsis */
.option-text {
  min-width: 0;
}
.option-details {
  display: flex;
  align-items: baseline;
  gap: 0.4em;
  white-space: nowrap;
  /* the details in grey, under the title: 5.3:1 on white, 4.6:1 on the hovered row (WCAG AA) */
  color: var(--app-text-muted);
}
/* when the line is too long, the area is cut first, then the rating: the area has no width of its own (flex-basis 0),
   it only takes what the rating and D+ leave, so they never share the overflow with it */
.option-rating {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.option-area {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.input-document-body {
  width: 100%;
}

/* the full screen search of the phone layout, above the top and bottom bars of the app */
.input-document-body.is-sheet {
  position: fixed;
  inset: 0;
  z-index: 35;
  display: flex;
  flex-direction: column;
  padding-top: env(safe-area-inset-top);
  background: var(--app-surface);

  .sheet-bar {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 52px;
    padding: 0 0.5rem 0 0.25rem;
    background: var(--app-bar);
    border-bottom: 1px solid var(--app-border);
  }

  .input-container {
    flex: 1;
  }

  .input {
    height: 36px;
    font-size: 16px; /* iOS zooms in on smaller inputs */
  }

  .dropdown-menu {
    position: static;
    display: block;
    flex: 1;
    min-height: 0;
    width: auto;
    padding-top: 0;
  }

  .dropdown-content {
    height: 100%;
    max-height: none;
    border-radius: 0;
    box-shadow: none;
    padding-bottom: var(--c2c-safe-area-bottom);
  }
}

.sheet-back {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: 4px;
  color: var(--c2c-color-text);
  font-size: 1.1rem;
  cursor: pointer;
}

/* the icon, on the right of the text; many activities (an article) wrap on several lines instead of leaving the
   title a narrow column */
.column.is-narrow:last-child {
  padding-left: 0.5rem !important;
  max-width: 40%;
  text-align: right;
}
</style>
