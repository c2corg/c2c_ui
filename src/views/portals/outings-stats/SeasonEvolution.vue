<template>
  <div class="season-evolution">
    <p v-if="!windows.length" class="has-text-grey" v-translate>
      Not enough outings to show how the season changes over the years.
    </p>

    <template v-else>
      <!-- the legend: the first years stay as a reference, the slider moves the compared years -->
      <ul class="season-legend">
        <li>
          <svg class="season-swatch" width="24" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="24" y2="4" class="season-line is-reference" />
          </svg>
          {{ windowLabel(reference) }}
        </li>
        <li v-if="compared !== reference">
          <svg class="season-swatch" width="24" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="24" y2="4" class="season-line is-compared" />
          </svg>
          {{ windowLabel(compared) }}
        </li>
      </ul>

      <div class="season-chart" @mouseleave="activeMonth = null">
        <svg
          :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
          role="img"
          :aria-label="
            $gettext('Share of the outings by month, %{reference} and %{compared}', {
              reference: yearsLabel(reference),
              compared: yearsLabel(compared),
            })
          "
        >
          <!-- recessive grid and its labels -->
          <g class="season-grid">
            <g v-for="tick of yTicks" :key="tick">
              <line :x1="MARGIN.left" :x2="WIDTH - MARGIN.right" :y1="y(tick)" :y2="y(tick)" />
              <text :x="MARGIN.left - 6" :y="y(tick)" text-anchor="end" dominant-baseline="middle">
                {{ percent(tick) }}
              </text>
            </g>
            <text
              v-for="month of MONTHS"
              :key="month"
              :x="x(month)"
              :y="HEIGHT - 8"
              text-anchor="middle"
              :class="{ 'is-active': month === activeMonth }"
            >
              {{ shortMonth(month) }}
            </text>
          </g>

          <line
            v-if="activeMonth !== null"
            class="season-crosshair"
            :x1="x(activeMonth)"
            :x2="x(activeMonth)"
            :y1="MARGIN.top"
            :y2="HEIGHT - MARGIN.bottom"
          />

          <path class="season-line is-reference" :d="linePath(reference)" />
          <template v-if="compared !== reference">
            <path class="season-line is-compared" :d="linePath(compared)" />
            <circle
              v-for="month of MONTHS"
              :key="month"
              class="season-marker"
              :cx="x(month)"
              :cy="y(compared.shares[month]!)"
              :r="month === activeMonth ? 5 : 4"
            />
          </template>

          <!-- the hover targets: a whole column per month, wider than the marks -->
          <rect
            v-for="month of MONTHS"
            :key="month"
            class="season-hit"
            :x="x(month) - step / 2"
            :y="MARGIN.top"
            :width="step"
            :height="HEIGHT - MARGIN.top - MARGIN.bottom"
            @mouseenter="activeMonth = month"
            @click="activeMonth = month"
          />
        </svg>

        <div
          v-if="activeMonth !== null"
          class="season-tooltip"
          :class="{ 'is-left': activeMonth > 6 }"
          :style="{ left: `${(x(activeMonth) / WIDTH) * 100}%` }"
        >
          <strong>{{ longMonth(activeMonth) }}</strong>
          <div>{{ yearsLabel(reference) }}&nbsp;: {{ percent(reference.shares[activeMonth]!) }}</div>
          <div v-if="compared !== reference">
            {{ yearsLabel(compared) }}&nbsp;: {{ percent(compared.shares[activeMonth]!) }}
          </div>
        </div>
      </div>

      <!-- the slider moves the compared years through time; the button plays them -->
      <div v-if="windows.length > 1" class="season-controls">
        <button
          type="button"
          class="button is-small"
          :aria-label="playing ? $gettext('Pause') : $gettext('Play')"
          :title="playing ? $gettext('Pause') : $gettext('Play')"
          @click="togglePlay"
        >
          <fa-icon :icon="playing ? 'pause' : 'play'" />
        </button>
        <input
          v-model.number="index"
          class="season-slider"
          type="range"
          min="1"
          :max="windows.length - 1"
          step="1"
          :aria-label="$gettext('Years compared')"
          :aria-valuetext="yearsLabel(compared)"
          @input="stop"
        />
        <span class="season-years">{{ yearsLabel(compared) }}</span>
      </div>

      <!-- the figures in words: the months that changed most, and the busiest month -->
      <ul v-if="compared !== reference" class="season-figures">
        <li v-for="[month] of changes" :key="month">
          {{ longMonth(month) }}&nbsp;: {{ percent(reference.shares[month]!) }} →
          <strong>{{ percent(compared.shares[month]!) }}</strong>
        </li>
        <li>
          {{
            $gettext('Busiest month: %{reference} → %{compared}', {
              reference: longMonth(peakMonth(reference)),
              compared: longMonth(peakMonth(compared)),
            })
          }}
        </li>
      </ul>

      <!-- the table view of the chart -->
      <details class="season-table">
        <summary v-translate>See the figures</summary>
        <table class="table is-narrow">
          <thead>
            <tr>
              <th></th>
              <th>{{ yearsLabel(reference) }}</th>
              <th v-if="compared !== reference">{{ yearsLabel(compared) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="month of MONTHS" :key="month">
              <th>{{ longMonth(month) }}</th>
              <td>{{ percent(reference.shares[month]!) }}</td>
              <td v-if="compared !== reference">{{ percent(compared.shares[month]!) }}</td>
            </tr>
          </tbody>
        </table>
      </details>

      <p class="season-note has-text-grey" v-translate>
        Share of the outings of each month, by window of 5 years (an outing counts in the month of its first day). The
        share neutralises the growth of the site; the way people publish their outings changes too.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type PropType } from 'vue';

import { biggestChanges, peakMonth, seasonWindows, type DatedOuting, type SeasonWindow } from './season-evolution';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatNumber } from '@/js/length-format';

