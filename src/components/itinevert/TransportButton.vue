<template>
  <button
    type="button"
    class="button is-size-7-mobile"
    :class="{ 'is-primary': active, 'is-light': !active && panelOpen }"
    :aria-expanded="panelOpen"
    :title="$gettext('Routes reachable by public transport')"
    @click="panelOpen = !panelOpen"
  >
    <fa-icon icon="bus" aria-hidden="true" />
    <span>{{ $gettext('Public transport') }}</span>
    <fa-icon :icon="panelOpen ? 'angle-up' : 'angle-down'" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { ITINEVERT_QUERY_KEY, parseQueryValue } from '@/js/itinevert-search';

const { $gettext } = useGlobalProperties();
const route = useRoute();
const { panelOpen } = useItinevertSearch();

/** A search is applied to the listing */
const active = computed(() => parseQueryValue(route.query[ITINEVERT_QUERY_KEY]) !== null);
</script>

<style scoped>
/* the space between the icons and the text */
.button {
  gap: 0.5rem;
}
</style>
