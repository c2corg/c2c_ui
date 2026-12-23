<template>
  <modal-card ref="modal" @hide="shown = false">
    <template #title>
      <div v-if="change">{{ $gettext('Change the link « %{words} »', { words: change.suggestion.matched }) }}</div>
      <div v-else v-translate>Insert link</div>
    </template>

    <div v-if="!change" class="tabs">
      <ul role="tablist">
        <li :class="{ 'is-active': tab === 'document' }">
          <a
            :id="`${uid}-tab-document`"
            role="tab"
            :aria-controls="`${uid}-panel`"
            :aria-selected="tab === 'document'"
            href="#"
            @click.prevent="tab = 'document'"
          >
            {{ $gettext('Camptocamp document') }}
          </a>
        </li>
        <li :class="{ 'is-active': tab === 'address' }">
          <a
            :id="`${uid}-tab-address`"
            role="tab"
            :aria-controls="`${uid}-panel`"
            :aria-selected="tab === 'address'"
            href="#"
            @click.prevent="tab = 'address'"
          >
            {{ $gettext('Web address') }}
          </a>
        </li>
      </ul>
    </div>

    <!-- a document of the site: [[type/id|label]]; changing a suggestion (no tabs), the one suggested first -->
    <div
      v-if="change || tab === 'document'"
      :id="`${uid}-panel`"
      class="field"
      :role="change ? undefined : 'tabpanel'"
      :aria-labelledby="change ? undefined : `${uid}-tab-document`"
    >
      <label class="label">{{ change ? $gettext('Document') : $gettext('Search a document') }}</label>
      <input-document
        v-if="shown"
        ref="search"
        :document-type="DOCUMENT_TYPES"
        :model-value="target"
        :initial-text="initialText"
        :load-suggestions="change ? loadChangeDocuments : documents.length ? loadAssociated : undefined"
        :suggestions-header="
          change ? $gettext('Suggested, then associated') : $gettext('Associated with this document')
        "
        :placeholder="$gettext('Title of a waypoint, a route, an article…')"
        @add="pick"
      />
      <p v-if="target" class="target">
        <icon-document :document-type="$documentUtils.getDocumentType(target.type)" class="has-text-primary" />
        <document-title :document="target" />
      </p>
    </div>

    <!-- a web address; one of a document of the site is written [[type/id#anchor|label]] too -->
    <div v-else :id="`${uid}-panel`" class="field" role="tabpanel" :aria-labelledby="`${uid}-tab-address`">
      <label class="label" :for="`${uid}-url`">{{ $gettext('Web address') }}</label>
      <div class="control">
        <input :id="`${uid}-url`" ref="urlInput" v-model="url" class="input" inputmode="url" placeholder="https://" />
      </div>
      <p v-if="address" class="help" role="status">
        <template v-if="resolved">
          {{
            $gettext('A page of camptocamp.org: written as an internal link to “%{title}”.', { title: resolved.title })
          }}
        </template>
        <template v-else>{{ $gettext('A page of camptocamp.org: written as an internal link.') }}</template>
      </p>
    </div>

    <!-- changing a suggestion: other words, another place of the name -->
    <template v-if="change">
      <div class="field">
        <span class="label">{{ $gettext('Words') }}</span>
        <p class="help">
          {{ $gettext('Click a word to extend the link to it, its first or last word to take it out.') }}
        </p>
        <p ref="wordsList" class="words">
          <template v-for="(token, i) of change.tokens" :key="i">
            <button
              v-if="token.word"
              type="button"
              class="word"
              :class="{ 'is-selected': inWords(token) }"
              :aria-pressed="inWords(token)"
              :disabled="token.inLink"
              @click="pickToken(token)"
            >
              {{ token.text }}</button><template v-else>{{ token.text }}</template>
          </template>
        </p>
      </div>
      <fieldset v-if="change.places.length > 1" class="field">
        <legend class="label">{{ $gettext('Place') }}</legend>
        <p class="help">{{ $gettext('The name is written several times: one link per document, choose where.') }}</p>
        <label v-for="(parts, i) of placeExcerpts" :key="i" class="radio place">
          <input type="radio" :name="`${uid}-place`" :checked="i === change.place" @change="movePlace(i)" />
          <span class="excerpt"
            >{{ parts.before }}<strong>{{ parts.words }}</strong
            >{{ parts.after }}</span
          >
        </label>
      </fieldset>
    </template>

    <div v-else class="field">
      <label class="label" :for="`${uid}-label`">
        {{ $filters.uppercaseFirstLetter($gettext('text to display')) }}
      </label>
      <div class="control">
        <input :id="`${uid}-label`" v-model="label" class="input" :placeholder="defaultLabel" />
      </div>
    </div>

    <p v-if="written" class="written">
      <span class="help">{{ $gettext('Will write') }}</span>
      <code>{{ written }}</code>
    </p>

    <template #footer>
      <div class="buttons">
        <button class="button is-primary" :disabled="!written" @click="insert">
          {{ change ? $gettext('Link') : $gettext('Insert link') }}
        </button>
        <button class="button" @click="hide" v-translate>Cancel</button>
      </div>
    </template>
  </modal-card>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch, type PropType } from 'vue';

import { linkMarkup, parseInsertedLink, type PendingDocumentLink } from './link-helper';

import c2c from '@/js/apis/c2c';
import type { MatchedDocument } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  excerptParts,
  lineTokens,
  pickWord,
  wikiLinkFor,
  type EditorSuggestion,
  type Token,
} from '@/js/link-suggestions';
import { parseSiteDocumentAddress } from '@/js/site-links';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the types a link points to most, searched at once (the results come grouped by type)
const DOCUMENT_TYPES = ['waypoint', 'route', 'article', 'book', 'area', 'outing'];

