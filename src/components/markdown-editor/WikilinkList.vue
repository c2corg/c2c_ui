<template>
  <!-- the documents of the `[[` being typed (wikilink-autocomplete.ts): under the caret, or on a phone a bar above the
       keyboard. The focus stays in the text: a press here does not take it (the keyboard of a phone stays open).
       On selected words, the focus is in the search field: the text keeps its words -->
  <div class="wikilink-list" :class="{ 'is-bar': phone }" @mousedown="keepTheFocus">
    <div v-if="phone" class="bar-header">
      <span>{{ $gettext('Link to') }}</span>
      <button type="button" class="close" :aria-label="$gettext('Close')" @click="$emit('close')">×</button>
    </div>

    <div v-if="searchable" class="search">
      <input
        ref="searchInput"
        type="text"
        class="input is-small"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        aria-expanded="true"
        :aria-controls="id"
        :aria-activedescendant="activeId"
        :aria-label="$gettext('Search a document')"
        :maxlength="MAX_QUERY"
        :value="query"
        @input="$emit('search', ($event.target as HTMLInputElement).value)"
      />
    </div>

    <div ref="scroller" class="options">
      <div :id="id" role="listbox" :aria-label="$gettext('Documents to link')">
        <div v-for="group of groups" :key="group.key" role="group" :aria-labelledby="`${id}-${group.key}`">
          <div :id="`${id}-${group.key}`" class="group-header">{{ groupLabel(group.key) }}</div>
          <div
            v-for="option of group.options"
            :id="option.id"
            :key="option.id"
            role="option"
            class="option"
            :class="{ 'is-active': option.id === activeId }"
            :aria-selected="option.id === activeId"
            @click="$emit('pick', option.document)"
          >
            <icon-waypoint-type
              v-if="option.document.waypoint_type"
              :waypoint-type="option.document.waypoint_type"
              class="has-text-primary"
            />
            <icon-document
              v-else
              :document-type="$documentUtils.getDocumentType(option.document.type)"
              class="has-text-primary"
            />
            <span class="text">
              <strong>{{ title(option.document) }}</strong>
              <span v-if="details(option.document)" class="details">{{ details(option.document) }}</span>
            </span>
          </div>
        </div>
      </div>

      <p v-if="status === 'short'" class="state">{{ $gettext('Type to search the site') }}</p>
      <p v-else-if="status === 'loading'" class="state">{{ $gettext('Searching…') }}</p>
      <p v-else-if="status === 'none'" class="state">
        {{ $gettext('No document found for “%{query}”.', { query: query.trim() }) }}
      </p>
    </div>

    <p v-if="!phone" class="hint">
      {{
        status === 'none'
          ? searchable
            ? $gettext('Esc to close')
            : $gettext('A space closes the list, Esc too')
          : status === 'results'
            ? $gettext('↑ ↓ to choose, Enter to link, Esc to close')
            : $gettext('Esc to close')
      }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef, watch, type PropType } from 'vue';

import { MAX_QUERY, type AutocompleteGroup, type AutocompleteStatus } from './wikilink-autocomplete';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { shortRating } from '@/js/ratings';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({
  // the id of the listbox; its options have their own (aria-activedescendant of the text)
  id: { type: String, required: true },
  groups: { type: Array as PropType<AutocompleteGroup[]>, required: true },
  activeId: { type: String, default: undefined },
  status: { type: String as PropType<AutocompleteStatus>, required: true },
  query: { type: String, default: '' },
  // opened on selected words: a field to search others
  searchable: { type: Boolean, default: false },
  // a phone: a bar above the keyboard
  phone: { type: Boolean, default: false },
  title: { type: Function as PropType<(document: C2cDocument) => string>, required: true },
});

defineEmits<{ pick: [document: C2cDocument]; close: []; search: [words: string] }>();

const { $gettext, $filters } = useGlobalProperties();

const scroller = useTemplateRef<HTMLElement>('scroller');

const searchInput = useTemplateRef<HTMLInputElement>('searchInput');

// its words selected: typing replaces them. The list has no place yet: the page does not scroll to it
onMounted(() => {
  searchInput.value?.focus({ preventScroll: true });
  searchInput.value?.select();
});

