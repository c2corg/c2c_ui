<template>
  <div class="pt-share">
    <p v-if="!years.length" class="has-text-grey" v-translate>Not enough outings to show a share by year.</p>

    <template v-else>
      <div class="pt-chart" @mouseleave="activeYear = null">
        <svg
          :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
          role="img"
          :aria-label="$gettext('Share of the outings by public transport, by year')"
        >
          <g class="pt-grid">
            <g v-for="tick of yTicks" :key="tick">
              <line :x1="MARGIN.left" :x2="WIDTH - MARGIN.right" :y1="y(tick)" :y2="y(tick)" />
              <text :x="MARGIN.left - 6" :y="y(tick)" text-anchor="end" dominant-baseline="middle">
                {{ percent(tick) }}
              </text>
            </g>
            <text
              v-for="year of xLabels"
              :key="year.year"
              :x="x(year.index)"
              :y="HEIGHT - 8"
              text-anchor="middle"
              :class="{ 'is-active': year.year === activeYear?.year }"
            >
              {{ year.year }}
            </text>
          </g>

          <path class="pt-line" :d="linePath" />
          <circle
            v-for="(year, i) of years"
            :key="year.year"
            class="pt-marker"
            :cx="x(i)"
            :cy="y(year.share)"
            :r="year.year === activeYear?.year ? 5 : 4"
          />

          <!-- the hover targets: a whole column per year -->
          <rect
            v-for="(year, i) of years"
            :key="year.year"
            class="pt-hit"
            :x="x(i) - step / 2"
            :y="MARGIN.top"
            :width="step"
            :height="HEIGHT - MARGIN.top - MARGIN.bottom"
            @mouseenter="activeYear = year"
            @click="activeYear = year"
          />
        </svg>

        <div
          v-if="activeYear"
          class="pt-tooltip"
          :class="{ 'is-left': activeIndex > years.length / 2 }"
          :style="{ left: `${(x(activeIndex) / WIDTH) * 100}%` }"
        >
          <strong>{{ activeYear.year }}</strong>
          <div>
            {{
              $gettext('%{share} (%{count} of %{total} outings)', {
                share: percent(activeYear.share),
                count: number(activeYear.count),
                total: number(activeYear.total),
              })
            }}
          </div>
        </div>
      </div>

      <details class="pt-table">
        <summary v-translate>See the figures</summary>
        <table class="table is-narrow">
          <thead>
            <tr>
              <th v-translate>Year</th>
              <th v-translate>Outings</th>
              <th v-translate>By public transport</th>
              <th v-translate>Share</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="year of years" :key="year.year">
              <th>{{ year.year }}</th>
              <td>{{ number(year.total) }}</td>
              <td>{{ number(year.count) }}</td>
              <td>{{ percent(year.share) }}</td>
            </tr>
          </tbody>
        </table>
      </details>

      <p class="pt-note has-text-grey" v-translate>
        The outings whose author ticked "public transport". The box is optional: the share is lower than the reality.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type PropType } from 'vue';

import { publicTransportShares, type PublicTransportYear, type TransportOuting } from './public-transport-share';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatNumber } from '@/js/length-format';

const props = defineProps({
  outings: {
    type: Array as PropType<TransportOuting[]>,
    required: true,
  },
});

const { $gettext, $language } = useGlobalProperties();

const WIDTH = 640;
const HEIGHT = 220;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 44 };

const years = computed(() => publicTransportShares(props.outings));
const activeYear = ref<PublicTransportYear | null>(null);
const activeIndex = computed(() => years.value.findIndex((year) => year.year === activeYear.value?.year));

const step = computed(() => (WIDTH - MARGIN.left - MARGIN.right) / Math.max(years.value.length, 1));
const x = (index: number) => MARGIN.left + (index + 0.5) * step.value;
const yMax = computed(() => Math.ceil(Math.max(...years.value.map((year) => year.share), 0.05) * 20) / 20);
const y = (share: number) => MARGIN.top + (HEIGHT - MARGIN.top - MARGIN.bottom) * (1 - share / yMax.value);
const yTicks = computed(() => {
  const tickStep = yMax.value > 0.3 ? 0.1 : yMax.value > 0.1 ? 0.05 : 0.01;
  const ticks = [];
  for (let tick = 0; tick <= yMax.value + 1e-9; tick += tickStep) {
    ticks.push(Math.round(tick * 100) / 100);
  }
  return ticks;
});
// a label every few years when there are many
const xLabels = computed(() => {
  const every = Math.ceil(years.value.length / 10);
  return years.value
    .map((year, index) => ({ year: year.year, index }))
    .filter(({ index }) => index % every === 0 || index === years.value.length - 1);
});
const linePath = computed(() => years.value.map((year, i) => `${i ? 'L' : 'M'}${x(i)},${y(year.share)}`).join(' '));

const percent = (share: number) =>
  formatNumber(share, $language?.current, { style: 'percent', maximumFractionDigits: 1 });
const number = (value: number) => formatNumber(value, $language?.current);
</script>

<style scoped>
.pt-chart {
  position: relative;
  max-width: 720px;

  svg {
    display: block;
    width: 100%;
    height: auto;
  }
}

.pt-grid {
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

.pt-line {
  fill: none;
  stroke: var(--c2c-primary-text);
  stroke-width: 2;
  stroke-linejoin: round;
}

.pt-marker {
  fill: var(--c2c-primary-text);
  stroke: var(--app-surface);
  stroke-width: 2;
}

.pt-hit {
  fill: transparent;
  cursor: crosshair;
}

.pt-tooltip {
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

.pt-table {
  margin-top: 0.5rem;
  font-size: 0.875rem;

  summary {
    cursor: pointer;
  }
}

.pt-note {
  margin-top: 0.5rem;
  font-size: 0.75rem;
}
</style>
