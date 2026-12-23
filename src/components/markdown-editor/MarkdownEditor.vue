<template>
  <div class="markdown-editor" :class="{ 'is-active': focus, fullScreen: fullScreen }" :style="fullScreenStyle">
    <div class="button-bar">
      <div class="buttons has-addons is-pulled-right">
        <editor-button
          icon="question-circle"
          :tooltip="$gettext('help')"
          href="https://www.camptocamp.org/articles/151910"
          target="_blank"
        />

        <span>&nbsp;</span>

        <editor-button
          :icon="fullScreen ? 'compress' : 'expand'"
          :tooltip="fullScreen ? $gettext('Leave fullscreen') : $gettext('Toggle fullscreen')"
          @click="fullScreen = !fullScreen"
        />
      </div>

      <div class="buttons has-addons">
        <editor-button icon="bold" :disabled="preview" @click="handleBold" :tooltip="$gettext('strong text')" />
        <editor-button icon="italic" :disabled="preview" @click="handleItalic" :tooltip="$gettext('emphasized text')" />
        <editor-button icon="heading" :disabled="preview" @click="handleHeading" :tooltip="$gettext('Heading')" />

        <span>&nbsp;</span>

        <editor-button
          icon="image"
          :disabled="preview"
          :class="{ 'is-selected': panel === 'image' }"
          @click="togglePanel('image')"
          :tooltip="$gettext('Insert image')"
        />
        <editor-button icon="link" :disabled="preview" @click="handleLink" :tooltip="$gettext('Insert link')" />
        <!-- the names of waypoints and routes to link in this text (a button, not a link: focusable, expanded) -->
        <button
          v-if="hasLinkSuggestions"
          type="button"
          class="button has-text-primary missing-links-button"
          :class="{ 'is-selected': panel === 'links' }"
          :disabled="preview"
          :aria-expanded="panel === 'links'"
          :aria-label="missingLinksLabel"
          :title="missingLinksLabel"
          @click="togglePanel('links')"
        >
          <span class="icon"><fa-icon icon="lightbulb" /></span>
          <span v-if="suggestionsStatus === 'loading' && !fieldSuggestions.length" class="icon is-small">
            <fa-icon icon="spinner" spin />
          </span>
          <span v-else-if="suggestionsStatus === 'error'" class="count is-unavailable">!</span>
          <span v-else class="count" :class="{ 'is-zero': !fieldSuggestions.length }">
            {{ fieldSuggestions.length }}
          </span>
        </button>
        <editor-button
          icon="grin"
          :disabled="preview"
          :class="{ 'is-selected': panel === 'emoji' }"
          @click="togglePanel('emoji')"
          :tooltip="$gettext('Insert emoji')"
        />

        <span>&nbsp;</span>

        <editor-button
          icon="hashtag"
          :disabled="preview"
          @click="handleHashtag"
          :tooltip="$gettext('Pitch description tag')"
        />
        <editor-button icon="list-ul" :disabled="preview" @click="handleListUl" :tooltip="$gettext('Unordered list')" />
        <editor-button icon="list-ol" :disabled="preview" @click="handleListOl" :tooltip="$gettext('Ordered list')" />
        <editor-button icon="code" :disabled="preview" @click="handleCode" :tooltip="$gettext('Unformatted text')" />
        <editor-button icon="comment" :disabled="preview" @click="handleQuote" :tooltip="$gettext('Quote')" />

        <span>&nbsp;</span>

        <editor-button
          :icon="preview ? 'code' : 'eye'"
          :text="preview ? $gettext('Back to code') : $gettext('Preview')"
          @click="preview = !preview"
        />
      </div>
    </div>

    <!-- the images of the document: a click inserts one, with its id -->
    <div v-if="panel === 'image' && !preview" class="helper-panel">
      <div v-if="images.length !== 0" class="choices">
        <button
          v-for="image of images"
          :key="image.document_id"
          type="button"
          class="image-choice"
          :title="imageTitle(image)"
          @click="insertImage(image)"
        >
          <thumbnail :img="image" size="SI" :alt="imageTitle(image)" loading="lazy" />
        </button>
      </div>
      <p v-else class="note">
        {{ $gettext('This document has no image yet. Add them from its page (“Add images”), then insert them here.') }}
      </p>
      <button type="button" class="button is-small is-text" @click="insertImage(null)">
        {{ $gettext('An image of another document: insert the code, then put its number') }}
      </button>
    </div>

    <!-- the names to link: a row each, its words in their sentence, the document, and what can be done -->
    <div
      v-if="panel === 'links' && !preview"
      class="helper-panel missing-links"
      role="region"
      :aria-label="$gettext('Missing links')"
    >
      <p v-if="suggestionsStatus === 'error'" class="note">
        {{ $gettext('The suggestions are unavailable for now.') }}
        <button type="button" class="button is-small is-text" @click="linkSuggestions!.retry()">
          {{ $gettext('Retry') }}
        </button>
      </p>
      <p v-else-if="!fieldSuggestions.length" class="note">
        {{
          suggestionsStatus === 'loading'
            ? $gettext('Looking for the names to link…')
            : $gettext('No missing link found in this text.')
        }}
      </p>
      <ul v-else class="suggestion-list">
        <li v-for="suggestion of fieldSuggestions" :key="suggestionKey(suggestion)" class="suggestion">
          <p class="excerpt">
            {{ excerptOf(suggestion).before }}<strong>{{ excerptOf(suggestion).words }}</strong
            >{{ excerptOf(suggestion).after }}
          </p>
          <div class="suggestion-row">
            <p class="suggestion-target">
              <icon-waypoint-type
                v-if="suggestion.target.waypoint_type"
                :waypoint-type="suggestion.target.waypoint_type"
                class="has-text-primary"
              />
              <icon-document
                v-else
                :document-type="$documentUtils.getDocumentType(suggestion.target.document_type ?? undefined)"
                class="has-text-primary"
              />
              <span>
                <strong>{{ targetTitle(suggestion) }}</strong>
                <span v-if="targetDetails(suggestion)" class="details">{{ targetDetails(suggestion) }}</span>
              </span>
            </p>
            <div class="buttons are-small">
              <button type="button" class="button is-primary" @click="linkSuggestion(suggestion)">
                {{ $gettext('Link') }}
              </button>
              <button type="button" class="button" @click="changeSuggestion(suggestion)">
                {{ $gettext('Change…') }}
              </button>
              <button type="button" class="button" @click="showSuggestion(suggestion)">
                {{ $gettext('Show') }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </div>
    <p class="is-sr-only" aria-live="polite">{{ announcement }}</p>

    <div v-if="panel === 'emoji' && !preview" class="helper-panel">
      <div class="choices">
        <button
          v-for="(codePoint, name) of smileys"
          :key="name"
          type="button"
          class="emoji-choice"
          :title="`:${name}:`"
          @click="insertEmoji(name)"
        >
          {{ toCharacter(codePoint) }}
        </button>
      </div>
      <div class="choices">
        <button
          v-for="activity of activities"
          :key="activity"
          type="button"
          class="emoji-choice"
          :title="`:${activity}:`"
          @click="insertEmoji(activity)"
        >
          <icon-activity :activity="activity" />
        </button>
      </div>
    </div>

    <div class="markdown-editor-content">
      <textarea
        ref="textarea"
        class="textarea"
        :placeholder="placeholder"
        @input="onInput"
        @change="onInput"
        @paste="onPaste"
        @focus="focus = true"
        @blur="focus = false"
      />

      <markdown class="preview" v-if="preview && !cookerPromise.error" :content="cooked" />

      <div
        v-if="preview && cookerPromise.error"
        class="preview-error has-background-danger has-text-warning has-text-weight-bold"
        v-translate
      >
        Oups! something went wrong...
      </div>
    </div>

    <link-helper ref="linkWindow" :documents="documents" @insert="insertLink" @replace="replaceSuggestion" />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, markRaw, nextTick, onMounted, ref, useTemplateRef, watch, type PropType } from 'vue';

