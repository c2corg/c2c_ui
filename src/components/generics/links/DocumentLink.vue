<template>
  <router-link
    class="document-link"
    :class="{ 'has-visited-title': visitedTitle }"
    :to="{ name: documentType, params: { id: document.document_id, lang: lang } }"
    :target="target"
    :title="$documentUtils.getDocumentTitle(document, $route.params.lang as string)"
  >
    <slot>
      <document-title :document="document" :uppercase-first-letter="uppercaseFirstLetter" />
    </slot>
  </router-link>
</template>

<script setup lang="ts">
import { computed, useSlots } from 'vue';

import { documentProperty, useDocumentType } from '@/js/properties';

const props = defineProps({
  ...documentProperty,
  lang: {
    type: String,
    default: null,
  },

  uppercaseFirstLetter: {
    type: Boolean,
    default: false,
  },

  target: {
    type: String,
    default: undefined,
  },

  // The title violet once the document is visited (--c2c-visited-text). By default when the text of the link is the
  // title (no slot): a link with its own content only when the rest of it has colors of its own (the pretty links:
  // has-text-normal...), as the color is the one of the link. The cards and the dashboard style their title instead.
  visited: {
    type: Boolean,
    default: undefined,
  },
});

const { documentType } = useDocumentType(props);

const slots = useSlots();
const visitedTitle = computed(() => props.visited ?? !slots.default);
</script>

<style scoped>
/*
 * :visited only lets a style change colors (no weight, no opacity, no content): the violet of a document already
 * visited. Only the links of documents (this component), not the menus nor the other links.
 */
.has-visited-title:visited {
  color: var(--c2c-visited-text);
}

/* the hover of a link (bulma/base/generic.css) keeps its feedback */
.has-visited-title:visited:hover {
  color: var(--c2c-grey-darker);
}
</style>