const props = defineProps({
  // the documents associated with the edited one: proposed first
  documents: {
    type: Array as PropType<C2cDocument[]>,
    default: () => [],
  },
});

const emit = defineEmits<{
  insert: [written: string, pending: PendingDocumentLink | null];
  // a suggestion changed: the link to write in place of the text from start to end
  replace: [start: number, end: number, written: string];
}>();

const { $gettext, $documentUtils, $language } = useGlobalProperties();

// the ids of this dialog: one per text field of the form, all kept in the page
const uid = useId();

const modal = useTemplateRef<{ show(): void; hide(): void }>('modal');
const search = useTemplateRef<{ focus(): void }>('search');
const urlInput = useTemplateRef<HTMLInputElement>('urlInput');
const wordsList = useTemplateRef<HTMLElement>('wordsList');

// the search is mounted again at each opening, with the words selected then
const shown = ref(false);
const tab = ref<'document' | 'address'>('document');
const initialText = ref('');
const target = ref<C2cDocument | null>(null);
const url = ref('');
const label = ref('');

const loadAssociated = () => Promise.resolve(props.documents);

function pick(document: C2cDocument) {
  target.value = document;
}

const targetTitle = computed(() => (target.value ? $documentUtils.getDocumentTitle(target.value) : ''));

// the document of an address of the site, and its link and title once the API gave them
const address = computed(() => parseSiteDocumentAddress(url.value));
const resolved = ref<{ documentId: number; link: string; title: string } | null>(null);

// the document of the address typed, read once per address (the one asked for, or got)
let resolving: number | null = null;

function resolve(current: ReturnType<typeof parseSiteDocumentAddress>) {
  if (!current || resolved.value?.documentId === current.documentId || resolving === current.documentId) {
    return;
  }
  resolved.value = null;
  resolving = current.documentId;
  const done = () => {
    if (resolving === current.documentId) {
      resolving = null;
    }
  };
  c2c.getDocumentLink(current.documentId, $language.current).then(
    (response) => {
      done();
      // the address may have changed meanwhile
      if (address.value?.documentId !== current.documentId) {
        return;
      }
      const doc = response.data;
      resolved.value = {
        documentId: current.documentId,
        link: doc.link,
        title: $documentUtils.getDocumentTitle({
          type: doc.document_type,
          title: doc.title,
          title_prefix: doc.title_prefix,
        }),
      };
    },
    // unknown, or the API failing: written as a web link, made internal later if the API answers then
    done
  );
}

watch(address, resolve);

const defaultLabel = computed(() => {
  if (tab.value === 'document') {
    return targetTitle.value || $gettext('The title of the document');
  }
  return (address.value && resolved.value?.title) || $gettext('text to display');
});

const link = computed(() =>
  linkMarkup({
    tab: tab.value,
    target: target.value ? { type: target.value.type, document_id: target.value.document_id } : null,
    targetPath: target.value ? $documentUtils.getDocumentType(target.value.type) + 's' : null,
    targetTitle: targetTitle.value,
    url: url.value,
    address: address.value,
    resolved: resolved.value?.documentId === address.value?.documentId ? resolved.value : null,
    label: label.value,
  })
);

