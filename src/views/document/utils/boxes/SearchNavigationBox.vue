<template>
  <div v-if="navigation" class="box no-print">
    <div class="title is-2">
      <span>{{ $gettext('Associated search') }}</span>
      <search-navigation-arrows class="is-pulled-right" />
    </div>

    <document-link
      v-for="{ document, isCurrent } of shownResults"
      :key="document.document_id"
      :document="document"
      :search-context="navigation.context.id"
      :aria-current="isCurrent ? 'page' : undefined"
      class="result has-hover-background"
      :class="{ 'is-current': isCurrent }"
      visited
    >
      <span v-if="document.date_end" class="has-text-normal">{{ document.date_end }}&hairsp;&bull;&hairsp;</span>
      <document-title :document="document" class="visited-title" />
    </document-link>

    <div v-if="navigation.context.query" class="has-text-centered show-search">
      <router-link
        :to="{ name: navigation.context.documentType + 's', query: navigation.context.query }"
        class="button is-primary"
      >
        {{ $gettext('Show search') }}
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import SearchNavigationArrows from '../SearchNavigationArrows.vue';
import { useSearchNavigation } from '../search-navigation';

const SHOWN_RESULTS = 11;

const navigation = useSearchNavigation();

// the results around the document, as many after as before it, but at the ends of the list
const shownResults = computed(() => {
  if (!navigation.value) {
    return [];
  }
  const { context, index } = navigation.value;
  const lastFrom = Math.max(0, context.documents.length - SHOWN_RESULTS);
  const from = Math.min(Math.max(0, index - (SHOWN_RESULTS - 1) / 2), lastFrom);
  return context.documents
    .slice(from, from + SHOWN_RESULTS)
    .map((document, i) => ({ document, isCurrent: from + i === index }));
});
</script>

<style scoped>
.result {
  display: block;
  line-height: 1.4rem;
}

.is-current {
  background-color: var(--c2c-hover-background);
  font-weight: 600;
}

.show-search {
  margin-top: 1.5rem;
}
</style>
