<template>
  <!-- the number of a line on its colour, with the icon of its mode where it is not said beside -->
  <span class="transport-badge" :style="{ backgroundColor: colour, color: textColour }">
    <img v-if="mode" :src="assetUrl('boxes', `${modeIcon(mode)}.svg`)" alt="" :style="{ filter: iconFilter }" />
    <span v-if="label">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { assetUrl } from '@/js/asset-urls';
import { modeIcon, readableTextColour } from '@/js/transport-utils';

const props = defineProps<{
  label?: string;
  /** Bus, tram, train... as OpenStreetMap writes them; none: no icon */
  mode?: string;
  /** #rrggbb */
  colour: string;
}>();

const textColour = computed(() => readableTextColour(props.colour));
// the icons are grey: black or white as the text
const iconFilter = computed(() => (textColour.value === '#ffffff' ? 'brightness(0) invert(1)' : 'brightness(0)'));
</script>

<style scoped>
.transport-badge {
  display: inline-flex;
  gap: 0.3em;
  align-items: center;
  padding: 0.1em 0.6em;
  border-radius: 1em;
  /* some lines are white */
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 12%);
  font-weight: bold;
  line-height: 1.6;
  white-space: nowrap;

  img {
    height: 1em;
  }
}
</style>
