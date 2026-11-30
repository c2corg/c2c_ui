<template>
  <div>
    <div class="control">
      <label class="label">{{ $filters.uppercaseFirstLetter($gettext('date_start')) }}</label>
      <input class="input" type="date" v-model="value" :min="DATE_INPUT_MIN" :max="DATE_INPUT_MAX" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { DATE_INPUT_MAX, DATE_INPUT_MIN, DATE_INPUT_SEARCH_DELAY, isSettledDate } from '@/js/date-input';
import debounce from '@/js/debounce';

const route = useRoute();
const router = useRouter();

const value = ref<string | null>(null);

const urlValue = computed({
  get() {
    return (route.query.date as string | undefined) ?? '';
  },
  set(value: string | undefined) {
    const query = Object.assign({}, route.query);
    query.date = value as string;

    if (query.date !== route.query.date) {
      router.push({ query });
    }
  },
});

function compute() {
  // not while the year is typed: each digit would run a search, and add a page to the history
  if (!isSettledDate(value.value)) return;
  urlValue.value = value.value ? value.value : undefined;
}

watch(value, debounce(compute, DATE_INPUT_SEARCH_DELAY));

// created
value.value = urlValue.value;
</script>
