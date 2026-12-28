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
    <span v-else-if="display === 'icon'" class="button is-small">
      <fa-icon icon="book-open"></fa-icon>
    </span>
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
  // the listed results: by default those of the list page the button is on, e.g. the routes of a waypoint elsewhere
  documentType: {
    type: String,
    default: null,
  },
  query: {
    type: Object,
    default: null,
  },
});

const route = useRoute();

const { documentType: listDocumentType } = useUrlFilters();

// a named route: a path without leading slash would be relative to the page, e.g. /waypoints/1/fr/routes/print
const path = computed(() => ({
  name: (props.documentType ?? listDocumentType.value) + 's-print',
  query: props.query ?? route.query,
}));
</script>
