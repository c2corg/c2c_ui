<template>
  <p v-if="total" class="itinevert-stats">
    <span class="itinevert-stat">
      {{
        $gettext('%{count} outings without a car shared', {
          count: total.toLocaleString($language.current?.replace('_', '-') ?? undefined),
        })
      }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

/** The module `stats` of the texts (markdown-modules.ts): the number of outings with soft mobility */
const promise = (c2c.outing as DocumentService).getAll({ owpt: 'true', limit: 1 });
const total = computed<number>(() => promise.data?.total ?? 0);
</script>

<style scoped>
.itinevert-stats {
  margin-bottom: 1rem;
}

.itinevert-stat {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.9rem;
  border-radius: 999px;
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  font-weight: 600;
}
</style>
