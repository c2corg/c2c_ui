<template>
  <!-- in 3D, where the map turns: its needle points to the north, a click brings it up -->
  <div v-if="shell.is3d.value" class="ol-control c2c-map-compass" :title="$gettext('North up', 'Map controls')">
    <button type="button" :aria-label="$gettext('North up', 'Map controls')" @click="shell.resetNorth">
      <span class="c2c-map-compass-needle" :style="{ transform: `rotate(${-shell.bearing.value}deg)` }">▲</span>
    </button>
  </div>
</template>

<script setup lang="ts">
// The compass of the 3D view, in the #controls-top-left slot of MapShell.vue where its owner wants it (C2cMap: under
// the button that pins the map)
import type { PropType } from 'vue';

import type { MapShell } from './use-map-shell';

defineProps({
  shell: { type: Object as PropType<MapShell>, required: true },
});
</script>

<style scoped>
.c2c-map-compass-needle {
  display: inline-block;
  font-size: 0.8em;
  line-height: 1;
}
</style>
