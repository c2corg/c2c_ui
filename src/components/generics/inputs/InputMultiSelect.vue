<template>
  <div class="control buttons" :class="{ 'has-error': hasError }">
    <span
      v-for="option of options"
      :key="option"
      @click="toggle(option)"
      class="multi-select-item has-cursor-pointer"
      :checked="value_.includes(option) || null"
    >
      {{ $filters.uppercaseFirstLetter(i18n ? valueText(option, i18nContext) : option) }}
    </span>
  </div>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import { arrayInputProps, baseInputProps, useArrayInputValue } from './input-value';

import { useValueText } from '@/js/composables/value-text';

const props = defineProps({
  ...baseInputProps,
  ...arrayInputProps,
  options: {
    type: Array as PropType<string[]>,
    required: true,
  },
  i18n: {
    type: Boolean,
    default: false,
  },
  i18nContext: {
    type: String,
    default: undefined,
  },
});
const emit = defineEmits(['update:modelValue']);

const { value_, toggle } = useArrayInputValue(props, emit);
const valueText = useValueText();
</script>

<style scoped>
.has-error {
  box-shadow: 0px 0px 8px 0px var(--c2c-danger);
  /* border: 1px solid $danger; */
}

.multi-select-item {
  max-width: 100%;
  border: 1px solid var(--c2c-primary);
  color: var(--c2c-primary-text);
  background-color: var(--app-field-background);
  border-radius: 20px;
  padding: 0.2rem 0.75em;
  margin-bottom: 0.5rem;
  user-select: None;

  transition:
    box-shadow 100ms,
    background-color 200ms,
    color 100ms;
}

.multi-select-item:hover {
  box-shadow: 0 0 3px 0 var(--c2c-primary);
}

.multi-select-item:not(:last-child) {
  margin-right: 0.5rem;
}

.multi-select-item[checked] {
  color: white;
  background-color: var(--c2c-primary);
}
</style>
