<template>
  <span v-if="access" class="card-itinevert" :class="{ 'is-short': fits === false }" :title="title">
    <fa-icon icon="bus" class="card-icon" />
    <template v-if="shown && shown.departure !== null && shown.time_on_site !== null">
      {{ formatMinutes(shown.arrival) }} → {{ formatMinutes(shown.departure) }} ·
      {{ formatDuration(shown.time_on_site) }} {{ $gettext('on site') }}
    </template>
    <!-- a one-way trip: the arrival alone -->
    <template v-else-if="shown">{{ $gettext('Arrival') }} {{ formatMinutes(shown.arrival) }}</template>
    <template v-else-if="checked?.answer">{{ $gettext('No public transport that day') }}</template>

    <span
      v-if="checked?.answer && shown"
      class="tag is-light card-itinevert-result"
      :class="fits === false ? 'is-danger' : 'is-success'"
      :title="fits === false ? undefined : resultText"
    >
      <fa-icon :icon="fits === false ? 'xmark' : 'check'" aria-hidden="true" />
      <!-- accessible: the tick alone, its text for the pointer and the screen readers, so the times keep one line -->
      <span v-if="fits === false">{{ $gettext('Not enough time on site by public transport') }}</span>
      <span v-else class="is-sr-only">{{ resultText }}</span>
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
      <span>{{ checked?.failed ? $gettext('Try again') : $gettext('Check') }}</span>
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
const { search, routeAccess, routeCheck, checkRoute } = useItinevertSearch();
const checkable = inject(ITINEVERT_CHECKABLE, true);

/** The access of the route in the search of the url, from the cache of the API */
const access = computed(() => routeAccess(props.documentId));
const checked = computed(() => routeCheck(props.documentId));

const oneWay = computed(() => !!search.value?.one_way);

const resultText = computed(() =>
  oneWay.value ? $gettext('Reachable by public transport') : $gettext('This route is accessible')
);

/**
 * The times shown: the checked ones when there are, else the approximate ones. Null: no way to go there. A one-way
 * trip: the arrival alone
 */
const shown = computed(() => {
  const answer = checked.value?.answer;
  if (answer) {
    if (answer.arrival === null) {
      return null;
    }
    if (oneWay.value) {
      return { arrival: answer.arrival, departure: null, time_on_site: null };
    }
    return answer.departure !== null && answer.time_on_site !== null
      ? { arrival: answer.arrival, departure: answer.departure, time_on_site: answer.time_on_site }
      : null;
  }
  return access.value
    ? { arrival: access.value.arrival, departure: access.value.departure, time_on_site: access.value.time_on_site }
    : null;
});

const fits = computed(() => {
  const duration = access.value?.duration;
  if (!shown.value || shown.value.time_on_site === null || duration === null || duration === undefined) {
    return null;
  }
  return shown.value.time_on_site >= duration;
});

const title = computed(() => {
  if (!shown.value) {
    return '';
  }
  if (oneWay.value) {
    return checked.value?.answer
      ? $gettext('Arrival at the access, with the real timetables of the date')
      : $gettext('Earliest arrival at the access by public transport (approximate)');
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
/* one line: the times on the left, the result or the button of the check on the right */
.card-itinevert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.4rem;
  width: 100%;
  font-variant-numeric: tabular-nums;
}

.card-itinevert.is-short {
  color: var(--c2c-danger);
}

.card-itinevert-result,
.card-itinevert-check {
  gap: 0.35rem;
  margin-left: auto;
}
</style>
