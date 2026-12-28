<template>
  <div class="transport-day">
    <button
      class="button is-small"
      type="button"
      :disabled="previousDay < first"
      :aria-label="$gettext('Previous day')"
      :title="$gettext('Previous day')"
      @click="day = previousDay"
    >
      <fa-icon icon="chevron-left" />
    </button>
    <strong class="transport-day-label">{{ formatTimetableDay(day, $language.current) }}</strong>
    <button
      class="button is-small"
      type="button"
      :disabled="nextDay > last"
      :aria-label="$gettext('Next day')"
      :title="$gettext('Next day')"
      @click="day = nextDay"
    >
      <fa-icon icon="chevron-right" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { addDays, formatTimetableDay, timetableDays } from '@/js/transport-utils';

// YYYY-MM-DD
const day = defineModel<string>({ required: true });

const [first, last] = timetableDays();
const previousDay = computed(() => addDays(day.value, -1));
const nextDay = computed(() => addDays(day.value, 1));
</script>

<style scoped>
.transport-day {
  display: flex;
  gap: 0.75em;
  align-items: center;
  justify-content: center;
  margin: 0.5em 0;
}

.transport-day-label {
  min-width: 11em;
  text-align: center;
}

.transport-day-label::first-letter {
  text-transform: uppercase;
}
</style>
