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

    <g v-if="type === 'new_snow'" class="accent">
      <path d="M64,10 L64,2 M60,6 L68,6 M61,3 L67,9 M67,3 L61,9" />
      <path d="M78,16 L78,8 M74,12 L82,12 M75,9 L81,15 M81,9 L75,15" />
      <path d="M50,24 L50,18 M47,21 L53,21" />
    </g>

    <g v-else-if="type === 'wind_slab'" class="accent">
      <path d="M62,8 h16 a4,4 0 1 0 -4,-4" fill="none" stroke-linecap="round" />
      <path d="M30,30 L46,26 M34,36 L50,32" fill="none" stroke-linecap="round" />
      <path d="M22,33 L30,30 L27,25 M26,39 L34,36 L31,31" fill="none" stroke-linecap="round" />
    </g>

    <g v-else-if="type === 'persistent_weak_layers'" class="accent">
      <path d="M14,52 L26,46 L38,52 L50,46" fill="none" stroke-dasharray="3 2" />
      <path d="M26,46 L23,40 L29,40 Z" />
    </g>

    <g v-else-if="type === 'wet_snow'" class="accent">
      <circle cx="70" cy="10" r="6" />
      <path d="M70,0 L70,2 M80,10 L78,10 M60,10 L62,10 M77,3 L75.5,4.5 M63,3 L64.5,4.5" stroke-linecap="round" />
      <path d="M30,30 q-4,6 0,10 q4,-2 0,-10 Z" />
    </g>

    <g v-else-if="type === 'gliding_snow'" class="accent">
      <path d="M20,50 L40,38 L48,38 L28,50 Z" class="slope-snow" />
      <path d="M20,50 L40,38 M24,44 L10,52" stroke-linecap="round" />
    </g>

    <g v-else-if="type === 'cornices'" class="accent">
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

import { findAssetUrl } from '@/js/asset-urls';

// a Météo-France "situation avalancheuse typique" (their pictogram, src/assets/img/avalanche-problems/<type>.png, for
// the types we have), or the same family of problem for a service with no SAT (EAWS' avalancheProblems have the same
// ids), and for the types we have no pictogram of: a small SVG, a shared slope plus a glyph of the problem. 'none':
// the plain slope alone (no distinct problem, or the type is not one of the set below)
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
const image = computed(() => findAssetUrl('avalanche-problems', `${props.type}.png`));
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
