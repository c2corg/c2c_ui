<template>
  <!-- no title bar: Cancel is the one way out (no close button besides it) -->
  <modal-card ref="modal" :label="title" @hide="emit('cancel')">
    <h2 class="title is-4">{{ title }}</h2>

    <h3 class="title is-6 mb-2" v-translate>Another document</h3>
    <p class="mb-2">
      <link-suggestion-target :document="target" />
      <span v-if="target.document_id === suggestion.target.document_id" class="tag is-light ml-1" v-translate>
        suggested
      </span>
    </p>
    <input-document
      :document-type="['waypoint', 'route']"
      :model-value="null"
      :placeholder="$gettext('Search a waypoint or a route')"
      @add="pick"
    />

    <template v-if="mentions.length > 1">
      <h3 class="title is-6 mt-4 mb-2" v-translate>Another mention</h3>
      <p class="help mb-2" v-translate>One link per document: choose where it goes.</p>
      <label v-for="(other, i) of mentions" :key="i" class="radio mention">
        <input type="radio" name="link-suggestion-mention" :checked="i === where" @change="move(i)" />
        <span class="excerpt is-size-7">
          <span class="field-name">{{ $gettext(other[0]) }}</span>
          <link-suggestion-excerpt :parts="mentionParts(other)" />
        </span>
      </label>
    </template>

    <h3 class="title is-6 mt-4 mb-2" v-translate>Other words</h3>
    <p class="help mb-2" v-translate>
      Click a word to extend the link to it; click its first or last word to take it out.
    </p>
    <p class="words is-size-7">
      <template v-for="(token, i) of tokens" :key="i">
        <button
          v-if="token.word"
          type="button"
          class="word"
          :class="{ 'is-selected': isSelected(token), 'in-link': token.inLink }"
          :aria-pressed="isSelected(token)"
          :disabled="token.inLink"
          :title="token.inLink ? $gettext('Already in a link') : undefined"
          @click="click(token)"
        >
          {{ token.text }}</button><template v-else>{{ token.text }}</template>
      </template>
    </p>
    <p class="excerpt is-size-7 mt-2">
      <span class="field-name" v-translate>will write</span>
      {{ preview.before }}<span class="written">{{ preview.words }}</span
      >{{ preview.after }}
    </p>

    <template #footer>
      <button class="button" @click="modal?.hide()" v-translate>Cancel</button>
      <button class="button is-primary" :disabled="locked" @click="confirm" v-translate>Apply the correction</button>
    </template>
  </modal-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue';

import LinkSuggestionExcerpt from './LinkSuggestionExcerpt.vue';
import LinkSuggestionTarget from './LinkSuggestionTarget.vue';
import { paragraphParts, pickWord, tokenize, wikiLink, type TextParts, type Token } from './link-suggestions';

import type { LinkSuggestion, LinkSuggestionApplyItem, SuggestedDocument } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{
  suggestion: LinkSuggestion;
  // the texts of the locale, {field: text}
  fields: Record<string, string | null>;
  // the mention chosen first: another one than the suggested place ([field, start, end])
  at?: [string, number, number] | null;
  // a decision pending behind the dialog: the correction waits for its answer
  locked?: boolean;
}>();

const emit = defineEmits<{ cancel: []; apply: [item: LinkSuggestionApplyItem, target: SuggestedDocument] }>();

const { $documentUtils, $gettext } = useGlobalProperties();

const title = computed(() => $gettext('Correct « %{words} »', { words: props.suggestion.matched }));

const modal = useTemplateRef<{ show: () => void; hide: () => void }>('modal');
onMounted(() => modal.value?.show());

type Mention = [string, number, number];

// the suggested place first, then the other mentions of the name (those of a text loaded)
const mentions = computed<Mention[]>(() =>
  [
    [props.suggestion.field, props.suggestion.start, props.suggestion.end] as Mention,
    ...props.suggestion.mentions,
  ].filter(([field]) => typeof props.fields[field] === 'string')
);

const target = ref<SuggestedDocument>(props.suggestion.target);
const chosen = props.at
  ? mentions.value.findIndex(([field, start]) => field === props.at![0] && start === props.at![1])
  : -1;
const where = ref(Math.max(0, chosen));
const selection = ref<[number, number]>(
  chosen > 0 ? [mentions.value[chosen]![1], mentions.value[chosen]![2]] : [props.suggestion.start, props.suggestion.end]
);

const mention = computed<Mention>(() => mentions.value[where.value] ?? mentions.value[0]);
const text = computed(() => props.fields[mention.value[0]] ?? '');
const tokens = computed(() => tokenize(text.value, mention.value[1], mention.value[2]));

const mentionParts = ([field, start, end]: Mention): TextParts => paragraphParts(props.fields[field] ?? '', start, end);

const preview = computed<TextParts>(() => {
  const [start, end] = selection.value;
  const parts = paragraphParts(text.value, start, end);
  return { ...parts, words: wikiLink(target.value, parts.words) };
});

function pick(document: C2cDocument) {
  if (document.document_id === undefined) {
    return;
  }
  target.value = {
    document_id: document.document_id,
    document_type: document.type ?? null,
    title: $documentUtils.getDocumentTitle(document),
    title_prefix: null,
    waypoint_type: document.waypoint_type ?? null,
  };
}

function move(i: number) {
  where.value = i;
  selection.value = [mention.value[1], mention.value[2]];
}

const isSelected = (token: Token) => token.start >= selection.value[0] && token.end <= selection.value[1];

function click(token: Token) {
  const picked = pickWord(tokens.value, selection.value, token);
  if (picked) {
    selection.value = picked;
  }
}

function confirm() {
  const item: LinkSuggestionApplyItem = { id: props.suggestion.id };
  const [field, start, end] = mention.value;
  const moved = field !== props.suggestion.field || start !== props.suggestion.start;
  const words = selection.value[0] !== start || selection.value[1] !== end;
  if (moved || words) {
    item.field = field;
    [item.start, item.end] = selection.value;
  }
  if (target.value.document_id !== props.suggestion.target.document_id) {
    item.target_id = target.value.document_id;
  }
  emit('apply', item, target.value);
}
</script>

<style scoped>
.mention {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin: 0 0 0.4rem;
}

.excerpt,
.words {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.field-name {
  color: var(--c2c-grey);
  margin-right: 0.5rem;
  font-variant: small-caps;
}

/* buttons for the keyboard, laid out as the words of the text */
.word {
  display: inline;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  white-space: inherit;
  cursor: pointer;
  border-radius: 3px;
}

.word:hover,
.word:focus-visible {
  outline: 1px solid var(--c2c-link);
}

.word.is-selected {
  background: var(--c2c-primary-light);
  font-weight: 600;
}

.word.in-link {
  cursor: not-allowed;
  opacity: 0.5;
}

.written {
  background: color-mix(in srgb, var(--c2c-green) 15%, transparent);
  font-family: monospace;
}
</style>
