<template>
  <div>
    <div class="control">
      <label class="label">{{ $filters.uppercaseFirstLetter($gettext('date_start')) }}</label>
      <input class="input" type="date" v-model="value[0]" :min="DATE_INPUT_MIN" :max="DATE_INPUT_MAX" />
    </div>
    <div class="control">
      <label class="label">{{ $filters.uppercaseFirstLetter($gettext('date_end')) }}</label>
      <input class="input" type="date" v-model="value[1]" :min="DATE_INPUT_MIN" :max="DATE_INPUT_MAX" />
    </div>
    <input-checkbox v-model="usePeriodFilter" class="checkbox">{{ $gettext('Ignore year') }}</input-checkbox>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { DATE_INPUT_MAX, DATE_INPUT_MIN, DATE_INPUT_SEARCH_DELAY, isSettledDate } from '@/js/date-input';

const route = useRoute();
const router = useRouter();

const value = ref<(string | null)[]>([null, null]);
const usePeriodFilter = ref(false);

const currentQueryKey = computed(() => (usePeriodFilter.value ? 'period' : 'date'));

function updateDateInUrl() {
  // not while a year is typed: each digit would run a search, and add a page to the history
  if (!value.value.every(isSettledDate)) return;

  // a single date keeps its side: "2026-11-30," from this date on, ",2026-11-30" up to it
  const [start, end] = value.value;
  const dates = start || end ? `${start ?? ''},${end ?? ''}` : '';

  const inUrl = route.query[currentQueryKey.value];
  if (dates !== (inUrl ? toRange(String(inUrl)).join(',') : '')) {
    pushQueryObjectToUrl({ [currentQueryKey.value]: dates || undefined });
  }
}

// a lone date (the links made before the open ranges) is that very day: the range from this day to this day
function toRange(dates: string): string[] {
  const range = dates.split(',');
  return range.length === 1 ? [range[0]!, range[0]!] : range;
}

function switchFilterInUrl() {
  const oldQueryKey = usePeriodFilter.value ? 'date' : 'period';
  const existingQueryString = route.query[oldQueryKey];

  if (!existingQueryString) return;

  pushQueryObjectToUrl({
    [oldQueryKey]: undefined,
    [currentQueryKey.value]: String(existingQueryString),
  });
}

function pushQueryObjectToUrl(queryObject: Record<string, string | undefined>) {
  router.push({
    query: {
      ...route.query,
      ...queryObject,
    },
  });
}

// deep 1: also when a date of the array changes, as Vue 2 array watchers did. Once the inputs are still: the next
// change, or leaving the page, cancels the wait (else the dates would be added to the query of the next page)
watch(
  value,
  (_value, _old, onCleanup) => {
    const timeout = setTimeout(updateDateInUrl, DATE_INPUT_SEARCH_DELAY);
    onCleanup(() => clearTimeout(timeout));
  },
  { deep: 1 }
);
watch(usePeriodFilter, switchFilterInUrl);

// after the watchers, as the created() of the options component was
const dateQueryString = route.query.date ? String(route.query.date) : '';
const periodQueryString = route.query.period ? String(route.query.period) : '';

if (periodQueryString) {
  value.value = toRange(periodQueryString);
  usePeriodFilter.value = true;
} else if (dateQueryString) {
  value.value = toRange(dateQueryString);
}
</script>
<style scoped>
.checkbox {
  margin-top: 10px;
}
</style>
