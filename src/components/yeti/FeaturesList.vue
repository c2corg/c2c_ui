<template>
  <ul class="featureslist">
    <li
      v-for="(feature, i) of features"
      :key="i"
      class="featureslist-item tag"
      @mouseenter="showFeature(i)"
      @mouseleave="hideFeature(i)"
    >
      <span>{{ feature.length }} points</span>
      <button class="delete is-small" @click="removeFeature(i)">x</button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import yetixEvents from '@/components/yeti/yetix-events';
import type { RouteLine } from '@/components/yeti/yetix-types';

defineProps({
  features: {
    type: Array as PropType<RouteLine[]>,
    required: true,
  },
});

// the map draws the line of that place in the route as it is told
function removeFeature(index: number) {
  yetixEvents.emit('removeFeature', index);
}

function showFeature(index: number) {
  yetixEvents.emit('showFeature', index);
}

function hideFeature(index: number) {
  yetixEvents.emit('hideFeature', index);
}
</script>

<style scoped>
.featureslist {
  margin: 0 -0.5rem;
}

.featureslist-item {
  margin: 0.25rem;
  font-size: 0.7em;

  &:hover,
  &:focus {
    background: var(--c2c-grey-lighter);
    cursor: default;
  }
}
</style>
