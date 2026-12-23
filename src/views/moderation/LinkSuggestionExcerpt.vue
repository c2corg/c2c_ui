<template>
  <span
    >{{ parts.before }}<mark>{{ parts.words }}</mark
    >{{ parts.after }}</span
  >
</template>

<script setup lang="ts">
import type { TextParts } from './link-suggestions';

// a part of a text, the words of a suggestion highlighted
defineProps<{ parts: TextParts }>();
</script>

<style scoped>
mark {
  background: var(--app-highlight);
  color: var(--app-highlight-text);
}
</style>
