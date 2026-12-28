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
        <editor-button
          icon="link"
          :disabled="preview"
          @click="handleLink"
          :tooltip="$gettext('Insert link (Ctrl+Space on selected words)')"
        />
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
      <template v-else-if="!fieldSuggestions.length">
        <p class="note">
          {{
            suggestionsStatus === 'loading'
              ? $gettext('Looking for the names to link…')
              : $gettext('No missing link found in this text.')
          }}
        </p>
        <!-- one link by document for all the fields: where that of a name written here is -->
        <template v-if="suggestionsStatus === 'ready' && elsewhere.length">
          <p class="note">{{ $gettext('One link per document is enough:') }}</p>
          <ul class="note elsewhere">
            <li v-for="name of elsewhere" :key="`${name.field}-${name.name}`">{{ elsewhereText(name) }}</li>
          </ul>
        </template>
      </template>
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
              <button type="button" class="button is-primary" @click="linkSuggestion(suggestion, onTouchScreen())">
                {{ $gettext('Link') }}
              </button>
              <button type="button" class="button" @click="changeSuggestion(suggestion, onTouchScreen())">
                {{ $gettext('Change…') }}
              </button>
              <button type="button" class="button" @click="showSuggestion(suggestion)">
                {{ $gettext('Show') }}
              </button>
            </div>
          </div>
        </li>
      </ul>
      <label v-if="linkSuggestions" class="checkbox underline-switch">
        <input type="checkbox" :checked="underlinesOn" @change="onUnderlinesSwitch" />
        {{ $gettext('Underline the names to link in the text') }}
      </label>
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
        :aria-autocomplete="listOpen ? 'list' : undefined"
        :aria-controls="listOpen ? listId : undefined"
        :aria-activedescendant="listActiveId"
        @input="onTextareaInput"
        @change="onInput"
        @paste="onPaste"
        @focus="onTextareaFocus"
        @blur="onTextareaBlur"
        @touchstart.passive="onTextareaTouchstart"
        @touchend="onTextareaTouchend"
        @click="onTextareaClick"
        @keydown="onTextareaKeydown"
        @keyup="onTextareaKeyup"
        @scroll="placeOverlay"
      />

      <!-- the names to link, underlined: a copy of the text over the textarea, its letters transparent -->
      <div v-if="showUnderlines" ref="overlay" class="link-underlines" aria-hidden="true" :style="overlayStyle">
        <template v-for="(part, i) of overlayTextParts" :key="i">
          <mark
            v-if="part.suggestion"
            :data-start="part.suggestion.start"
            :class="{ 'is-current': card && card.start === part.suggestion.start }"
            >{{ part.text }}</mark><template v-else>{{ part.text }}</template>
        </template>
      </div>

      <!-- the selected words to link, while the focus is in the search field of the list: a browser may then not show
           the selection of the textarea -->
      <div v-if="listSelected" ref="selectionOverlay" class="link-underlines" aria-hidden="true" :style="overlayStyle">
        {{ text.slice(0, listSelected.start) }}<mark class="is-linked">{{ listSelected.words }}</mark
        >{{ text.slice(listSelected.end) }}
      </div>

      <!-- clicked or Alt+Enter on underlined words: what they would link to. On a phone, a bar at the bottom -->
      <div
        v-if="card"
        ref="cardElement"
        class="link-card"
        :class="{ 'is-bar': isPhone }"
        role="dialog"
        :aria-label="$gettext('Missing link')"
        :style="isPhone ? barStyle : cardStyle"
        @keydown.esc.stop="closeCard(true)"
        @mousedown="keepTheKeyboard"
      >
        <p class="suggestion-target">
          <icon-waypoint-type
            v-if="card.target.waypoint_type"
            :waypoint-type="card.target.waypoint_type"
            class="has-text-primary"
          />
          <icon-document
            v-else
            :document-type="$documentUtils.getDocumentType(card.target.document_type ?? undefined)"
            class="has-text-primary"
          />
          <span>
            <strong>{{ targetTitle(card) }}</strong>
            <span v-if="targetDetails(card)" class="details">{{ targetDetails(card) }}</span>
          </span>
        </p>
        <code v-if="!isPhone" class="written">{{ wikiLinkFor(card.target, card.matched) }}</code>
        <div class="buttons are-small">
          <button ref="cardLink" type="button" class="button is-primary" @click="linkFromCard">
            {{ $gettext('Link') }}
          </button>
          <button type="button" class="button" @click="changeFromCard">{{ $gettext('Change…') }}</button>
        </div>
        <p v-if="!isPhone" class="hint">{{ $gettext('Alt+Enter in the text, Esc to close') }}</p>
      </div>

      <!-- [[ typed, or Ctrl+Space on selected words: the documents to link (wikilink-autocomplete.ts). On a phone, a bar above the keyboard -->
      <wikilink-list
        v-if="listOpen"
        ref="wikilinkList"
        :id="listId"
        :groups="listGroups"
        :active-id="listActiveId"
        :status="listStatus"
        :query="listQuery"
        :searchable="!!listSelected"
        :phone="isPhone"
        :title="listTitle"
        :style="isPhone ? barStyle : listStyle"
        @pick="pickFromList"
        @close="closeListToText"
        @search="searchList"
        @keydown="onSearchKeydown"
        @focusout="onSearchBlur"
      />

      <!-- over the text at once, before the animation appears: a change made meanwhile would not be in the preview -->
      <div v-if="preview && cookerPromise.loading" class="preview"><loading-animation small /></div>
      <markdown class="preview" v-else-if="preview && !cookerPromise.error" :content="cooked" />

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
import {
  computed,
  inject,
  markRaw,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
  type PropType,
} from 'vue';

import EditorButton from './EditorButton.vue';
import LinkHelper from './LinkHelper.vue';
import WikilinkList from './WikilinkList.vue';
import { activities, smileys, toCharacter } from './emojis';
import type { PendingDocumentLink } from './link-helper';
import Selection from './selection';
import { mirrorStyle, overlayParts } from './underline-overlay';
import {
  caretBox,
  labelledLinkEnd,
  titleMatches,
  useWikilinkAutocomplete,
  type SelectedWords,
} from './wikilink-autocomplete';

import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { LINK_SUGGESTIONS } from '@/js/composables/link-suggestions';
import { readVisibleArea, useVisibleArea } from '@/js/composables/visible-area';
import cooker from '@/js/cooker';
import type { Image } from '@/js/image-urls';
import {
  excerptParts,
  remap,
  textareaText,
  wikiLinkFor,
  type EditorSuggestion,
  type NameElsewhere,
} from '@/js/link-suggestions';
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

const { $gettext, $ngettext, $documentUtils, $filters, $language, $user } = useGlobalProperties();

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

  return cookerPromise.value.response?.data.value as string;
});