// changing a suggestion of the Missing links panel: its text, the places of its name, the one chosen, the words
type Change = {
  text: string;
  suggestion: EditorSuggestion;
  places: [number, number][];
  place: number;
  words: [number, number];
  tokens: Token[];
};
const change = ref<Change | null>(null);

const asDocument = (document: MatchedDocument): C2cDocument => ({
  document_id: document.document_id,
  type: document.document_type ?? undefined,
  title: document.title,
  title_prefix: document.title_prefix,
  waypoint_type: document.waypoint_type ?? undefined,
  elevation: document.elevation ?? undefined,
});

const loadChangeDocuments = () => {
  const suggested = asDocument(change.value!.suggestion.target);
  return Promise.resolve([
    suggested,
    ...props.documents.filter((document) => document.document_id !== suggested.document_id),
  ]);
};

const inWords = (token: Token) =>
  !!change.value && token.start >= change.value.words[0] && token.end <= change.value.words[1];

function pickToken(token: Token) {
  const picked = change.value && pickWord(change.value.tokens, change.value.words, token);
  if (picked) {
    change.value!.words = picked;
  }
}

function movePlace(i: number) {
  const current = change.value!;
  current.place = i;
  current.words = [...current.places[i]!];
  current.tokens = lineTokens(current.text, current.words[0], current.words[1]);
}

const placeExcerpts = computed(() =>
  (change.value?.places ?? []).map(([start, end]) => excerptParts(change.value!.text, start, end, 40))
);

const written = computed(() => {
  if (change.value) {
    const document = target.value;
    if (!document?.document_id) {
      return '';
    }
    const words = change.value.text.slice(...change.value.words);
    return wikiLinkFor({ document_id: document.document_id, document_type: document.type }, words);
  }
  return link.value?.written ?? '';
});

/** Open the dialog on the selected words: an address goes to the web tab, other words are searched */
function show(selected?: string | null) {
  change.value = null;
  const inserted = parseInsertedLink(selected ?? '');
  tab.value = inserted.tab;
  url.value = inserted.url;
  initialText.value = inserted.search;
  label.value = inserted.label;
  target.value = null;
  resolved.value = null;
  // the same address as at the last opening: the watcher does not run, its document is read again here (unless
  // still asked for: its answer comes)
  resolve(address.value);
  shown.value = true;
  modal.value!.show();
  nextTick(() => (tab.value === 'document' ? search.value?.focus?.() : urlInput.value?.focus()));
}

/** Open the dialog on a suggestion of the Missing links panel: another document, other words, another place */
function showChange(text: string, suggestion: EditorSuggestion) {
  change.value = {
    text,
    suggestion,
    places: [[suggestion.start, suggestion.end], ...suggestion.mentions],
    place: 0,
    words: [suggestion.start, suggestion.end],
    tokens: lineTokens(text, suggestion.start, suggestion.end),
  };
  tab.value = 'document';
  initialText.value = '';
  label.value = '';
  target.value = asDocument(suggestion.target);
  shown.value = true;
  modal.value!.show();
  // the words, not the search: on a phone, the search would open full screen over the words and the places
  nextTick(() => wordsList.value?.querySelector<HTMLElement>('.word.is-selected')?.focus());
}

function hide() {
  modal.value!.hide();
}

function insert() {
  if (change.value) {
    if (written.value) {
      emit('replace', change.value.words[0], change.value.words[1], written.value);
    }
    hide();
    return;
  }
  if (!link.value) {
    return;
  }
  emit('insert', link.value.written, link.value.pending);
  hide();
}

defineExpose({ show, showChange });
</script>

<style scoped>
.words {
  line-height: 2;

  .word {
    border: 1px solid transparent;
    border-radius: 3px;
    background: none;
    color: inherit;
    font: inherit;
    padding: 0 0.15rem;
    cursor: pointer;

    &.is-selected {
      border-color: var(--c2c-link);
      background: color-mix(in srgb, var(--c2c-link) 18%, transparent);
    }

    &:disabled {
      cursor: default;
      opacity: 0.6;
    }
  }
}

.place {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  margin: 0.25rem 0 0;
}

fieldset {
  border: 0;
  padding: 0;
  margin-inline: 0;
}

.target {
  margin-top: 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.written code {
  display: block;
  overflow-wrap: anywhere;
  margin-top: 0.25rem;
}
</style>
