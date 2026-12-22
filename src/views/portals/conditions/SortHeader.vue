<template>
  <th
    scope="col"
    class="sort-header"
    :class="{ 'is-sorted': active }"
    :aria-sort="active ? (direction === 'asc' ? 'ascending' : 'descending') : undefined"
    :title="title"
  >
    <button type="button" :data-sort="column" @click="$emit('sort', column)">
      <slot />
      <fa-icon v-if="active" :icon="direction === 'asc' ? 'angle-up' : 'angle-down'" class="sort-icon" />
    </button>
  </th>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import type { SortDirection, SortKey } from './conditions';

const props = defineProps({
  column: {
    type: String as PropType<SortKey>,
    required: true,
  },
  sort: {
    type: String as PropType<SortKey>,
    required: true,
  },
  direction: {
    type: String as PropType<SortDirection>,
    required: true,
  },
  title: {
    type: String,
    default: undefined,
  },
});

defineEmits<{ sort: [column: SortKey] }>();

const active = computed(() => props.sort === props.column);
</script>

<style scoped>
button {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: inherit;
  cursor: pointer;
}

button:hover {
  color: var(--c2c-link-text);
}

.sort-icon {
  margin-left: 0.2em;
  color: var(--c2c-primary-text);
}
</style>
