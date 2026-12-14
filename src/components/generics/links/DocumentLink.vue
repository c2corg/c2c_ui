<template>
  <router-link
    class="document-link"
    :class="{ 'has-visited-title': visitedTitle }"
    :to="{ name: documentType, params: { id: document.document_id, lang: lang } }"
    :target="target"
    :title="$documentUtils.getDocumentTitle(document, $route.params.lang as string)"
  >
    <slot>
      <document-title :document="document" :uppercase-first-letter="uppercaseFirstLetter" class="visited-title" />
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

  // Mutes the title (the .visited-title elements, helpers.css) once the document is visited. By default when the text
  // of the link is the title (no slot): a link with its own content marks its title itself and opts in.
  visited: {
    type: Boolean,
    default: undefined,
  },
});

const { documentType } = useDocumentType(props);

const slots = useSlots();
const visitedTitle = computed(() => props.visited ?? !slots.default);
</script>
