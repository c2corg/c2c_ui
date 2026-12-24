<template>
  <!-- the preview of the document of a card of a text (layout-blocks.ts), in the card Markdown.vue laid out: its photo
       on top, its facts and summary under the title the author wrote (the name of a town, not the whole title) -->
  <teleport :to="photo">
    <thumbnail
      v-if="preview?.image && brokenImage !== preview.image.document_id"
      :img="preview.image"
      size="MI"
      alt=""
      @error="onImageError"
    />
    <icon-document v-else :document-type="target.documentType" class="document-preview-card-icon" />
  </teleport>
  <teleport :to="body">
    <template v-if="preview">
      <p v-if="kind" class="document-preview-card-kind">{{ kind }}</p>
      <document-preview-facts
        :document="preview"
        :document-type="target.documentType"
        class="document-preview-card-facts"
      />
      <p v-if="summary && !hasDescription" class="document-preview-card-summary">{{ summary }}</p>
    </template>
  </teleport>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';

import DocumentPreviewFacts from '@/components/link-preview/DocumentPreviewFacts.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { type DocumentPreview, loadPreview, type PreviewTarget } from '@/js/document-preview';

const props = defineProps<{
  /** The band of the photo of the card */
  photo: HTMLElement;
  /** The body of the card, under its title */
  body: HTMLElement;
  target: PreviewTarget;
  /** The author wrote a description after the link: it stands for the summary */
  hasDescription: boolean;
}>();

const { $documentUtils, $filters } = useGlobalProperties();

const preview = shallowRef<DocumentPreview | null>(null);
watch(
  () => props.target,
  async (target) => {
    preview.value = null;
    const loaded = await loadPreview(target);
    // the answer for a card since given another document is not shown
    if (target === props.target) {
      preview.value = loaded;
    }
  },
  { immediate: true }
);

// where a route, an outing or a waypoint is: the type of an article or a book is no news in a card
const kind = computed(() =>
  preview.value && ['route', 'outing', 'waypoint'].includes(props.target.documentType)
    ? $documentUtils.getSortedAreaList(preview.value)
    : ''
);
const summary = computed(() => {
  const text = preview.value?.locales?.[0]?.summary;
  return typeof text === 'string' ? $filters.stripMarkdown(text).trim() : '';
});

// an image that cannot be shown: the icon of the document
const brokenImage = ref<number>();
function onImageError(event: Event) {
  // the thumbnail tries its basic image after its AVIF one
  if (!/\.avif$/.test((event.target as HTMLImageElement).currentSrc)) {
    brokenImage.value = preview.value?.image?.document_id;
  }
}
</script>

<style scoped>
.document-preview-card-icon {
  color: var(--c2c-grey-light);
  font-size: 2.5rem;
}

.document-preview-card-kind {
  overflow: hidden;
  margin: 0;
  color: var(--app-text-muted);
  font-size: 0.85rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.document-preview-card-facts {
  display: flex;
  /* one line: with the title, the two lines of the top of the card */
  overflow: hidden;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  /* the lines of the card are spaced by its body (Markdown.vue) */
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.4;

  /* cut at the end of the line, not squeezed */
  > :deep(*) {
    flex-shrink: 0;
  }

  /* the icons, as on the cards of the documents */
  :deep(.card-icon) {
    color: var(--c2c-secondary);
  }
}

.document-preview-card-summary {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.4;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}
</style>
