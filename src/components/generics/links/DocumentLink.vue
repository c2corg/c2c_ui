<template>
  <router-link
    class="document-link"
    :class="{ 'has-visited-title': visitedTitle }"
    :to="to"
    :target="target"
    :title="$documentUtils.getDocumentTitle(document, $route.params.lang as string)"
    @click.capture="storeContext"
  >
    <slot>
      <document-title :document="document" :uppercase-first-letter="uppercaseFirstLetter" class="visited-title" />
    </slot>
  </router-link>
</template>

<script setup lang="ts">
import { computed, useSlots } from 'vue';
import { useRoute } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { titleSlug } from '@/js/document-paths';
import { documentProperty, useDocumentType } from '@/js/properties';
import { SEARCH_CONTEXT_STATE, useSearchResultLink } from '@/js/search-context';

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

  // The id of a stored search context the document belongs to (search-context.ts). By default, the one of the list the
  // link is in, if any.
  searchContext: {
    type: String,
    default: undefined,
  },
});

const { documentType } = useDocumentType(props);

const slots = useSlots();
const visitedTitle = computed(() => props.visited ?? !slots.default);

const { $documentUtils, $language } = useGlobalProperties();
const route = useRoute();

const { contextId, storeContext } = useSearchResultLink(() => props.document);
// in the history entry of the document, not in its URL
const state = computed(() => {
  const id = props.searchContext ?? contextId.value;
  return id ? { state: { [SEARCH_CONTEXT_STATE]: id } } : {};
});

// A link that marks the visited documents has to be the address the browser records when the page is visited, which
// the page completes with the language of the locale it shows and the slug of its title (document-view.ts): the
// browser only knows the link as visited then.
const to = computed(() => {
  const params: Record<string, string | number> = { id: props.document.document_id as number };
  if (visitedTitle.value && props.document.locales?.length) {
    const asked = props.lang ?? (route.params.lang as string | undefined) ?? $language.current;
    const locale = $documentUtils.getLocaleSmart(props.document, asked ?? undefined);
    if (locale?.lang) {
      params.lang = locale.lang;
      params.title = titleSlug($documentUtils.getDocumentTitle(props.document, locale.lang));
      return { name: documentType.value, params, ...state.value };
    }
  }
  return { name: documentType.value, params: { ...params, lang: props.lang }, ...state.value };
});
</script>