// the textarea may be gone: a focused one removed with its form (back button) still fires change
function onInput() {
  if (textarea.value) {
    text.value = textarea.value.value;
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
      // a text given by the parent: the [[ being typed is looked for again
      caretMoved();
    }
    text.value = textarea.value!.value;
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
  // the copy of the underlines follows the size of the textarea (resized, full screen, the window)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => placeOverlay());
    resizeObserver.observe(textarea.value!);
  }
  placeBar();
  window.visualViewport?.addEventListener('resize', placeBar);
  window.visualViewport?.addEventListener('scroll', placeBar);
  // a browser which shrinks the page above the keyboard may only say so to the window
  window.addEventListener('resize', placeBar);
});

onBeforeUnmount(() => {
  closeList();
  clearTimeout(listAnnouncement);
  stopOutsideWatch();
  resizeObserver?.disconnect();
  window.visualViewport?.removeEventListener('resize', placeBar);
  window.visualViewport?.removeEventListener('scroll', placeBar);
  window.removeEventListener('resize', placeBar);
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
      // the [[ being typed may have moved with the text
      caretMoved();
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
const elsewhere = computed(() =>
  linkSuggestions && props.suggestionField ? linkSuggestions.elsewhere(props.suggestionField) : []
);
function elsewhereText({ name, field, linked }: NameElsewhere): string {
  // the label of the field in the form (FormField.vue)
  const params = { name, field: $filters.uppercaseFirstLetter($gettext(field)) };
  return linked
    ? $gettext('“%{name}” is already linked in “%{field}”', params)
    : $gettext('“%{name}” is suggested in “%{field}”', params);
}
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

// the text from start to end becomes `written`, kept in the undo history of the browser where it can; without the focus
// when the keyboard of a phone has to stay closed
function replaceText(start: number, end: number, written: string, withoutFocus = false) {
  const area = textarea.value!;
  if (withoutFocus) {
    const { scrollTop } = area;
    area.setRangeText(written, start, end, 'end');
    area.scrollTop = scrollTop;
    onInput();
    return;
  }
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

// a phone or a tablet: linking from the panel does not focus the text, which would open the keyboard
const onTouchScreen = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

function linkSuggestion(suggestion: EditorSuggestion, withoutFocus = false) {
  if (!stillThere(suggestion)) {
    linkSuggestions!.drop(suggestion);
    return;
  }
  linkSuggestions!.drop(suggestion);
  replaceText(suggestion.start, suggestion.end, wikiLinkFor(suggestion.target, suggestion.matched), withoutFocus);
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
let changingWithoutFocus = false;

function followChanges(suggestion: EditorSuggestion): EditorSuggestion | undefined {
  const texts = [changingText, ...changingSteps, textarea.value!.value];
  let moved: EditorSuggestion | undefined = suggestion;
  for (let i = 1; moved && i < texts.length; i++) {
    moved = remap([moved], texts[i - 1]!, texts[i]!)[0];
  }
  return moved;
}

function changeSuggestion(suggestion: EditorSuggestion, withoutFocus = false) {
  if (!stillThere(suggestion)) {
    linkSuggestions!.drop(suggestion);
    return;
  }
  changing = suggestion;
  changingWithoutFocus = withoutFocus;
  changingText = textarea.value!.value;
  changingSteps = [];
  linkWindow.value!.showChange(changingText, suggestion);
}

// The underlines and the card (docs/link-suggestions.md of v6_api, step 3): the text, as typed
const text = ref(textareaText(props.modelValue));
const overlay = useTemplateRef<HTMLElement>('overlay');
const selectionOverlay = useTemplateRef<HTMLElement>('selectionOverlay');
const cardElement = useTemplateRef<HTMLElement>('cardElement');
const cardLink = useTemplateRef<HTMLButtonElement>('cardLink');
let resizeObserver: ResizeObserver | null = null;

const underlinesOn = computed(() => linkSuggestions?.underlines.value ?? false);
// the setting read last: only for a text with names to link
const showUnderlines = computed(
  () => hasLinkSuggestions.value && !preview.value && fieldSuggestions.value.length > 0 && underlinesOn.value
);
const overlayTextParts = computed(() =>
  overlayParts(
    text.value,
    fieldSuggestions.value.filter(
      (s) =>
        text.value.slice(s.start, s.end) === s.matched &&
        // not in the [[ being typed, nor in the selected words being linked
        !(listOpen.value && s.start < listEnd() && s.end > listStart.value)
    )
  )
);
const overlayStyle = ref<Record<string, string>>({});

// a phone: a bar at the bottom of the screen (above the keyboard, if open) rather than a card the keyboard would hide
const isPhone = ref(false);
// a narrow screen, or a touch one (a phone in landscape, a tablet): an on-screen keyboard
const PHONE_QUERY = '(max-width: 599px), (pointer: coarse)';

function placeOverlay() {
  const area = textarea.value;
  if (!area) {
    return;
  }
  const copies = [overlay.value, selectionOverlay.value].filter((copy) => copy !== null);
  if (copies.length) {
    overlayStyle.value = mirrorStyle(area);
    copies.forEach((copy) => (copy.scrollTop = area.scrollTop));
  }
  placeCard();
  placeList();
}

watch([showUnderlines, text, () => fullScreen.value], () => nextTick(placeOverlay), { flush: 'post' });

function onUnderlinesSwitch(event: Event) {
  linkSuggestions?.setUnderlines((event.target as HTMLInputElement).checked);
  if (!(event.target as HTMLInputElement).checked) {
    closeCard(false);
  }
}

// the card of a suggestion: its place under its words
const card = ref<EditorSuggestion | null>(null);
// opened by a tap, the keyboard closed: linking its words does not open it
let cardByTouch = false;
const cardStyle = ref<Record<string, string>>({});
const barStyle = ref<Record<string, string>>({});

const suggestionAt = (position: number) =>
  fieldSuggestions.value.find(
    (s) => position >= s.start && position <= s.end && text.value.slice(s.start, s.end) === s.matched
  ) ?? null;

function placeCard() {
  if (!card.value || isPhone.value) {
    return;
  }
  const mark = overlay.value?.querySelector<HTMLElement>(`mark[data-start="${card.value.start}"]`);
  const content = textarea.value?.parentElement;
  if (!mark || !content) {
    return;
  }
  const words = mark.getBoundingClientRect();
  const box = content.getBoundingClientRect();
  const area = textarea.value!.getBoundingClientRect();
  // out of view, scrolled away in the textarea: hidden until it is back
  const hidden = words.bottom < area.top || words.top > area.bottom;
  const width = Math.min(320, box.width - 16);
  const left = Math.max(8, Math.min(words.left - box.left, box.width - width - 8));
  cardStyle.value = {
    top: `${words.bottom - box.top + 4}px`,
    left: `${left}px`,
    width: `${width}px`,
    visibility: hidden ? 'hidden' : 'visible',
  };
}

// in the text, or in the search field of the list
const focusInEditor = () =>
  document.activeElement === textarea.value || (!!listSelected.value && inList(document.activeElement));

// the bar of a phone: at the bottom of what the keyboard leaves visible
function placeBar() {
  // read even without a bar: it notes the sizes without a keyboard
  const visible = readVisibleArea();
  if (!(card.value || listOpen.value) || !isPhone.value || !visible) {
    return;
  }
  // with a keyboard, its top is the bottom of the visual viewport: the bar ends there, over the bottom bar of the app
  // (placed from the top of the layout viewport, as the visual one is measured: window.innerHeight, with the
  // address bar of a phone browser, is not the height a fixed `bottom` is measured from). A browser either lays the
  // page over the keyboard (the visual viewport shorter) or shrinks the page above it (the app's bottom bar then
  // above the keyboard): the text focused tells the keyboard in both cases. Without one, above the bottom bar of the
  // app (the CSS)
  const keyboard = focusInEditor() || window.innerHeight - visible.height - visible.top > 1;
  barStyle.value = keyboard
    ? { top: `${visible.top + visible.height}px`, bottom: 'auto', transform: 'translateY(-100%)' }
    : {};
}

// a pointer or the focus elsewhere than the text or the card (another field, another editor) closes it
function onOutside(event: Event) {
  const target = event.target as Node | null;
  if (target && (textarea.value?.contains(target) || cardElement.value?.contains(target))) {
    return;
  }
  closeCard(false);
}

function stopOutsideWatch() {
  document.removeEventListener('pointerdown', onOutside, true);
  document.removeEventListener('focusin', onOutside, true);
}

function openCard(suggestion: EditorSuggestion, by: 'click' | 'touch' | 'keyboard') {
  closeList();
  cardByTouch = by === 'touch';
  isPhone.value = typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;
  card.value = suggestion;
  stopOutsideWatch();
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('focusin', onOutside, true);
  nextTick(() => {
    placeCard();
    placeBar();
    followTheKeyboard();
    if (by === 'keyboard') {
      cardLink.value?.focus();
    }
  });
}

// the keyboard of a phone may still be opening (the list) or closing (the card): the bar follows it at each frame for
// a while, the events of the visual viewport not always coming at its end
function followTheKeyboard() {
  if (!isPhone.value || typeof requestAnimationFrame !== 'function') {
    return;
  }
  const until = Date.now() + 1500;
  const step = () => {
    if (!(card.value || listOpen.value) || Date.now() > until) {
      return;
    }
    placeBar();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function closeCard(backToText: boolean) {
  const closed = card.value;
  card.value = null;
  stopOutsideWatch();
  if (backToText && closed && textarea.value) {
    textarea.value.focus();
    textarea.value.setSelectionRange(closed.end, closed.end);
  }
}

// a click on underlined words opens their card; elsewhere, it closes. A tap which comes here is to edit the text
// (onTextareaTouchend keeps the others)
function onTextareaClick() {
  caretMoved();
  if (Date.now() - touchedAt < AFTER_TOUCH_MS) {
    closeCard(false);
  } else {
    openCardAtCaret();
  }
}

// the click of a tap comes right after its touchend
const AFTER_TOUCH_MS = 800;
let touchedAt = 0;
// a tap: one finger, which does not move (a scroll) nor stay (a selection)
const TAP_MAX_MOVE = 10;
const TAP_MAX_MS = 500;
let touchStart: { x: number; y: number; at: number } | null = null;

function onTextareaTouchstart(event: TouchEvent) {
  const touch = event.touches[0];
  touchStart = touch && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
}

// A tap on underlined words opens their card without focusing the text: no keyboard opens, and one already open closes.
// A second tap on the same words, or a tap elsewhere, edits the text as usual.
function onTextareaTouchend(event: TouchEvent) {
  touchedAt = Date.now();
  const start = touchStart;
  const touch = event.changedTouches[0];
  touchStart = null;
  if (
    !start ||
    !touch ||
    !event.cancelable ||
    touchedAt - start.at > TAP_MAX_MS ||
    Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > TAP_MAX_MOVE
  ) {
    return;
  }
  const suggestion = suggestionUnder(touch.clientX, touch.clientY);
  if (!suggestion || suggestion.start === card.value?.start) {
    return;
  }
  // neither the focus nor the click of the tap
  event.preventDefault();
  // the text, or another field
  (document.activeElement as HTMLElement | null)?.blur();
  openCard(suggestion, 'touch');
}

// the underlined words at this point of the window, or the nearest ones in reach of a finger
const FINGER_MARGIN = 4;

function suggestionUnder(x: number, y: number): EditorSuggestion | null {
  let nearest: HTMLElement | null = null;
  let distance = FINGER_MARGIN;
  for (const mark of overlay.value?.querySelectorAll<HTMLElement>('mark') ?? []) {
    // a rectangle per line
    for (const box of mark.getClientRects()) {
      const away = Math.max(box.left - x, x - box.right, box.top - y, y - box.bottom, 0);
      if (away < distance) {
        nearest = mark;
        distance = away;
      }
    }
  }
  return nearest ? suggestionAt(Number(nearest.dataset.start)) : null;
}

// the card of the words at the caret, if any; else no card
function openCardAtCaret() {
  const area = textarea.value!;
  const suggestion =
    showUnderlines.value && area.selectionStart === area.selectionEnd ? suggestionAt(area.selectionStart) : null;
  if (suggestion) {
    openCard(suggestion, 'click');
  } else {
    closeCard(false);
  }
}

function onTextareaFocus() {
  focus.value = true;
  // back in the text from the search field of the list
  if (listSelected.value) {
    closeList();
  }
}

// a tap on the bar of a phone, out of its buttons, does not take the focus from the text: the keyboard stays, and the
// bar above it
function keepTheKeyboard(event: MouseEvent) {
  if (isPhone.value) {
    event.preventDefault();
  }
}

// Alt+Enter in underlined words opens their card, its Link button focused; any other key closes it
function onTextareaKeydown(event: KeyboardEvent) {
  if (onListKeydown(event) || onLabelKeydown(event)) {
    return;
  }
  if (event.key === 'Enter' && event.altKey && showUnderlines.value) {
    const suggestion = suggestionAt(textarea.value!.selectionStart);
    if (suggestion) {
      event.preventDefault();
      openCard(suggestion, 'keyboard');
    }
    return;
  }
  if (card.value && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
    closeCard(false);
  }
}

function linkFromCard() {
  const suggestion = card.value;
  closeCard(false);
  if (suggestion) {
    linkSuggestion(suggestion, cardByTouch);
  }
}

function changeFromCard() {
  const suggestion = card.value;
  closeCard(false);
  if (suggestion) {
    changeSuggestion(suggestion, cardByTouch);
  }
}

// the card follows the suggestions: the same words (their document may have changed with a new answer), the same
// words and document moved, or no card
watch(fieldSuggestions, (now) => {
  const shown = card.value;
  if (!shown) {
    return;
  }
  card.value =
    now.find((s) => s.start === shown.start && s.matched === shown.matched) ??
    now.find((s) => s.matched === shown.matched && s.target.document_id === shown.target.document_id) ??
    null;
  if (!card.value) {
    stopOutsideWatch();
  }
});

// no underlines (the preview, the setting turned off in another editor): no card
watch(showUnderlines, (shown) => {
  if (!shown && card.value) {
    closeCard(false);
  }
});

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
  replaceText(moved.start, moved.end, written, changingWithoutFocus);
  announce($gettext('Link written.'));
}

// The autocomplete of [[ (wikilink-autocomplete.ts, docs/link-suggestions.md of v6_api, step 4): the documents
// associated in the editor first, then the site search in the language edited: waypoints and routes, and for an outing
// the outings of the user editing it (those they are associated with)
const listId = useId();
const edited = computed(() => linkSuggestions?.edited?.value ?? null);
const listLang = () => edited.value?.lang ?? $language.current;
const listTitle = (document: C2cDocument) => $documentUtils.getDocumentTitle(document, listLang());
const {
  open: listOpen,
  start: listStart,
  query: listQuery,
  selected: listSelected,
  active: listActive,
  activeId: listActiveId,
  groups: listGroups,
  options: listOptions,
  status: listStatus,
  update: updateList,
  openOn: openListOn,
  searchFor: searchList,
  move: moveInList,
  close: closeList,
  dismiss: dismissList,
} = useWikilinkAutocomplete({
  id: listId,
  associated: () => props.documents,
  types: () => ['w', 'r'],
  outingsOf: () => (edited.value?.type === 'o' ? ($user.id ?? null) : null),
  lang: listLang,
  editedId: () => edited.value?.id ?? null,
  title: listTitle,
});
const wikilinkList = useTemplateRef<ComponentPublicInstance>('wikilinkList');
const inList = (node: EventTarget | null) =>
  !!(wikilinkList.value?.$el as HTMLElement | undefined)?.contains(node as Node);
const listEnd = () => listSelected.value?.end ?? listStart.value + 2 + listQuery.value.length;
const listStyle = ref<Record<string, string>>({});

// typed: opens or follows the list; pasted, the caret only moved
function onTextareaInput(event: Event) {
  onInput();
  followLabel();
  const pasted = (event as InputEvent).inputType?.startsWith('insertFromPaste') ?? false;
  listFollows(pasted ? 'moved' : 'typed');
}

function listFollows(how: 'typed' | 'moved' | 'forced') {
  const area = textarea.value;
  if (!area) {
    return;
  }
  if (area.selectionStart !== area.selectionEnd) {
    // Ctrl+Space on selected words: the list opens on them
    if (how !== 'forced' || !openListOn(area.value, area.selectionStart, area.selectionEnd)) {
      closeList();
    }
    return;
  }
  updateList(area.value, area.selectionStart, how);
  // the keyboard of a phone may have changed since the bar was placed, without an event of the visual viewport (its
  // first opening, another layout of keys): placed again at each key
  if (listOpen.value && isPhone.value) {
    placeBar();
  }
}

// a click, an arrow: the list closes when the caret leaves the [[ being typed
function caretMoved() {
  followLabel();
  if (listSelected.value) {
    // the text changed, the focus in the search field: back to the text
    closeListToText();
  } else if (listOpen.value) {
    listFollows('moved');
  }
}

// Up and Down move the caret when the list has no option to move to
const CARET_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

function onTextareaKeyup(event: KeyboardEvent) {
  if (CARET_KEYS.includes(event.key)) {
    caretMoved();
  }
}

function onTextareaBlur(event: FocusEvent) {
  // to the search field of the list
  if (listSelected.value && inList(event.relatedTarget)) {
    return;
  }
  focus.value = false;
  // another window keeps the text active: the label is still being corrected on the way back
  if (document.activeElement !== textarea.value) {
    labelOpening = null;
  }
  // a press on the list keeps the focus in the text: this is leaving the text
  closeList();
}

function onSearchBlur(event: FocusEvent) {
  if (listSelected.value && !inList(event.relatedTarget)) {
    focus.value = event.relatedTarget === textarea.value;
    closeList();
  }
}

// the text changed under the list of selected words (a pasted address became a link): their place is no longer sure
watch(
  text,
  () => {
    if (listSelected.value) {
      closeListToText();
    }
  },
  { flush: 'sync' }
);

// the keys of the list of selected words: Esc anywhere in it, the others in its search field, whose Enter never sends
// the form of the document
function onSearchKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeListToText();
  } else if (event.target instanceof HTMLInputElement) {
    if (event.key === 'Enter') {
      event.preventDefault();
    }
    if (event.key !== 'Enter' || listOptions.value.length) {
      onListKeydown(event);
    }
  }
}

// the keys of the list, while it is open; Ctrl+Space opens it again in an unfinished [[, or on selected words. True when handled
function onListKeydown(event: KeyboardEvent): boolean {
  // the keys of an input method composing a word (its Enter confirms the word) are its own
  if (event.isComposing || event.keyCode === 229) {
    return false;
  }
  if (!listOpen.value) {
    if (event.key === ' ' && event.ctrlKey && !event.altKey && !event.metaKey) {
      listFollows('forced');
      if (listOpen.value) {
        event.preventDefault();
        return true;
      }
    }
    return false;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (listOptions.value.length) {
      event.preventDefault();
      moveInList(event.key === 'ArrowDown' ? 1 : -1);
    }
    return true;
  }
  if (event.key === 'Escape') {
    // not the full screen editor nor a dialog around it
    event.preventDefault();
    event.stopPropagation();
    dismissList();
    return true;
  }
  if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    const option = listOptions.value[listActive.value];
    // Alt+Enter (the card of a missing link) does nothing while the list is open
    if (event.altKey) {
      event.preventDefault();
      return true;
    }
    if (option) {
      event.preventDefault();
      pickFromList(option.document);
      return true;
    }
    // nothing to pick: a newline, a tab out of the text
    closeList();
  }
  return false;
}

// the words of the link: the title of a route without its prefix (its summit, its crag) when the words typed are all in
// it ("[[ula" gives "ULA"); the full title when they are not ("[[verdon ula"), or without any
function pickedLabel(document: C2cDocument, query: string): string {
  const locale = document.locales ? $documentUtils.getLocaleSmart(document, listLang()) : document;
  const title = locale?.title;
  return title && query.trim() && titleMatches(title, query) ? title : listTitle(document);
}

// the label of the link just written from a [[, being corrected: what is before it in the text ([[type/id|), until the
// caret leaves the label
let labelOpening: string | null = null;

function labelEnd(): number | null {
  const area = textarea.value;
  return area && labelOpening
    ? labelledLinkEnd(area.value, labelOpening, area.selectionStart, area.selectionEnd)
    : null;
}

function followLabel() {
  if (labelEnd() === null) {
    labelOpening = null;
  }
}

// Tab in this label: the caret after the ]], once. True when handled
function onLabelKeydown(event: KeyboardEvent): boolean {
  const modified = event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;
  if (event.key !== 'Tab' || modified || event.isComposing || event.keyCode === 229) {
    return false;
  }
  const end = labelEnd();
  labelOpening = null;
  if (end === null) {
    return false;
  }
  event.preventDefault();
  textarea.value!.setSelectionRange(end, end);
  return true;
}

// the [[ and the words typed become [[type/id|title]] (a ]] already after them too), the title selected to correct it;
// with an on-screen keyboard (no Tab), the caret after the link
function pickFromList(document: C2cDocument) {
  const area = textarea.value;
  if (!area || !listOpen.value) {
    return;
  }
  if (listSelected.value) {
    linkSelected(document, listSelected.value);
    return;
  }
  // the [[ and the words as they are now in the text (moved by a change of the text not typed): none, nothing written
  listFollows('moved');
  if (!listOpen.value) {
    return;
  }
  const start = listStart.value;
  let end = start + 2 + listQuery.value.length;
  if (area.value.startsWith(']]', end)) {
    end += 2;
  }
  const title = listTitle(document);
  const label = pickedLabel(document, listQuery.value);
  closeList();
  const written = wikiLinkFor({ document_id: document.document_id!, document_type: document.type }, label);
  replaceText(start, end, written);
  const labelAt = written.indexOf('|') + 1;
  if (!isPhone.value && labelAt) {
    labelOpening = written.slice(0, labelAt);
    area.setSelectionRange(start + labelAt, start + written.length - 2);
  }
  announce($gettext('Linked to %{title}.', { title }));
}

// the selected words stay the label of the link, whatever was searched; nothing is written if the text changed there
function linkSelected(document: C2cDocument, { start, end, words }: SelectedWords) {
  closeList();
  if (textarea.value!.value.slice(start, end) !== words) {
    focusTextarea();
    return;
  }
  replaceText(start, end, wikiLinkFor({ document_id: document.document_id!, document_type: document.type }, words));
  announce($gettext('Linked to %{title}.', { title: listTitle(document) }));
}

function closeListToText() {
  dismissList();
  focusTextarea();
}

// under the line of the [[, its left edge at the [[; above it when the window has no room below; hidden while the
// line is scrolled out of the textarea
function placeList() {
  const area = textarea.value;
  const content = area?.parentElement;
  if (!listOpen.value || isPhone.value || !area || !content) {
    return;
  }
  const caret = caretBox(area, listStart.value);
  const box = content.getBoundingClientRect();
  const width = Math.min(360, box.width - 16);
  const left = Math.max(8, Math.min(caret.left, box.width - width - 8));
  const height = (wikilinkList.value?.$el as HTMLElement | undefined)?.offsetHeight ?? 0;
  const above = box.top + caret.bottom + 4 + height > window.innerHeight && box.top + caret.top - 4 - height > 0;
  const hidden = caret.bottom < area.offsetTop || caret.top > area.offsetTop + area.offsetHeight;
  listStyle.value = {
    top: above ? `${caret.top - 4 - height}px` : `${caret.bottom + 4}px`,
    left: `${left}px`,
    width: `${width}px`,
    visibility: hidden ? 'hidden' : 'visible',
  };
}

// opened: the card closes (one at a time), the list is placed, at the caret or above the keyboard of a phone
watch(listOpen, (opened) => {
  if (!opened) {
    return;
  }
  isPhone.value = typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;
  if (card.value) {
    closeCard(false);
  }
  nextTick(() => {
    placeOverlay();
    placeBar();
    followTheKeyboard();
  });
});

// its height changes with the options: placed again (above the line, its bottom stays there)
watch([listGroups, listStatus], () => nextTick(placeList));

// said by the screen readers once the list stops changing, not at each key
let listAnnouncement: ReturnType<typeof setTimeout> | undefined;
watch([listOpen, listStatus, () => listOptions.value.length], () => {
  clearTimeout(listAnnouncement);
  if (!listOpen.value || !['results', 'none'].includes(listStatus.value)) {
    return;
  }
  listAnnouncement = setTimeout(() => {
    const count = listOptions.value.length;
    announce(
      count
        ? $ngettext(
            '%{n} document, arrows to choose, Enter to link',
            '%{n} documents, arrows to choose, Enter to link',
            count
          )
        : $gettext('No document found')
    );
  }, 500);
});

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

  /* the copy of the text over the textarea: only its underlines show (underline-overlay.ts) */
  .link-underlines {
    position: absolute;
    z-index: 1;
    margin: 0;
    overflow: hidden;
    pointer-events: none;
    color: transparent;
    background: none;

    mark {
      color: transparent;
      background: none;
      border-radius: 2px;
      text-decoration: underline dotted var(--c2c-link-text);
      text-decoration-thickness: 2px;
      text-underline-offset: 3px;

      &.is-current {
        background: color-mix(in srgb, var(--c2c-link) 18%, transparent);
      }

      &.is-linked {
        background: color-mix(in srgb, var(--c2c-link) 30%, transparent);
        text-decoration: none;
      }
    }
  }

  .link-card {
    position: absolute;
    z-index: 2;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--app-border);
    border-radius: 4px;
    background: var(--app-surface);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);

    &.is-bar {
      position: fixed;
      bottom: var(--c2c-bottom-bar-height, 0px);
      left: 0;
      right: 0;
      z-index: 40;
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.75rem calc(0.5rem + env(safe-area-inset-bottom));
      border-width: 1px 0 0;
      border-radius: 0;
      box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.18);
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

    .written {
      display: block;
      margin: 0.375rem 0;
      color: inherit;
      font-size: 0.8125rem;
      overflow-wrap: anywhere;
    }

    .buttons {
      margin: 0;

      .button {
        margin-bottom: 0;
      }
    }

    .hint {
      margin-top: 0.25rem;
      font-size: 0.75rem;
      color: var(--app-text-muted);
    }
  }

  .underline-switch {
    display: block;
    margin-top: 0.375rem;
    font-size: 0.875rem;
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
    .elsewhere {
      padding-left: 1.25rem;
      list-style: disc;
      overflow-wrap: anywhere;
    }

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

  /* the bottom bar of the app is under the full screen editor: the bar of a phone at the bottom, without a keyboard */
  .link-card.is-bar,
  .wikilink-list.is-bar {
    bottom: 0;
  }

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
