<template>
  <!-- the aspects of a bulletin, as a small rose: the north up -->
  <svg
    class="aspect-rose"
    viewBox="-12 -16 24 28"
    :width="size"
    :height="(size * 28) / 24"
    role="img"
    :aria-label="label"
  >
    <title>{{ label }}</title>
    <text class="north" x="0" y="-11">N</text>
    <path
      v-for="(aspect, i) of ASPECTS"
      :key="aspect"
      :class="{ 'is-on': aspects.includes(aspect) }"
      :data-aspect="aspect"
      d="M0,0 L-4.2,-10.1 A11,11 0 0 1 4.2,-10.1 Z"
      :transform="`rotate(${i * 45})`"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const props = defineProps({
  aspects: {
    type: Array as PropType<string[]>,
    required: true,
  },
  size: {
    type: Number,
    default: 26,
  },
});

const label = computed(() => ASPECTS.filter((aspect) => props.aspects.includes(aspect)).join(', '));
</script>

<style scoped>
.aspect-rose {
  vertical-align: middle;
}

path {
  fill: var(--c2c-grey-lighter);
  stroke: var(--app-surface);
  stroke-width: 0.8;
}

path.is-on {
  fill: var(--c2c-primary);
}

.north {
  fill: var(--app-text-muted);
  font-size: 6px;
  text-anchor: middle;
}
</style>
