<template>
  <span v-if="access" class="card-itinevert" :class="{ 'is-short': fits === false }" :title="title">
    <fa-icon icon="bus" class="card-icon" />
    <template v-if="shown">
      {{ formatMinutes(shown.arrival) }} → {{ formatMinutes(shown.departure) }} ·
      {{ formatDuration(shown.time_on_site) }} {{ $gettext('on site') }}
    </template>
    <template v-else-if="checked?.answer">{{ $gettext('No public transport that day') }}</template>

    <span
      v-if="checked?.answer && shown"
      class="tag is-medium card-itinevert-result"
      :class="fits === false ? 'is-danger' : 'is-success'"
    >
      <fa-icon :icon="fits === false ? 'xmark' : 'check'" aria-hidden="true" />
      <span>{{
        fits === false ? $gettext('Not enough time on site by public transport') : $gettext('This route is accessible')
      }}</span>
    </span>
    <fa-icon v-else-if="checked?.loading" icon="circle-notch" spin :aria-label="$gettext('Checking')" />
    <button
      v-else-if="checkable && !checked?.answer"
      type="button"
      class="button is-small is-info card-itinevert-check"
      :title="$gettext('Check the times with the real timetables, from your address, on this date')"
      @click.prevent.stop="checkRoute(access)"
    >
      <fa-icon icon="bus" aria-hidden="true" />
      <span>{{ checked?.failed ? $gettext('Try again') : $gettext('Check accessibility') }}</span>
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { ITINEVERT_CHECKABLE, useItinevertSearch } from '@/js/composables/itinevert-search';
import { formatDuration, formatMinutes } from '@/js/itinevert-search';

const props = defineProps<{ documentId?: number }>();

const { $gettext } = useGlobalProperties();
const { routeAccess, routeCheck, checkRoute } = useItinevertSearch();
const checkable = inject(ITINEVERT_CHECKABLE, true);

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

.card-itinevert-result {
  margin-left: 0.25rem;
}

.card-itinevert-check {
  margin-left: 0.25rem;
}

/* the space between the icon and the text of the button and of the result */
.card-itinevert-check,
.card-itinevert-result {
  gap: 0.4rem;
}
</style>
