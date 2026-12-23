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

    <link-helper ref="linkWindow" :documents="documents" @insert="insertLink" />
  </div>
</template>

<script setup lang="ts">
import { computed, markRaw, nextTick, onMounted, ref, useTemplateRef, watch, type PropType } from 'vue';

import EditorButton from './EditorButton.vue';
import LinkHelper from './LinkHelper.vue';
import { activities, smileys, toCharacter } from './emojis';
import type { PendingDocumentLink } from './link-helper';
import Selection from './selection';

import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useVisibleArea } from '@/js/composables/visible-area';
import cooker from '@/js/cooker';
import type { Image } from '@/js/image-urls';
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
const panel = ref<'image' | 'emoji' | null>(null);
const cookerPromise = ref<ReturnType<typeof cooker.cook> & { loading?: boolean; error?: unknown }>(
  {} as ReturnType<typeof cooker.cook>
);
const textarea = useTemplateRef<HTMLTextAreaElement>('textarea');
const linkWindow = useTemplateRef<{ show(selected?: string | null): void }>('linkWindow');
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
      onInput();
    },
    // the API failing, the document unknown: the address stays as written
    () => undefined
  );
}

function togglePanel(name: 'image' | 'emoji') {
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