import EditorButton from './EditorButton.vue';
import LinkHelper from './LinkHelper.vue';
import { activities, smileys, toCharacter } from './emojis';
import type { PendingDocumentLink } from './link-helper';
import Selection from './selection';

import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { LINK_SUGGESTIONS } from '@/js/composables/link-suggestions';
import { useVisibleArea } from '@/js/composables/visible-area';
import cooker from '@/js/cooker';
import type { Image } from '@/js/image-urls';
import { excerptParts, remap, wikiLinkFor, type EditorSuggestion } from '@/js/link-suggestions';
import { parseSiteDocumentAddress, wikilink, type SiteDocumentAddress } from '@/js/site-links';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// an image document associated to the edited one: its title is the legend
type EditorImage = Image & { locales?: { title?: string | null }[] };

const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
  placeholder: {
    type: String,
    default: undefined,
  },
  // the images of the edited document, offered by the image button
  images: {
    type: Array as PropType<EditorImage[]>,
    default: () => [],
  },
  // the documents associated with the edited one, proposed first by the link button
  documents: {
    type: Array as PropType<C2cDocument[]>,
    default: () => [],
  },
  // the field of the document it edits (description...): its names to link are listed by the Missing links button
  suggestionField: {
    type: String,
    default: null,
  },
});

