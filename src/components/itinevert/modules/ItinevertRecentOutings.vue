<template>
  <div class="itinevert-recent">
    <loading-notification :promise="promise" />
    <div v-if="outings.length" class="itinevert-recent-outings">
      <document-card v-for="outing of outings" :key="outing.document_id" :document="outing" />
    </div>
    <p v-else-if="promise.data" class="itinevert-recent-none">{{ $gettext('No outing yet.') }}</p>
    <router-link :to="{ name: 'outings', query }" class="itinevert-recent-all">
      {{ minDays ? $gettext('All the trips with soft mobility') : $gettext('All the outings with soft mobility') }}
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { outingDays } from '@/js/itinevert-landing';

/**
 * The module `outings` and `trips` of the texts (markdown-modules.ts): the latest outings with soft mobility; with
 * minDays, the trips, outings of several days.
 */
const props = defineProps({
  count: { type: Number, default: 3 },
  minDays: { type: Number, default: 0 },
});

// the props of a module do not change: written in the text
const query: Record<string, string> = { owpt: 'true' };
if (props.minDays) {
  query.odays = String(props.minDays);
}
// `odays` filters the trips in the API: checked here too, for an API without that filter
const promise = (c2c.outing as DocumentService).getAll({
  ...query,
  limit: props.minDays ? Math.max(30, props.count) : props.count,
});
const outings = computed(() =>
  (promise.data?.documents ?? [])
    .filter((outing) => !props.minDays || outingDays(outing) >= props.minDays)
    .slice(0, props.count)
);
</script>

<style scoped>
.itinevert-recent-outings {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.itinevert-recent-all {
  font-weight: 600;
}
</style>