function keepTheFocus(event: MouseEvent) {
  if (event.target !== searchInput.value) {
    event.preventDefault();
  }
}

function groupLabel(key: string): string {
  switch (key) {
    case 'associated':
      return $gettext('Associated with this document');
    case 'w':
      return $gettext('Waypoints');
    case 'r':
      return $gettext('Routes');
    default:
      return $gettext('Outings');
  }
}

// what tells namesakes apart: the type and elevation of a waypoint, the grade of a route, the date of an outing
function details(document: C2cDocument): string {
  if (document.type === 'w') {
    const type = document.waypoint_type
      ? $filters.uppercaseFirstLetter($gettext(document.waypoint_type, 'waypoint_types'))
      : '';
    const elevation = document.elevation ? `${document.elevation} m` : '';
    return [type, elevation].filter(Boolean).join(' · ');
  }
  if (document.type === 'r') {
    return shortRating(document);
  }
  if (document.type === 'o') {
    return String(document.date_start ?? '');
  }
  return '';
}

// the active option stays in view, moved with the arrows
watch(
  () => props.activeId,
  (id) =>
    nextTick(() => {
      const option = id ? scroller.value?.querySelector<HTMLElement>(`[id="${id}"]`) : null;
      option?.scrollIntoView?.({ block: 'nearest' });
    })
);
</script>

<style scoped>
.wikilink-list {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  width: 360px;
  max-width: calc(100% - 16px);
  max-height: 20rem;
  padding: 0.25rem 0;
  border: 1px solid var(--app-border);
  border-radius: 6px;
  background: var(--app-surface);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);

  /* the bar of a phone (as the card of a missing link, MarkdownEditor.vue): its place given by the editor */
  &.is-bar {
    position: fixed;
    bottom: var(--c2c-bottom-bar-height, 0px);
    left: 0;
    right: 0;
    z-index: 40;
    width: auto;
    max-width: none;
    max-height: none;
    padding: 0 0 env(safe-area-inset-bottom);
    border-width: 1px 0 0;
    border-radius: 0;
    box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.18);

    .options {
      /* 3 rows, 2 in landscape: the text stays visible above */
      max-height: 9rem;

      @media (orientation: landscape) {
        max-height: 6rem;
      }
    }

    .option {
      /* a touch target whatever the size of the text */
      min-height: 48px;
    }
  }
}

/* the padding leaves room to the outline of the focus */
.search {
  flex: none;
  padding: 0.25rem 0.5rem;
}

.is-bar .search .input {
  /* under 16px, iOS zooms in on a field focused */
  font-size: 1rem;
}

.options {
  overflow-y: auto;
  overscroll-behavior: contain;
}

.bar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-left: 0.75rem;
  font-size: 0.75rem;
  font-weight: bold;
  color: var(--app-text-muted);

  .close {
    width: 2.75rem;
    height: 2.5rem;
    border: 0;
    background: none;
    color: inherit;
    font-size: 1.25rem;
    cursor: pointer;
  }
}

.group-header {
  padding: 0.375rem 0.75rem 0.125rem;
  font-size: 0.75rem;
  font-weight: bold;
  color: var(--app-text-muted);
}

.option {
  display: flex;
  gap: 0.625rem;
  align-items: center;
  padding: 0.375rem 0.75rem;
  line-height: 1.3;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--c2c-link) 8%, transparent);
  }

  &.is-active {
    background: color-mix(in srgb, var(--c2c-link) 18%, transparent);
    box-shadow: inset 3px 0 0 var(--c2c-link);
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  strong {
    color: inherit;
    font-weight: 600;
  }

  .details {
    font-size: 0.8125rem;
    color: var(--app-text-muted);
  }
}

.state {
  padding: 0.5rem 0.75rem;
  color: var(--app-text-muted);
}

.hint {
  margin-top: 0.25rem;
  padding: 0.375rem 0.75rem 0.125rem;
  border-top: 1px solid var(--app-border);
  font-size: 0.75rem;
  color: var(--app-text-muted);
}
</style>