const emit = defineEmits(['update:modelValue']);

const { $gettext, $documentUtils, $language } = useGlobalProperties();

const focus = ref(false);
const preview = ref(false);
const fullScreen = ref(false);
// in full screen, the editor fills what the on-screen keyboard leaves visible: its buttons stay on the screen
const visibleArea = useVisibleArea(fullScreen);
const fullScreenStyle = computed(
  () => visibleArea.value && { top: `${visibleArea.value.top}px`, height: `${visibleArea.value.height}px` }
);
// the helper open under the buttons
const panel = ref<'image' | 'emoji' | 'links' | null>(null);
const cookerPromise = ref<ReturnType<typeof cooker.cook> & { loading?: boolean; error?: unknown }>(
  {} as ReturnType<typeof cooker.cook>
);
const textarea = useTemplateRef<HTMLTextAreaElement>('textarea');
const linkWindow = useTemplateRef<{
  show(selected?: string | null): void;
  showChange(text: string, suggestion: EditorSuggestion): void;
}>('linkWindow');
// a helper around the textarea, not state to observe
let selection: Selection;

const cooked = computed(() => {
  if (!cookerPromise.value) {
    return null;
  }

  return cookerPromise.value.loading ? '<em>Loading...</em>' : (cookerPromise.value.response?.data.value as string);
});

// the textarea may be gone: a focused one removed with its form (back button) still fires change
function onInput() {
  if (textarea.value) {
    emit('update:modelValue', textarea.value.value);
  }
}

watch(preview, () => {
  if (!preview.value) {
    return;
  }

  cookerPromise.value = cooker.cook({ value: props.modelValue });
});

// the value given back by the parent for each typed key is the one already there: set again, the caret would jump
watch(
  () => props.modelValue,
  () => {
    if (textarea.value!.value !== props.modelValue) {
      textarea.value!.value = props.modelValue;
    }
  }
);

// the browser moves the visible area to show the caret, and the editor follows it: its text scrolls by as much, to
// stay where it is on the screen (the caret would go under the keyboard). From the scroll before the new height: at the
// end of the text, the browser already reduces it when the textarea grows (keyboard closed)
watch(visibleArea, async (area, previous) => {
  if (area && previous && area.top !== previous.top) {
    const scrollTop = textarea.value!.scrollTop + area.top - previous.top;
    await nextTick();
    if (textarea.value) {
      textarea.value.scrollTop = scrollTop;
    }
  }
});

onMounted(() => {
  textarea.value!.value = props.modelValue;
  selection = markRaw(new Selection(textarea.value!, onInput));
});

// give back focus to textarea: event may have given focus to a button
function focusTextarea() {
  textarea.value!.focus();
}

function handleSimpleMarkdownTag(tag: string, defaultChunk: string) {
  const tagLength = tag.length;

  if (selection.isSurroundedBy(tag, tag)) {
    // remove tag
    const chunk = selection.text;
    selection.set(selection.start - tagLength, selection.end + tagLength);
    selection.setText(chunk);
  } else {
    // add tag
    const chunk = selection.isEmpty ? defaultChunk : selection.text;
    selection.setText(chunk, tag, tag);
  }

  focusTextarea();
}

function handleBlockMarkdownTag(tag: string, defaultChunk = '') {
  selection.expandToEntireLine();

  if (selection.isEmpty) {
    selection.setText(defaultChunk);
    selection.set(selection.start + tag.length);
  } else if (selection.linesStartsWith(tag)) {
    selection.removeLinePrefix(tag);
    selection.set(selection.start);
  } else {
    selection.addLinePrefix(tag);
    selection.set(selection.start + tag.length);
  }

  focusTextarea();
}

function handleBold() {
  handleSimpleMarkdownTag('**', $gettext('strong text'));
}

function handleItalic() {
  handleSimpleMarkdownTag('_', $gettext('emphasized text'));
}

