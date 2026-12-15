<template>
  <figure v-if="levels.length" class="snow-chart">
    <figcaption class="chart-title" v-translate>Off-piste snow depth</figcaption>
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-labelledby="`${id}-title ${id}-desc`" class="chart-svg">
      <title :id="`${id}-title`">{{ $gettext('Off-piste snow depth') }}</title>
      <desc :id="`${id}-desc`">{{ description }}</desc>

      <rect :width="W" :height="H" class="sky" />
      <path :d="mountain" class="mountain" />
      <path :d="ground" class="ground" />

      <!-- the date, and which side of the mountain is which -->
      <text v-if="date" x="8" y="18" class="chart-note">{{ date }}</text>
      <g class="chart-note" aria-hidden="true">
        <text :x="W / 2 - 24" y="18" text-anchor="end">{{ $gettext('N', 'cardinal point') }}</text>
        <path
          :d="`M${W / 2 - 18},14 H${W / 2 + 18} M${W / 2 - 18},14 l5,-3 m-5,3 l5,3 M${W / 2 + 18},14 l-5,-3 m5,3 l-5,3`"
        />
        <text :x="W / 2 + 24" y="18">{{ $gettext('S', 'cardinal point') }}</text>
      </g>

      <!-- the depth at each elevation: the north side on the left, the south side on the right -->
      <g v-for="level of levels" :key="level.elevation" class="depth-line">
        <line x1="0" :x2="W" :y1="level.y" :y2="level.y" />
        <text x="8" :y="level.y - 5" class="depth">{{ cm(level.north) }}</text>
        <text :x="W - 8" :y="level.y - 5" text-anchor="end" class="depth">{{ cm(level.south) }}</text>
        <text x="8" :y="level.y + 14" class="elevation">{{ meters(level.elevation) }}</text>
        <text :x="W - 8" :y="level.y + 14" text-anchor="end" class="elevation">{{ meters(level.elevation) }}</text>
      </g>

      <g class="limits">
        <text :x="W / 2" :y="H - 46" text-anchor="middle">{{ $gettext('Elevation of continuous snow cover:') }}</text>
        <text v-if="limitNorth !== undefined" x="12" :y="H - 20">
          {{ $gettext('North side: %{elevation}', { elevation: meters(limitNorth) }) }}
        </text>
        <text v-if="limitSouth !== undefined" :x="W - 12" :y="H - 20" text-anchor="end">
          {{ $gettext('South side: %{elevation}', { elevation: meters(limitSouth) }) }}
        </text>
      </g>
    </svg>
  </figure>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

import type { SnowCover } from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

// The snow depth of a bulletin of Météo-France drawn from its data, at the elevations it gives: the north side of a
// mountain on the left, the south side on the right, and the elevation from which the snow cover is continuous on
// each (the brown ground below it). A schematic: the lines are to scale, the mountain is not.

const props = defineProps<{ snowCover: SnowCover }>();

const { $dateUtils, $gettext, $language } = useGlobalProperties();
const id = useId();

const W = 520;
const H = 320;
const Y_PEAK = 38;
const Y_BASE = 232;

const limitNorth = computed(() => props.snowCover.limitNorth);
const limitSouth = computed(() => props.snowCover.limitSouth);

// the elevation of the ground line: the continuous snow cover limit, else below the lowest level
const bounds = computed(() => {
  const elevations = (props.snowCover.levels ?? []).map((level) => level.elevation);
  const lowest = Math.min(...elevations);
  const highest = Math.max(...elevations);
  const limits = [limitNorth.value, limitSouth.value].filter((limit): limit is number => limit !== undefined);
  const base = Math.min(lowest - 200, ...limits);
  // room for a summit above the highest level
  const top = highest + Math.max(300, (highest - base) * 0.6);
  return { base, top };
});

function y(elevation: number) {
  const { base, top } = bounds.value;
  return Y_BASE - ((elevation - base) / (top - base)) * (Y_BASE - Y_PEAK);
}

// highest first, as on the mountain
const levels = computed(() =>
  [...(props.snowCover.levels ?? [])]
    .filter((level) => level.north !== undefined || level.south !== undefined)
    .sort((a, b) => b.elevation - a.elevation)
    .map((level) => ({ ...level, y: y(level.elevation) }))
);

const mountain = computed(() => {
  const shoulder = (t: number) => Y_BASE - t * (Y_BASE - Y_PEAK);
  return `M120,${H} V${Y_BASE} L243,${Y_PEAK} L297,${shoulder(0.73)} L325,${shoulder(0.8)} L430,${Y_BASE} V${H} Z`;
});

// the ground: at the continuous snow limit of each side, a little lower towards the edges
const ground = computed(() => {
  const north = y(limitNorth.value ?? bounds.value.base);
  const south = y(limitSouth.value ?? bounds.value.base);
  return `M0,${H} V${north + 22} L50,${north + 12} L110,${north} L430,${south} L470,${south + 12} L${W},${south + 22} V${H} Z`;
});

const date = computed(() =>
  props.snowCover.date ? $dateUtils.toLocalizedString(new Date(`${props.snowCover.date}T12:00:00`), 'ddd D MMMM') : ''
);

function meters(elevation: number) {
  return `${elevation.toLocaleString($language.current)} m`;
}

function cm(depth?: number) {
  return depth === undefined ? '' : `${depth} cm`;
}

// the same figures, as text
const description = computed(() =>
  [
    ...levels.value.map((level) =>
      $gettext('%{elevation}: %{north} (north), %{south} (south)', {
        elevation: meters(level.elevation),
        north: cm(level.north) || '–',
        south: cm(level.south) || '–',
      })
    ),
    limitNorth.value !== undefined && limitSouth.value !== undefined
      ? $gettext('Continuous snow cover from %{north} (north side), %{south} (south side)', {
          north: meters(limitNorth.value),
          south: meters(limitSouth.value),
        })
      : '',
  ]
    .filter(Boolean)
    .join('. ')
);
</script>

<style scoped>
.snow-chart {
  margin: 0;
}

/* the banner of the charts of Météo-France: white text on the blue, in both themes */
.chart-title {
  background: var(--c2c-primary);
  color: var(--c2c-white);
  font-weight: bold;
  padding: 0.25rem 0.75rem;
}

.chart-svg {
  display: block;
  width: 100%;
  height: auto;
  /* the colours of a picture: the same in both themes */
  color: #000;
}

.sky {
  fill: #4a90e2;
}

.mountain {
  fill: #fff;
}

.ground {
  fill: #6f5f52;
}

.chart-note {
  font-size: 12px;
  fill: currentcolor;
}

.chart-note path {
  fill: none;
  stroke: currentcolor;
  stroke-width: 1;
}

.depth-line line {
  stroke: currentcolor;
  stroke-width: 1.2;
}

.depth {
  font-size: 17px;
  font-weight: bold;
  fill: currentcolor;
}

.elevation {
  font-size: 13px;
  fill: currentcolor;
}

.limits text {
  font-size: 13px;
  fill: #fff;
}
</style>
