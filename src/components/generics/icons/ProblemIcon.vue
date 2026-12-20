<template>
  <img
    v-if="image"
    :src="image"
    :width="size"
    :height="size"
    :alt="title ?? ''"
    :title="title"
    class="problem-picto"
    loading="lazy"
  />
  <svg
    v-else
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    viewBox="0 0 100 70"
    :role="title ? 'img' : undefined"
    :aria-label="title"
    :aria-hidden="title ? undefined : 'true'"
  >
    <title v-if="title">{{ title }}</title>
    <!-- the slope every one of these pictograms shares: a snow band above a darker, undercut one, in the same two
    colours for every problem -->
    <path class="slope-snow" d="M8,58 L58,14 L96,14 L46,58 Z" />
    <path class="slope-shadow" d="M8,58 L46,58 L52,47 L19,47 Z" />
    <path class="slope-outline" d="M8,58 L58,14 L96,14 L46,58 Z M19,47 L52,47" fill="none" />

    <g v-if="type === 'cornices'" class="accent">
      <path d="M58,14 q10,-10 20,-2 q6,5 -2,9 q4,-7 -4,-9 q-7,-2 -14,2 Z" />
    </g>

    <g v-else-if="type === 'favourable_situation'" class="accent">
      <circle cx="70" cy="10" r="6" />
      <path
        d="M70,0 L70,2 M80,10 L78,10 M60,10 L62,10 M77,3 L75.5,4.5 M63,3 L64.5,4.5 M77,17 L75.5,15.5 M63,17 L64.5,15.5"
        stroke-linecap="round"
      />
      <path d="M22,42 L28,48 L40,32" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
    </g>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { findAvalancheProblemUrl } from '@/js/asset-urls/avalanche-problems';

// the EAWS pictogram of a typical avalanche situation, as Météo-France uses them (src/assets/img/avalanche-problems/
// <type>.png: new snow, wind slab, persistent weak layers, wet snow, gliding snow; the avalancheProblems of the other
// EAWS services have the same ids). The other types have no pictogram: a small SVG, a slope with a glyph of the
// problem, or the plain slope alone (no distinct problem, or a type we do not know)
export type ProblemIconType =
  | 'new_snow'
  | 'wind_slab'
  | 'persistent_weak_layers'
  | 'wet_snow'
  | 'gliding_snow'
  | 'cornices'
  | 'favourable_situation'
  | 'no_distinct_avalanche_problem';

const props = withDefaults(defineProps<{ type: ProblemIconType | string; size?: number; title?: string }>(), {
  size: 32,
  title: undefined,
});

// the pictogram of Météo-France when we have it (drawn for a white background, kept on its own tile), else the SVG. Both
// are decorative (empty alt, aria-hidden) without a title: a name is next to them, or the page names the problem
const image = computed(() => findAvalancheProblemUrl(`${props.type}.png`));
</script>

<style scoped>
.problem-picto {
  /* the pictograms are not square: whole in the box */
  object-fit: contain;
  background: #fff;
  border-radius: 3px;
  vertical-align: middle;
}

.slope-snow {
  fill: #bcd4e6;
  stroke: #1a1a1a;
  stroke-width: 2;
  stroke-linejoin: round;
}
.slope-shadow {
  fill: #6c8aa3;
  stroke: #1a1a1a;
  stroke-width: 1.5;
  stroke-linejoin: round;
}
.slope-outline {
  stroke: #1a1a1a;
  stroke-width: 2;
  stroke-linejoin: round;
}
.accent {
  fill: #1a1a1a;
  stroke: #1a1a1a;
  stroke-width: 2.5;
}
.accent circle {
  fill: #f6921e;
  stroke: none;
}
.accent path[stroke-linecap='round'] {
  fill: none;
}
</style>
