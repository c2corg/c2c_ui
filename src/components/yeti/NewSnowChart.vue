<template>
  <figure v-if="days.length" class="snow-chart">
    <figcaption class="chart-title">
      {{ $gettext('Precipitation at %{elevation} m', { elevation: newSnow.elevation ?? '' }) }}
    </figcaption>
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-labelledby="`${id}-title ${id}-desc`" class="chart-svg">
      <title :id="`${id}-title`">{{ $gettext('Amounts accumulated over 24 hours') }}</title>
      <desc :id="`${id}-desc`">{{ description }}</desc>

      <text :x="W / 2" y="22" text-anchor="middle" class="chart-subtitle">
        {{ $gettext('Amounts accumulated over 24 hours') }}
      </text>

      <g class="legend" aria-hidden="true">
        <g v-for="item of legend" :key="item.name" :transform="`translate(${item.x},40)`">
          <rect width="14" height="14" rx="7" :class="item.name" />
          <text x="19" y="12">{{ item.label }}</text>
        </g>
      </g>

      <g class="axis" aria-hidden="true">
        <g v-for="tick of ticks" :key="tick.value">
          <line :x1="LEFT" :x2="W - RIGHT" :y1="tick.y" :y2="tick.y" :class="{ grid: tick.value > 0 }" />
          <text :x="LEFT - 6" :y="tick.y + 4" text-anchor="end">{{ tick.value }}</text>
        </g>
        <text :transform="`translate(14,${(TOP + BOTTOM) / 2}) rotate(-90)`" text-anchor="middle" class="axis-title">
          {{ $gettext('Snow (cm) / Rain (mm)') }}
        </text>
      </g>

      <g v-for="day of days" :key="day.date" aria-hidden="true">
        <g v-for="bar of day.bars" :key="bar.name">
          <rect :x="bar.x" :y="bar.y" :width="BAR" :height="bar.height" :class="bar.name" />
          <text :x="bar.x + BAR / 2" :y="bar.y - 4" text-anchor="middle" class="value">{{ bar.value }}</text>
        </g>
        <text :x="day.center" :y="H - 12" text-anchor="middle" :class="{ forecast: day.forecast }">
          {{ day.label }}
        </text>
      </g>
    </svg>
  </figure>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

import type { NewSnow } from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

// The fresh snow and the rain of a bulletin of Météo-France drawn from its data: for each day, the least and the most
// fresh snow in 24 h (cm) at an elevation, and the precipitation (mm) as rain.

const props = defineProps<{
  newSnow: NewSnow;
  // the day of the publication: the later days are forecasts
  published?: string;
}>();

const { $dateUtils, $gettext } = useGlobalProperties();
const id = useId();

const W = 560;
const H = 330;
const LEFT = 58;
const RIGHT = 10;
const TOP = 72;
const BOTTOM = H - 40;
const BAR = 20;
const GAP = 3;

type BarName = 'min' | 'max' | 'rain';

const amounts = computed(() =>
  (props.newSnow.days ?? []).map((day) => ({
    date: day.date,
    min: day.min ?? 0,
    max: day.max ?? 0,
    rain: day.precipitation ?? 0,
    forecast: !!props.published && day.date > props.published,
  }))
);

// a scale of 10, 20 or 50 between lines, with room over the highest value for its label
const scale = computed(() => {
  const highest = Math.max(0, ...amounts.value.flatMap((day) => [day.min, day.max, day.rain]));
  const step = highest <= 40 ? 10 : highest <= 100 ? 20 : 50;
  return { step, top: Math.max(2, Math.ceil((highest * 1.15) / step)) * step };
});

function y(value: number) {
  return BOTTOM - (value / scale.value.top) * (BOTTOM - TOP);
}

const ticks = computed(() =>
  Array.from({ length: scale.value.top / scale.value.step + 1 }, (_, i) => {
    const value = i * scale.value.step;
    return { value, y: y(value) };
  })
);

const days = computed(() => {
  const width = (W - LEFT - RIGHT) / Math.max(amounts.value.length, 1);
  return amounts.value.map((day, i) => {
    const groupWidth = 3 * BAR + 2 * GAP;
    const start = LEFT + i * width + (width - groupWidth) / 2;
    const bars = (['min', 'max', 'rain'] as BarName[]).map((name, j) => ({
      name,
      value: day[name],
      x: start + j * (BAR + GAP),
      y: y(day[name]),
      height: BOTTOM - y(day[name]),
    }));
    return {
      date: day.date,
      bars,
      center: LEFT + i * width + width / 2,
      label: $dateUtils.toLocalizedString(new Date(`${day.date}T12:00:00`), 'ddd D'),
      forecast: day.forecast,
    };
  });
});

const legend = computed(() => {
  const items: { name: BarName; label: string }[] = [
    { name: 'min', label: $gettext('Fresh snow min') },
    { name: 'max', label: $gettext('Fresh snow max') },
    { name: 'rain', label: $gettext('Rain') },
  ];
  // side by side, each as wide as its label (about 7 px a letter), the row centred
  const widths = items.map((item) => 19 + item.label.length * 7);
  const total = widths.reduce((sum, width) => sum + width, 0) + (items.length - 1) * 16;
  let x = (W - total) / 2;
  return items.map((item, i) => {
    const placed = { ...item, x };
    x += widths[i] + 16;
    return placed;
  });
});

// the same figures, as text: the forecasts are named (drawn in italics)
const description = computed(() => {
  const sentences = amounts.value.map((day) => {
    const values = {
      day: $dateUtils.toLocalizedString(new Date(`${day.date}T12:00:00`), 'ddd D MMMM'),
      min: day.min,
      max: day.max,
      rain: day.rain,
    };
    return day.forecast
      ? $gettext('%{day} (forecast): fresh snow %{min} to %{max} cm, rain %{rain} mm', values)
      : $gettext('%{day}: fresh snow %{min} to %{max} cm, rain %{rain} mm', values);
  });
  if (amounts.value.some((day) => day.forecast)) {
    sentences.push($gettext('The days in italics are forecasts'));
  }
  return sentences.join('. ');
});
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
  /* a picture on white, in both themes */
  background: #fff;
  color: #000;
  font-size: 13px;
}

text {
  fill: currentcolor;
}

.chart-subtitle {
  font-size: 17px;
  font-weight: bold;
}

.legend text {
  font-size: 14px;
}

.axis line {
  stroke: #999;
}

.axis line.grid {
  stroke-dasharray: 5 4;
}

.axis-title {
  font-size: 14px;
  font-weight: bold;
}

.value {
  font-size: 14px;
}

.forecast {
  font-style: italic;
}

.min {
  fill: #55e82c;
}

.max {
  fill: #3f7a0e;
}

.rain {
  fill: #1c1ca8;
}
</style>