function handleHeading() {
  const defaultChunk = $gettext('heading text');

  selection.expandToEntireLine();

  if (selection.text.startsWith('#')) {
    selection.replace(/^#+ */, '');
  } else {
    const chunk = selection.isEmpty ? defaultChunk : selection.text;
    selection.setText(chunk, '## ');
  }

  focusTextarea();
}

function handleLink() {
  linkWindow.value!.show(selection.text);
}

// what the link dialog wrote, in place of the selection; an address of the site whose document the API did not give
// yet becomes [[type/id|label]] when it does
function insertLink(written: string, pending: PendingDocumentLink | null) {
  const start = selection.start;
  selection.setText(written);
  selection.set(start + written.length);
  if (pending) {
    linkDocumentLater(start, written, pending.address, pending.label);
  }
  focusTextarea();
}

// The full address of a page of a document of the site, pasted: written [[type/id|title]], as the other links to
// documents (it then opens in the site, in the language of the reader). Pasted as is first; replaced once the API
// gives the document's link and title, if it is still there as pasted. In the parentheses of a [label](...), it is
// left as written.
function onPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text/plain') ?? '';
  const address = parseSiteDocumentAddress(text);
  if (!address || textarea.value!.value.slice(0, selection.start).endsWith('](')) {
    return;
  }
  event.preventDefault();
  const written = text.trim();
  const start = selection.start;
  selection.setText(written);
  selection.set(start + written.length);
  linkDocumentLater(start, written, address, null);
}

// the text written at `start`, if still there, becomes [[link|label]] (label: the title of the document by default);
// the API failing or the document unknown: left as written
function linkDocumentLater(start: number, written: string, address: SiteDocumentAddress, label: string | null) {
  c2c.getDocumentLink(address.documentId, $language.current).then(
    (response) => {
      const area = textarea.value;
      if (!area || area.value.slice(start, start + written.length) !== written) {
        return;
      }
      const doc = response.data;
      const title =
        label ??
        $documentUtils.getDocumentTitle({ type: doc.document_type, title: doc.title, title_prefix: doc.title_prefix });
      const link = wikilink(doc.link, address.anchor, title ?? '');
      // the caret after it moves with it
      const caret = area.selectionStart;
      area.value = area.value.slice(0, start) + link + area.value.slice(start + written.length);
      const shifted = caret >= start + written.length ? caret + link.length - written.length : caret;
      area.setSelectionRange(shifted, shifted);
      if (changing) {
        changingSteps.push(area.value);
      }
      onInput();
    },
    // the API failing, the document unknown: the address stays as written
    () => undefined
  );
}

// the names to link of the edited language (the edition views provide them), those of this field
const linkSuggestions = inject(LINK_SUGGESTIONS, null);
const suggestionsStatus = computed(() => linkSuggestions?.status.value ?? 'skipped');
const hasLinkSuggestions = computed(
  () => !!linkSuggestions && !!props.suggestionField && suggestionsStatus.value !== 'skipped'
);
const fieldSuggestions = computed(() =>
  linkSuggestions && props.suggestionField ? linkSuggestions.forField(props.suggestionField) : []
);
const missingLinksLabel = computed(() =>
  suggestionsStatus.value === 'error'
    ? $gettext('Missing links: unavailable')
    : $gettext('Missing links: %{count}', { count: String(fieldSuggestions.value.length) })
);
// said by the screen readers after a link, not while typing
const announcement = ref('');

const suggestionKey = (suggestion: EditorSuggestion) => `${suggestion.start}-${suggestion.target.document_id}`;
const excerptOf = (suggestion: EditorSuggestion) =>
  excerptParts(textarea.value?.value ?? props.modelValue, suggestion.start, suggestion.end);
const targetTitle = (suggestion: EditorSuggestion) =>
  $documentUtils.getDocumentTitle({
    type: suggestion.target.document_type ?? undefined,
    title: suggestion.target.title,
    title_prefix: suggestion.target.title_prefix,
  });
// a waypoint's elevation and range tell namesakes apart
function targetDetails(suggestion: EditorSuggestion): string {
  const range = suggestion.target.areas.find((area) => area.area_type === 'range')?.title;
  const elevation = suggestion.target.elevation ? `${suggestion.target.elevation} m` : null;
  return [elevation, range].filter(Boolean).join(' · ');
}