const props = defineProps({
  outings: {
    type: Array as PropType<DatedOuting[]>,
    required: true,
  },
});

const { $gettext, $ngettext, $language } = useGlobalProperties();

const WIDTH = 640;
const HEIGHT = 260;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 44 };
const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
// a step of the animation, in milliseconds
const PLAY_STEP = 700;

const windows = computed(() => seasonWindows(props.outings));
// the compared window, the last one (the most recent years) by default; the first one is the reference
const index = ref(0);
watch(
  windows,
  (list) => {
    index.value = Math.max(list.length - 1, 0);
  },
  { immediate: true }
);
const reference = computed(() => windows.value[0]!);
const compared = computed(() => windows.value[Math.min(index.value, windows.value.length - 1)]!);
const changes = computed(() => biggestChanges(reference.value, compared.value));

const activeMonth = ref<number | null>(null);

// the scales: the same vertical scale for every window, so that the curves compare while the slider moves
const step = (WIDTH - MARGIN.left - MARGIN.right) / 12;
const x = (month: number) => MARGIN.left + (month + 0.5) * step;
const yMax = computed(() => {
  const max = Math.max(...windows.value.flatMap((window) => window.shares), 0.05);
  return Math.ceil(max * 20) / 20; // to the next 5 %
});
const y = (share: number) => MARGIN.top + (HEIGHT - MARGIN.top - MARGIN.bottom) * (1 - share / yMax.value);
const yTicks = computed(() => {
  const tickStep = yMax.value > 0.3 ? 0.1 : 0.05;
  const ticks = [];
  for (let tick = 0; tick <= yMax.value + 1e-9; tick += tickStep) {
    ticks.push(Math.round(tick * 100) / 100);
  }
  return ticks;
});

function linePath(window: SeasonWindow) {
  return window.shares.map((share, month) => `${month ? 'L' : 'M'}${x(month)},${y(share)}`).join(' ');
}

// 12 %, 12,5 % (fr)
function percent(share: number) {
  return formatNumber(share, $language?.current, { style: 'percent', maximumFractionDigits: 0 });
}

function monthName(month: number, format: 'short' | 'long') {
  const name = new Intl.DateTimeFormat($language?.current, { month: format }).format(new Date(2000, month, 1));
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}
const shortMonth = (month: number) => monthName(month, 'short');
const longMonth = (month: number) => monthName(month, 'long');

// 2008–2012, or 2010 for a window of one year
const yearsLabel = (window: SeasonWindow) =>
  window.start === window.end ? String(window.start) : `${window.start}–${window.end}`;
const windowLabel = (window: SeasonWindow) =>
  $ngettext('%{years} (%{n} outing)', '%{years} (%{n} outings)', window.count, {
    years: yearsLabel(window),
    n: formatNumber(window.count, $language?.current),
  });

// the animation: from the first compared window to the last one, then it stops
const playing = ref(false);
let timer: ReturnType<typeof setInterval> | null = null;

function stop() {
  playing.value = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function togglePlay() {
  if (playing.value) {
    stop();
    return;
  }
  if (index.value >= windows.value.length - 1) {
    index.value = 1;
  }
  playing.value = true;
  timer = setInterval(() => {
    if (index.value >= windows.value.length - 1) {
      stop();
    } else {
      index.value++;
    }
  }, PLAY_STEP);
}

onBeforeUnmount(stop);
</script>

<style scoped>
.season-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
  margin-bottom: 0.5rem;
  font-size: 0.875rem;

  li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
}

.season-chart {
  position: relative;
  max-width: 720px;

  svg {
    display: block;
    width: 100%;
    height: auto;
  }
}

.season-grid {
  line {
    stroke: var(--app-border);
    stroke-width: 1;
  }

  text {
    fill: var(--app-text-muted);
    font-size: 11px;

    &.is-active {
      fill: currentColor;
      font-weight: bold;
    }
  }
}

.season-line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;

  /* the reference: dashed, so that it does not rely on its colour alone */
  &.is-reference {
    stroke: var(--app-text-muted);
    stroke-dasharray: 5 4;
  }

  &.is-compared {
    stroke: var(--c2c-primary-text);
  }
}

.season-marker {
  fill: var(--c2c-primary-text);
  stroke: var(--app-surface);
  stroke-width: 2;
}

.season-crosshair {
  stroke: var(--app-text-muted);
  stroke-width: 1;
}

.season-hit {
  fill: transparent;
  cursor: crosshair;
}

.season-tooltip {
  position: absolute;
  top: 0;
  transform: translateX(8px);
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--app-border);
  border-radius: 4px;
  background: var(--app-surface);
  box-shadow: 0 2px 6px rgba(10, 10, 10, 0.2);
  font-size: 0.75rem;
  white-space: nowrap;
  pointer-events: none;

  &.is-left {
    transform: translateX(calc(-100% - 8px));
  }
}

.season-controls {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: 720px;
  margin-top: 0.5rem;
}

.season-slider {
  flex: 1;
  accent-color: var(--c2c-primary);
}

.season-years {
  min-width: 6rem;
  font-variant-numeric: tabular-nums;
  font-weight: bold;
}

.season-figures {
  margin-top: 0.75rem;
  font-size: 0.875rem;
}

.season-table {
  margin-top: 0.5rem;
  font-size: 0.875rem;

  summary {
    cursor: pointer;
  }
}

.season-note {
  margin-top: 0.5rem;
  font-size: 0.75rem;
}
</style>
