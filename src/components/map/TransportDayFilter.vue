<template>
  <!-- the whole week of a timetable, or one of its days -->
  <div class="transport-day-filter" role="group" :aria-label="$gettext('Days')">
    <button type="button" :class="{ 'is-active': !day }" :aria-pressed="!day" @click="day = null">
      {{ $gettext('All', 'Days of the week') }}
    </button>
    <button
      v-for="weekday of 7"
      :key="weekday"
      type="button"
      :class="{ 'is-active': day === weekday }"
      :aria-pressed="day === weekday"
      :disabled="!days.has(weekday)"
      @click="day = weekday"
    >
      {{ formatWeekdays([weekday], $language.current)?.replace('.', '') }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatWeekdays } from '@/js/transport-utils';

/** 1 for Monday; null for the whole week */
const day = defineModel<number | null>({ required: true });
defineProps<{
  /** The days with a service: the others cannot be chosen */
  days: Set<number>;
}>();

const { $gettext, $language } = useGlobalProperties();
</script>

<style scoped>
.transport-day-filter {
  display: flex;
  gap: 0.2rem;
  max-width: 24rem;
  margin-bottom: 0.6rem;

  button {
    flex: 1 1 auto;
    padding: 0.2rem 0.1rem;
    border: 0;
    border-radius: 6px;
    background: var(--c2c-white-ter);
    color: var(--c2c-text);
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;

    &:hover {
      background: var(--c2c-hover-background);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }

    &.is-active {
      background: var(--c2c-primary);
      color: white;
      font-weight: bold;
    }
  }
}
</style>
