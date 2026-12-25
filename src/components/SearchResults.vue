<template>
  <slot />
</template>

<script setup lang="ts">
// A list of documents in a page: the links to them, in the slot, keep the list as their search context, to go from one
// to the next on their pages (search-context.ts)
import type { PropType } from 'vue';

import { provideSearchResults, type SearchResults } from '@/js/search-context';

const props = defineProps({
  results: {
    type: Object as PropType<SearchResults | null>,
    default: null,
  },
});

provideSearchResults(() => props.results);
</script>
