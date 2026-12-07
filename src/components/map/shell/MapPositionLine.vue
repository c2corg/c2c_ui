<template>
  <!-- the map moved away from the position followed: a line from the centre to it, and how far it is -->
  <svg class="c2c-map-position-line" aria-hidden="true">
    <line :x1="line.x1" :y1="line.y1" :x2="line.x2" :y2="line.y2" />
    <circle :cx="line.x1" :cy="line.y1" r="3" />
  </svg>
  <span
    class="c2c-map-position-distance"
    :style="{
      left: `${line.labelX}px`,
      top: `${line.labelY}px`,
      transform: `translate(-50%, -50%) rotate(${line.angle}deg) translateY(-0.8em)`,
    }"
    >{{ line.distance }}</span
  >
</template>

<script setup lang="ts">
// The line of useFollowPosition, in the #overlay slot of MapShell.vue
import type { PropType } from 'vue';

import type { PositionLine } from './use-follow-position';

defineProps({
  line: { type: Object as PropType<PositionLine>, required: true },
});
</script>

<style scoped>
/* above the map, under the buttons; it catches no pointer */
.c2c-map-position-line {
  position: absolute;
  inset: 0;
  overflow: hidden;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1;

  line {
    stroke: rgba(0, 60, 136, 0.8);
    stroke-width: 1.5px;
    stroke-dasharray: 4 3;
  }

  circle {
    fill: rgba(0, 60, 136, 0.8);
  }
}

/* written like the scale, a white halo around it */
.c2c-map-position-distance {
  position: absolute;
  z-index: 1;
  color: #333333;
  font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif;
  font-size: 10px;
  line-height: 1.3;
  white-space: nowrap;
  text-shadow:
    0 0 2px white,
    0 0 2px white,
    0 0 3px white;
  pointer-events: none;
}
</style>
