<template>
  <!-- the page shows the full content of the listed results (the current page of the list, with its query): to read
    them one after the other, or to print them -->
  <router-link
    target="_blank"
    :to="path"
    rel="nofollow"
    :title="$gettext('Show the full content of the listed results, one after the other (to read or print)')"
  >
    <button v-if="display === 'button'" class="button is-primary is-size-7-mobile">
      <fa-icon icon="book-open"></fa-icon>
      <span class="is-hidden-touch">&nbsp;</span>
      <span class="is-hidden-touch" v-translate>Full view</span>
    </button>
    <span v-else class="dropdown-item">
      <fa-icon icon="book-open"></fa-icon>
      <span v-translate>Full view</span>
    </span>
  </router-link>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useUrlFilters } from '@/js/composables/url-filters';

const props = defineProps({
  display: {
    type: String,
    default: 'button',
  },
  forcedDocumentType: {
    type: String,
    default: null,
  },
  forcedQuery: {
    type: Object,
    default: null,
  },
  forcedRouteName: {
    type: String,
    default: null,
  },
});

const route = useRoute();

const { documentType } = useUrlFilters();

const path = computed(() => ({
  path: (props.forcedDocumentType ? props.forcedDocumentType : documentType.value) + 's/print',
  query: props.forcedQuery ? props.forcedQuery : route.query,
  name: props.forcedRouteName ? props.forcedRouteName : null,
}));
</script>
