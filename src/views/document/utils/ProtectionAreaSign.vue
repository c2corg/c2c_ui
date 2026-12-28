<template>
  <!-- the sign of a regulation, as large as what holds it: its pictogram, or one drawn as they are -->
  <img v-if="rulePictogram(rule)" class="protection-area-sign" :src="rulePictogram(rule)!" alt="" loading="lazy" />
  <span v-else class="protection-area-sign is-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import { ruleFallbackIcon, rulePictogram } from '@/components/map/biodiv-advice';
import type { BiodivRule } from '@/components/map/biodiv-areas';

defineProps({
  rule: {
    type: Object as PropType<BiodivRule>,
    required: true,
  },
});
</script>

<style scoped>
.protection-area-sign {
  display: flex;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  background: rgb(0, 113, 60); /* the green of the pictograms of Biodiv'Sports: a sign holds its place while it loads */
}

.is-fallback {
  align-items: center;
  justify-content: center;
  color: rgb(255, 221, 0);
}
</style>
