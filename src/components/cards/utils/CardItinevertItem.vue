<template>
  <span v-if="access" class="card-itinevert" :class="{ 'is-short': fits === false }" :title="title">
    <fa-icon icon="bus" class="card-icon" />
    <template v-if="shown">
      {{ formatMinutes(shown.arrival) }} → {{ formatMinutes(shown.departure) }} ·
      {{ formatDuration(shown.time_on_site) }} {{ $gettext('on site') }}
    </template>
    <template v-else-if="checked?.answer">{{ $gettext('No public transport that day') }}</template>

    <fa-icon v-if="checked?.answer" icon="check" class="card-itinevert-checked" :title="$gettext('Checked')" />
    <fa-icon v-else-if="checked?.loading" icon="circle-notch" spin :aria-label="$gettext('Checking')" />
    <button
      v-else
      type="button"
      class="button is-small is-light card-itinevert-check"
      :title="$gettext('Check the times with the real timetables of this date')"
      @click.prevent.stop="checkRoute(access)"
    >
      {{ checked?.failed ? $gettext('Try again') : $gettext('Check') }}
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { formatDuration, formatMinutes } from '@/js/itinevert-search';

const props = defineProps<{ documentId?: number }>();

const { $gettext } = useGlobalProperties();
const { routeAccess, routeCheck, checkRoute } = useItinevertSearch();

/** The access of the route in the search of the url, from the cache of the API */
const access = computed(() => routeAccess(props.documentId));
const checked = computed(() => routeCheck(props.documentId));

/** The times shown: the checked ones when there are, else the approximate ones. Null: no way to go there */
const shown = computed(() => {
  const answer = checked.value?.answer;
  if (answer) {
    return answer.arrival !== null && answer.departure !== null && answer.time_on_site !== null
      ? { arrival: answer.arrival, departure: answer.departure, time_on_site: answer.time_on_site }
      : null;
  }
  return access.value
    ? { arrival: access.value.arrival, departure: access.value.departure, time_on_site: access.value.time_on_site }
    : null;
});

const fits = computed(() => {
  const duration = access.value?.duration;
  if (!shown.value || duration === null || duration === undefined) {
    return null;
  }
  return shown.value.time_on_site >= duration;
});

const title = computed(() => {
  if (!shown.value) {
    return '';
  }
  const times = checked.value?.answer
    ? $gettext('Arrival at the access and departure from it, with the real timetables of the date')
    : $gettext('Earliest arrival at the access, latest departure from it, by public transport (approximate)');
  const duration = access.value?.duration;
  if (fits.value === null || duration === null || duration === undefined) {
    return `${times}. ${$gettext('The duration of the route is unknown.')}`;
  }
  const text = fits.value
    ? $gettext('Enough for the duration of the route')
    : $gettext('Shorter than the duration of the route');
  return `${times}. ${text} (${formatDuration(duration)}).`;
});
</script>

<style scoped>
.card-itinevert.is-short {
  color: var(--c2c-danger);
}

.card-itinevert-checked {
  color: var(--c2c-green);
}

.card-itinevert-check {
  margin-left: 0.25rem;
}
</style>
