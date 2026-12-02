<template>
  <span v-if="access" class="is-ellipsed card-itinevert" :class="{ 'is-short': fits === false }" :title="title">
    <fa-icon icon="bus" class="card-icon" />
    {{ formatMinutes(access.arrival) }} → {{ formatMinutes(access.departure) }} ·
    {{ formatDuration(access.time_on_site) }} {{ $gettext('on site') }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { fitsDuration, formatDuration, formatMinutes } from '@/js/itinevert-search';

const props = defineProps<{ documentId?: number }>();

const { $gettext } = useGlobalProperties();
const { routeAccess } = useItinevertSearch();

/** The access of the route in the search of the url */
const access = computed(() => routeAccess(props.documentId));
const fits = computed(() => (access.value ? fitsDuration(access.value) : null));

const title = computed(() => {
  if (!access.value) {
    return '';
  }
  const times = $gettext('Earliest arrival at the access, latest departure from it, by public transport');
  if (fits.value === null) {
    return `${times}. ${$gettext('The duration of the route is unknown.')}`;
  }
  const duration = formatDuration(access.value.duration ?? 0);
  return fits.value
    ? `${times}. ${$gettext('Enough for the duration of the route')} (${duration}).`
    : `${times}. ${$gettext('Shorter than the duration of the route')} (${duration}).`;
});
</script>

<style scoped>
.card-itinevert.is-short {
  color: var(--c2c-danger);
}
</style>
