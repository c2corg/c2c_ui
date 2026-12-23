<template>
  <button type="button" class="star-button" :class="{ 'is-starred': starred }" :aria-pressed="starred" :title="label">
    <fa-icon icon="star" />
    <span class="is-sr-only">{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  starred: {
    type: Boolean,
    default: false,
  },
  name: {
    type: String,
    required: true,
  },
});

const { $gettext } = useGlobalProperties();

// the same label whatever the state, which aria-pressed tells
const label = computed(() => $gettext('Keep %{name} in my massifs', { name: props.name }));
</script>

<style scoped>
.star-button {
  padding: 0.25rem;
  border: 0;
  background: none;
  color: var(--app-control-border);
  font: inherit;
  cursor: pointer;
}

.star-button.is-starred {
  color: var(--c2c-secondary);
}
</style>
