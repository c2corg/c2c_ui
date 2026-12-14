<template>
  <div class="control" :class="{ 'has-error': hasError }">
    <span
      v-for="event_activity of event_activities"
      :key="event_activity"
      :checked="value_ === event_activity || null"
      :class="{ 'with-labels': showLabels }"
      class="input-item has-cursor-pointer"
      :title="showLabels ? undefined : $gettext(event_activity, 'event_activities')"
      @click="value_ = event_activity"
    >
      <icon-event-activity :event-activity="event_activity" />
      <span v-if="showLabels" class="is-size-6 input-label">
        {{ $gettext(event_activity, 'event_activities') }}
      </span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { baseInputProps, useInputValue } from './input-value';

import constants from '@/js/constants';

const props = defineProps({
  ...baseInputProps,
  modelValue: {
    type: String,
    default: null,
  },

  showLabels: {
    type: Boolean,
    default: false,
  },
});
const emit = defineEmits(['update:modelValue']);

const { value_ } = useInputValue(props, emit);

const event_activities = computed(() => constants.event_activities);
</script>

<style scoped>
.input-item {
  font-size: 40px;
  margin: 4px;
  color: #888;
  transition: color 300ms;
  user-select: none;

  svg {
    background: white;
    border-radius: 100%;
    box-shadow: 2px 2px 4px grey;
    transition: box-shadow 100ms;
  }
}

.input-item:hover {
  svg {
    box-shadow: 3px 3px 5px grey;
  }
}

.input-item[checked] {
  color: var(--c2c-primary-text);
}

.with-labels {
  width: 100px;
  display: inline-flex;
  flex-direction: column;

  svg {
    margin: auto;
  }

  .input-label {
    text-align: center;
  }
}

.has-error {
  box-shadow: 0px 0px 8px 0px var(--c2c-danger);
  /* border: 1px solid $danger; */
}

/* the white disc behind an icon is a glaring circle on the dark theme */
html[data-theme='dark'] .input-item svg {
  background: var(--app-dark-surface-raised);
  box-shadow: none;
}
</style>
