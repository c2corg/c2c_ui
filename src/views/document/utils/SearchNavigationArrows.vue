<template>
  <span v-if="navigation" class="search-navigation no-print">
    <template v-for="arrow of arrows" :key="arrow.icon">
      <document-link
        v-if="arrow.document"
        :document="arrow.document"
        :search-context="navigation.context.id"
        :title="arrow.label"
        :aria-label="arrow.label"
      >
        <fa-icon :icon="arrow.icon" />
      </document-link>
      <span v-else class="is-disabled" aria-hidden="true">
        <fa-icon :icon="arrow.icon" />
      </span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useSearchNavigation } from './search-navigation';

import { useGlobalProperties } from '@/js/composables/global-properties';

const { $gettext } = useGlobalProperties();
const navigation = useSearchNavigation();

const arrows = computed(() => [
  { icon: 'chevron-left', label: $gettext('Previous result'), document: navigation.value?.previous },
  { icon: 'chevron-right', label: $gettext('Next result'), document: navigation.value?.next },
]);
</script>

<style scoped>
.search-navigation {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.search-navigation > a {
  color: inherit;
}

.search-navigation > a:hover {
  color: var(--c2c-primary-text-hover);
}

.is-disabled {
  opacity: 0.3;
  cursor: default;
}
</style>