// the text from start to end becomes `written`, kept in the undo history of the browser where it can
function replaceText(start: number, end: number, written: string) {
  const area = textarea.value!;
  area.focus();
  area.setSelectionRange(start, end);
  let inserted = false;
  try {
    inserted = document.execCommand('insertText', false, written);
  } catch {
    inserted = false;
  }
  if (!inserted || area.value.slice(start, start + written.length) !== written) {
    selection.set(start, end);
    selection.setText(written);
  }
  area.setSelectionRange(start + written.length, start + written.length);
  onInput();
}

// the words still those suggested: a suggestion is only applied to the text it was found in
const stillThere = (suggestion: EditorSuggestion) =>
  textarea.value?.value.slice(suggestion.start, suggestion.end) === suggestion.matched;

// emptied first, so that the same message twice is read again
function announce(message: string) {
  announcement.value = '';
  nextTick(() => (announcement.value = message));
}

function announceLinked(title: string) {
  announce(
    $gettext('Linked to %{title}. %{count} left.', {
      title,
      count: String(fieldSuggestions.value.length),
    })
  );
}

function linkSuggestion(suggestion: EditorSuggestion) {
  if (!stillThere(suggestion)) {
    linkSuggestions!.drop(suggestion);
    return;
  }
  linkSuggestions!.drop(suggestion);
  replaceText(suggestion.start, suggestion.end, wikiLinkFor(suggestion.target, suggestion.matched));
  announceLinked(targetTitle(suggestion));
}

function showSuggestion(suggestion: EditorSuggestion) {
  const area = textarea.value!;
  area.focus();
  area.setSelectionRange(suggestion.start, suggestion.end);
}

// the suggestion being changed in the link dialog, the text it was opened on, and the text after each pasted address
// that became a link meanwhile (one edit each: a place follows them one by one)
let changing: EditorSuggestion | null = null;
let changingText = '';
let changingSteps: string[] = [];

function followChanges(suggestion: EditorSuggestion): EditorSuggestion | undefined {
  const texts = [changingText, ...changingSteps, textarea.value!.value];
  let moved: EditorSuggestion | undefined = suggestion;
  for (let i = 1; moved && i < texts.length; i++) {
    moved = remap([moved], texts[i - 1]!, texts[i]!)[0];
  }
  return moved;
}

function changeSuggestion(suggestion: EditorSuggestion) {
  if (!stillThere(suggestion)) {
    linkSuggestions!.drop(suggestion);
    return;
  }
  changing = suggestion;
  changingText = textarea.value!.value;
  changingSteps = [];
  linkWindow.value!.showChange(changingText, suggestion);
}

function replaceSuggestion(start: number, end: number, written: string) {
  const suggestion = changing;
  changing = null;
  if (!suggestion) {
    return;
  }
  // the text changed while the dialog was open (pasted addresses became links): the words chosen follow it, and
  // nothing is written if they were edited
  const now = textarea.value!.value;
  const moved = followChanges({ ...suggestion, start, end, mentions: [] });
  // the suggestion, where it is now
  const primary = followChanges(suggestion);
  changingSteps = [];
  if (!moved || now.slice(moved.start, moved.end) !== changingText.slice(start, end)) {
    return;
  }
  if (primary) {
    linkSuggestions!.drop(primary);
  }
  replaceText(moved.start, moved.end, written);
  announce($gettext('Link written.'));
}

function togglePanel(name: 'image' | 'emoji' | 'links') {
  panel.value = panel.value === name ? null : name;
}

const imageTitle = (image: EditorImage) => image.locales?.[0]?.title || '';

// an image of the document: its title as the legend, the cursor after it. Without one, the code with the id to put,
// selected
function insertImage(image: EditorImage | null) {
  panel.value = null;
  selection.set(selection.start, selection.start);
  if (image) {
    const legend = imageTitle(image) || $gettext('Legend');
    selection.setText(`[img=${image.document_id} right]${legend}[/img]`, '\n\n', '\n\n');
    selection.set(selection.end + 2);
  } else {
    selection.setText('IMAGE_ID', '\n\n[img=', ` right]${$gettext('Legend')}[/img]\n\n`);
  }
  focusTextarea();
}

function insertEmoji(name: string) {
  panel.value = null;
  selection.set(selection.start, selection.start);
  selection.setText(`:${name}:`);
  selection.set(selection.end);
  focusTextarea();
}

function handleHashtag() {
  selection.expandToEntireLine();

  if (selection.isEmpty) {
    selection.setText(
      'L# | cotation | length | description\nL# | cotation | length | description\nL# | cotation | length | description'
    );
    selection.set(selection.start + 5);
  } else {
    selection.addLinePrefix('L# | ');
  }

  focusTextarea();
}

