<template>
  <!-- the week of a timetable: its days, and the arrows to the weeks around -->
  <div class="transport-week">
    <button
      type="button"
      :disabled="previousWeek < mondayOf(first)"
      :aria-label="$gettext('Previous week')"
      :title="$gettext('Previous week')"
      @click="day = previousWeek < first ? first : previousWeek"
    >
      <fa-icon icon="chevron-left" fixed-width />
    </button>
    <span>{{ formatPeriod(days[0], days[1], $language.current) }}</span>
    <button
      type="button"
      :disabled="nextWeek > last"
      :aria-label="$gettext('Next week')"
      :title="$gettext('Next week')"
      @click="day = nextWeek"
    >
      <fa-icon icon="chevron-right" fixed-width />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { addDays, formatPeriod, mondayOf, timetableDays } from '@/js/transport-utils';

/** A day of the week, YYYY-MM-DD */
const day = defineModel<string>({ required: true });
const props = defineProps<{
  /** The first and the last day of the timetable shown, once it is there */
  period?: [string, string] | null;
}>();

const [first, last] = timetableDays();
const previousWeek = computed(() => addDays(mondayOf(day.value), -7));
const nextWeek = computed(() => addDays(mondayOf(day.value), 7));

const days = computed((): [string, string] => {
  if (props.period) return props.period;
  // as the API does: seven days from Monday, or from today
  const monday = mondayOf(day.value);
  const start = monday < first ? first : monday;
  return [start, addDays(start, 6)];
});
</script>

<style scoped>
.transport-week {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--c2c-text);
  font-size: 0.85rem;
  font-weight: normal;
  white-space: nowrap;

  button {
    padding: 0.2rem 0.25rem;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    cursor: pointer;

    &:disabled {
      opacity: 0.35;
      cursor: default;
    }
  }
}
</style>