function handleListUl() {
  handleBlockMarkdownTag('* ', '* item 1\n* item 2\n* item 3');
}

function handleListOl() {
  handleBlockMarkdownTag('1. ', '1. item 1\n2. item 2\n3. item 3');
}

function handleCode() {
  if (selection.text.includes('\n')) {
    handleBlockMarkdownTag('    ');
  } else {
    // inline code mode
    handleSimpleMarkdownTag('`', $gettext('Unformatted text'));
  }
}

function handleQuote() {
  handleBlockMarkdownTag('> ', '> Citation');
}
</script>

<style scoped>
.markdown-editor {
  border: 1px solid lightgrey;
  box-shadow: none;
  transition: 300ms;
  border-radius: 3px;
  background: var(--app-surface);

  .button-bar {
    padding: 0.5rem;
    background: var(--c2c-grey-lightest);
    margin-bottom: 0;
    padding-bottom: 0;
    border-bottom: 1px dashed lightgrey;
  }

  .buttons {
    margin: 0;
  }

  .helper-panel {
    padding: 0.5rem;
    background: var(--c2c-grey-lightest);
    border-bottom: 1px dashed lightgrey;

    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
      margin-bottom: 0.25rem;
    }

    .image-choice {
      padding: 0;
      border: 2px solid transparent;
      background: none;
      cursor: pointer;

      &:hover {
        border-color: var(--c2c-color-base-c2c);
      }

      :deep(img) {
        display: block;
        height: 5rem;
        width: auto;
      }
    }

    .emoji-choice {
      font-size: 1.25rem;
      line-height: 1;
      padding: 0.25rem;
      border: 1px solid transparent;
      border-radius: 3px;
      background: none;
      cursor: pointer;

      &:hover {
        border-color: var(--app-border);
        background: var(--app-surface);
      }
    }

    .note {
      font-size: 0.875rem;
      margin-bottom: 0.25rem;
    }
  }

  .markdown-editor-content {
    position: relative;
  }

  .missing-links-button {
    gap: 0.25rem;

    &.is-selected {
      background: var(--c2c-hover-background);
    }

    .count {
      min-width: 1.25rem;
      height: 1.25rem;
      padding: 0 0.3rem;
      border-radius: 0.625rem;
      background: var(--c2c-color-base-c2c);
      color: #1d1200;
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1.25rem;
      text-align: center;

      &.is-zero,
      &.is-unavailable {
        background: var(--c2c-grey-lighter);
        color: var(--c2c-grey-dark);
      }
    }
  }

  .missing-links {
    .suggestion-list {
      display: grid;
      gap: 0.375rem;
      max-height: 20rem;
      overflow-y: auto;
    }

    .suggestion {
      padding: 0.375rem 0.5rem;
      border: 1px solid var(--app-border);
      border-radius: 3px;
      background: var(--app-surface);
    }

    .excerpt {
      font-size: 0.875rem;
      color: var(--app-text-muted);
      margin-bottom: 0.25rem;
      overflow-wrap: anywhere;
    }

    .suggestion-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      align-items: center;
      justify-content: space-between;
    }

    .suggestion-target {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      margin: 0;

      .details {
        margin-left: 0.5rem;
        font-size: 0.875rem;
        color: var(--app-text-muted);
      }
    }

    .buttons {
      margin: 0;

      .button {
        margin-bottom: 0;
      }
    }
  }

  textarea,
  textarea:focus {
    font-family: monospace;
    border: 0;
    box-shadow: none;
    min-height: 100px;
  }

  .preview,
  .preview-error {
    padding: 0.5rem;
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    width: 100%;
    background: var(--app-preview-background);
    overflow-y: auto;
  }
}

.is-active {
  border: 1px solid #66afe9;
  box-shadow:
    inset 0 1px 1px rgba(0, 0, 0, 0.075),
    0 0 8px rgba(102, 175, 233, 0.6);
  transition: 300ms;
}

.fullScreen {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 999;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  /* follows the visible area at once */
  transition: none;

  .markdown-editor-content {
    flex-grow: 1;
    min-height: 0;

    textarea {
      height: 100%;
      resize: None;
      max-height: None;
      /* the end of the text reached, the page behind does not scroll */
      overscroll-behavior: contain;
    }
  }
}
</style>
