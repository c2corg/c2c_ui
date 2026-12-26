<template>
  <!-- the snow depth, the temperature and the wind of the last days, in panels on one time axis (a unit each: never two
       axes on one panel). A missing value is a gap. A station read by an observer has points, no line. The values are read with
       the pointer or the arrow keys; the sentences under the panels say what they show -->
  <figure ref="root" class="weather-chart">
    <div
      v-if="panels.length"
      class="weather-chart-panels"
      tabindex="0"
      role="group"
      :aria-label="$gettext('Chart of the last 7 days. Read the values with the left and right arrow keys.')"
      @pointermove="onPointer"
      @pointerdown="onPointer"
      @pointerleave="onPointerLeave"
      @pointercancel="active = null"
      @keydown="onKeydown"
      @blur="leave"
    >
      <div v-for="(panel, index) of panels" :key="panel.name" class="weather-chart-panel" :data-test="panel.name">
        <div class="weather-chart-title" aria-hidden="true">
          {{ panel.title }}
          <template v-if="panel.legend">
            <span v-for="item of panel.legend" :key="item.name" class="weather-chart-key" :class="item.name">
              {{ item.label }}
            </span>
          </template>
        </div>
        <svg :width="width" :height="panel.height" aria-hidden="true">
          <defs v-if="panel.name === 'temperature'">
            <clipPath :id="`${id}-warm`">
              <rect x="0" y="0" :width="width" :height="panel.zero" />
            </clipPath>
            <clipPath :id="`${id}-cold`">
              <rect x="0" :y="panel.zero" :width="width" :height="panel.height - panel.zero" />
            </clipPath>
          </defs>
          <line
            v-for="midnight of midnights"
            :key="midnight"
            class="grid"
            :x1="x(midnight)"
            :x2="x(midnight)"
            :y1="TOP"
            :y2="panel.bottom"
          />
          <g v-for="tick of panel.ticks" :key="tick.value">
            <line
              class="grid"
              :class="{ 'is-zero': tick.value === 0 }"
              :x1="LEFT"
              :x2="width - RIGHT"
              :y1="tick.y"
              :y2="tick.y"
            />
            <text class="tick" :x="LEFT - 6" :y="tick.y + 3.5" text-anchor="end">{{ tick.label }}</text>
          </g>
          <g
            v-for="part of panel.parts"
            :key="part.name"
            :class="part.name"
            :clip-path="part.clip ? `url(#${id}-${part.name})` : undefined"
          >
            <path v-for="(d, i) of part.areas" :key="`area-${i}`" class="area" :d="d" />
            <path v-for="(d, i) of part.lines" :key="`line-${i}`" class="line" :d="d" />
          </g>
          <circle
            v-for="dot of panel.dots"
            :key="`${dot.tone}-${dot.time}`"
            class="dot"
            :class="dot.tone"
            :cx="x(dot.time)"
            :cy="dot.y"
            :r="manual ? 4 : 2.5"
          />
          <line
            v-if="active !== null"
            class="crosshair"
            :x1="x(activeTime)"
            :x2="x(activeTime)"
            y1="0"
            :y2="panel.bottom"
          />
          <template v-if="index === panels.length - 1">
            <text
              v-for="day of days"
              :key="day.time"
              class="tick"
              :x="day.x"
              :y="panel.height - 4"
              text-anchor="middle"
            >
              {{ day.label }}
            </text>
          </template>
        </svg>
      </div>
      <div v-if="active !== null" class="floating-tooltip weather-chart-tooltip" :style="tooltipStyle">
        <div class="weather-chart-tooltip-time">{{ reading.time }}</div>
        <div v-for="value of reading.values" :key="value.name">
          {{ value.title }}: <strong>{{ value.text }}</strong>
        </div>
      </div>
    </div>
    <span class="is-sr-only" aria-live="polite">{{ announced }}</span>
    <figcaption class="weather-chart-summary">
      <p v-for="sentence of summary" :key="sentence">{{ sentence }}</p>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { scaleLinear } from 'd3-scale';
import { computed, onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue';

import {
  areaPath,
  extremes,
  linePath,
  nearestIndex,
  parisMidnights,
  runs,
  type Sample,
  type Series,
} from './weather-chart';
import {
  compassLabels,
  formatDay,
  formatNumber,
  formatSnowDepth,
  formatTemperature,
  formatTime,
  formatWindSpeed,
  kmh,
  windFrom,
} from './weather-stations';

import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{
  /** ISO times, in UTC */
  times: string[];
  snowDepth?: Series;
  temperature?: Series;
  /** M/s, as the API gives them */
  windSpeed?: Series;
  windGust?: Series;
  /** Degrees the wind comes from */
  windDirection?: Series;
  /** Read by an observer once or twice a day: points */
  manual?: boolean;
  /** The sensors of the station, to say which of them measured nothing */
  sensors: string[];
}>();

const DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
const LEFT = 34;
const RIGHT = 6;
const TOP = 6;
const PLOT_HEIGHT = 84;
const AXIS_HEIGHT = 18;

const { $gettext, $language } = useGlobalProperties();
const id = useId();
const language = computed(() => $language.current);

const root = useTemplateRef<HTMLElement>('root');
const width = ref(320);
let observer: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return;
  // the figure, not the panels: a station may have none
  observer = new ResizeObserver(() => {
    if (root.value?.clientWidth) width.value = root.value.clientWidth;
  });
  observer.observe(root.value!);
});
onBeforeUnmount(() => observer?.disconnect());

const timestamps = computed(() => props.times.map((time) => Date.parse(time)));
// the last 7 days as they are now: what stopped before leaves its room empty
const end = computed(() => Math.max(Date.now(), ...timestamps.value.slice(-1)));
const start = computed(() => end.value - DAYS * DAY);
const x = (time: number) => LEFT + ((time - start.value) / (end.value - start.value)) * (width.value - LEFT - RIGHT);

const midnights = computed(() => parisMidnights(start.value, end.value));
const days = computed(() => {
  const bounds = [start.value, ...midnights.value, end.value];
  const short = (width.value - LEFT - RIGHT) / DAYS < 44;
  return bounds.slice(1).flatMap((to, i) => {
    const from = bounds[i];
    // no label on a day cut too short to hold it
    if (x(to) - x(from) < (short ? 16 : 36)) return [];
    return [{ time: from, x: (x(from) + x(to)) / 2, label: formatDay((from + to) / 2, language.value, short) }];
  });
});

// the series of a panel over the window, null when it measured nothing
const measured = (values: Series | undefined) => {
  if (!values) return null;
  const all = runs(
    timestamps.value,
    values.map((value, i) => (timestamps.value[i] >= start.value ? value : null))
  );
  return all.length ? all : null;
};
const snowRuns = computed(() => measured(props.snowDepth));
const temperatureRuns = computed(() => measured(props.temperature));
// the wind is shown in km/h
const inKmh = (values: Series | undefined) =>
  values?.map((value) => (value === null || value === undefined ? null : kmh(value)));
const speedRuns = computed(() => measured(inKmh(props.windSpeed)));
const gustRuns = computed(() => measured(inKmh(props.windGust)));

type PanelName = 'snowDepth' | 'temperature' | 'wind';

// a line of a panel: its class gives its colour
type Line = { name: string; runs: Sample[][]; label?: string };

type Panel = {
  name: PanelName;
  title: string;
  /** What has values only: a panel without any is not drawn */
  lines: Line[];
  /** The lowest top of the scale, and the least it spans: a flat day is not blown up */
  minHigh: number;
  minSpan: number;
  /** Filled down to 0 */
  area: boolean;
  /** The line above and under 0 in two colours: drawn twice, each cut at 0 */
  split?: boolean;
};

const configs = computed<Panel[]>(() => {
  const line = (name: string, all: Sample[][] | null, label?: string): Line[] =>
    all ? [{ name, runs: all, label }] : [];
  const panels: Panel[] = [
    {
      name: 'snowDepth',
      title: `${$gettext('Snow depth')} (cm)`,
      lines: line('snow', snowRuns.value),
      minHigh: 10,
      minSpan: 4,
      area: true,
    },
    {
      name: 'temperature',
      title: `${$gettext('Temperature')} (°C)`,
      lines: line('temperature', temperatureRuns.value),
      minHigh: 0,
      minSpan: 4,
      area: true,
      split: true,
    },
    {
      name: 'wind',
      title: `${$gettext('Wind')} (km/h)`,
      // the gusts first: the mean wind is drawn over them
      lines: [
        ...line('gust', gustRuns.value, $gettext('Gusts')),
        ...line('speed', speedRuns.value, $gettext('Mean wind')),
      ],
      minHigh: 20,
      minSpan: 20,
      area: false,
    },
  ];
  return panels.filter((panel) => panel.lines.length);
});

const toneOf = (config: Panel, line: Line, value: number) => (config.split ? (value > 0 ? 'warm' : 'cold') : line.name);

function panelOf(config: Panel, isLast: boolean) {
  const values = config.lines.flatMap((line) => line.runs.flat()).map((sample) => sample.value);
  let low = Math.min(0, ...values);
  let high = Math.max(config.minHigh, ...values);
  if (high - low < config.minSpan) {
    if (high > 0) high = low + config.minSpan;
    else low = high - config.minSpan;
  }
  const scale = scaleLinear()
    .domain([low, high])
    .nice(3)
    .range([TOP + PLOT_HEIGHT, TOP]);
  const y = (value: number) => scale(value);
  const joined = (line: Line) => (props.manual ? [] : line.runs.filter((run) => run.length > 1));
  const alone = (line: Line) => (props.manual ? line.runs : line.runs.filter((run) => run.length === 1)).flat();
  const parts = config.lines.flatMap((line) => {
    const paths = {
      areas: config.area ? joined(line).map((run) => areaPath(run, x, y)) : [],
      lines: joined(line).map((run) => linePath(run, x, y)),
    };
    return config.split
      ? ['cold', 'warm'].map((name) => ({ name, clip: true, ...paths }))
      : [{ name: line.name, clip: false, ...paths }];
  });
  return {
    name: config.name,
    title: config.title,
    legend:
      config.lines.length > 1 || config.name === 'wind'
        ? config.lines.map(({ name, label }) => ({ name, label })).reverse()
        : null,
    height: TOP + PLOT_HEIGHT + (isLast ? AXIS_HEIGHT : TOP),
    bottom: TOP + PLOT_HEIGHT,
    zero: y(0),
    ticks: scale.ticks(3).map((value) => ({ value, y: y(value), label: formatNumber(value, language.value) })),
    parts,
    dots: config.lines.flatMap((line) =>
      alone(line).map((sample) => ({ time: sample.time, y: y(sample.value), tone: toneOf(config, line, sample.value) }))
    ),
  };
}

const panels = computed(() => configs.value.map((config, i) => panelOf(config, i === configs.value.length - 1)));

const summary = computed(() => {
  const sentences: string[] = [];
  const at = (sample: Sample) => formatTime(sample.time, language.value);
  const snow = extremes(snowRuns.value?.flat() ?? []);
  if (snow) {
    sentences.push(
      $gettext('Snow depth over 7 days: lowest %{min} (%{minTime}), highest %{max} (%{maxTime}).', {
        min: formatSnowDepth(snow.min.value, language.value),
        minTime: at(snow.min),
        max: formatSnowDepth(snow.max.value, language.value),
        maxTime: at(snow.max),
      })
    );
  } else if (props.sensors.includes('snow_depth')) {
    sentences.push($gettext('No snow depth measured over the last 7 days.'));
  }
  const temperature = extremes(temperatureRuns.value?.flat() ?? []);
  if (temperature) {
    sentences.push(
      $gettext('Temperature over 7 days: lowest %{min} (%{minTime}), highest %{max} (%{maxTime}).', {
        min: formatTemperature(temperature.min.value, language.value),
        minTime: at(temperature.min),
        max: formatTemperature(temperature.max.value, language.value),
        maxTime: at(temperature.max),
      })
    );
  } else if (props.sensors.includes('temperature')) {
    sentences.push($gettext('No temperature measured over the last 7 days.'));
  }
  const speed = extremes(speedRuns.value?.flat() ?? [])?.max;
  const gust = extremes(gustRuns.value?.flat() ?? [])?.max;
  // back to m/s: the format converts
  const wind = (sample: Sample) => formatWindSpeed(sample.value / kmh(1), language.value);
  if (speed && gust) {
    sentences.push(
      $gettext('Wind over 7 days: mean wind up to %{speed} (%{speedTime}), gusts up to %{gust} (%{gustTime}).', {
        speed: wind(speed),
        speedTime: at(speed),
        gust: wind(gust),
        gustTime: at(gust),
      })
    );
  } else if (speed) {
    sentences.push(
      $gettext('Wind over 7 days: mean wind up to %{speed} (%{speedTime}).', {
        speed: wind(speed),
        speedTime: at(speed),
      })
    );
  } else if (gust) {
    sentences.push(
      $gettext('Wind over 7 days: gusts up to %{gust} (%{gustTime}).', { gust: wind(gust), gustTime: at(gust) })
    );
  } else if (props.sensors.includes('wind')) {
    sentences.push($gettext('No wind measured over the last 7 days.'));
  }
  if (panels.value.length) sentences.push($gettext('Times are those of France (Europe/Paris).'));
  return sentences;
});

// --- reading a value: the sample under the pointer, or chosen with the keyboard ---

const active = ref<number | null>(null);
const announced = ref('');
const activeTime = computed(() => timestamps.value[active.value ?? 0]);
// the samples in the window
const first = computed(() => timestamps.value.findIndex((time) => time >= start.value));

const reading = computed(() => {
  const index = active.value ?? 0;
  const value = (series: Series | undefined, format: (value: number, language?: string | null) => string) => {
    const measure = series?.[index];
    return measure === null || measure === undefined ? $gettext('no value') : format(measure, language.value);
  };
  // the mean wind with the direction it comes from
  const wind = () => {
    const speed = props.windSpeed?.[index];
    if (speed === null || speed === undefined) return $gettext('no value');
    const from = windFrom(speed, props.windDirection?.[index]);
    const text = formatWindSpeed(speed, language.value);
    return from === null ? text : `${text} ${compassLabels($gettext)[from]}`;
  };
  return {
    time: formatTime(activeTime.value, language.value),
    values: configs.value.flatMap(({ name, lines }) => {
      if (name === 'snowDepth') {
        return [{ name, title: $gettext('Snow depth'), text: value(props.snowDepth, formatSnowDepth) }];
      }
      if (name === 'temperature') {
        return [{ name, title: $gettext('Temperature'), text: value(props.temperature, formatTemperature) }];
      }
      const has = (line: string) => lines.some((other) => other.name === line);
      return [
        ...(has('speed') ? [{ name: 'speed', title: $gettext('Wind'), text: wind() }] : []),
        ...(has('gust')
          ? [{ name: 'gust', title: $gettext('Gusts'), text: value(props.windGust, formatWindSpeed) }]
          : []),
      ];
    }),
  };
});

const tooltipStyle = computed(() => {
  const position = x(activeTime.value);
  // beside the crosshair, on the side that has the room
  return position > width.value / 2 ? { right: `${width.value - position + 8}px` } : { left: `${position + 8}px` };
});

function onPointer(event: PointerEvent) {
  if (!panels.value.length || first.value < 0) return;
  const left = (event.currentTarget as HTMLElement).getBoundingClientRect().left;
  const ratio = (event.clientX - left - LEFT) / (width.value - LEFT - RIGHT);
  const index = nearestIndex(timestamps.value, start.value + ratio * (end.value - start.value));
  active.value = Math.max(first.value, index);
}

// a finger lifted leaves what it read on screen, until the chart loses the focus
function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'touch') active.value = null;
}

function onKeydown(event: KeyboardEvent) {
  if (!panels.value.length || first.value < 0) return;
  const last = timestamps.value.length - 1;
  const current = active.value ?? last;
  // a day further with Page up and down
  const dayFurther = (days: number) => nearestIndex(timestamps.value, timestamps.value[current] + days * DAY);
  const target = {
    ArrowLeft: () => (active.value === null ? last : current - 1),
    ArrowRight: () => current + 1,
    PageUp: () => dayFurther(-1),
    PageDown: () => dayFurther(1),
    Home: () => first.value,
    End: () => last,
  }[event.key];
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  active.value = Math.min(last, Math.max(first.value, target()));
  announced.value = [reading.value.time, ...reading.value.values.map(({ title, text }) => `${title}: ${text}`)].join(
    ', '
  );
}

function leave() {
  active.value = null;
  announced.value = '';
}
</script>

<style scoped>
.weather-chart {
  margin: 0;
}

.weather-chart-panels {
  position: relative;
  /* a finger slides along the chart, and still scrolls the page */
  touch-action: pan-y;
}

.weather-chart-panel svg {
  display: block;
  overflow: visible;
}

.weather-chart-title {
  font-size: 0.8rem;
  font-weight: bold;
}

.grid {
  stroke: var(--app-border);
  stroke-width: 1;

  &.is-zero {
    stroke: var(--app-text-muted);
  }
}

.tick {
  fill: var(--app-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.line {
  fill: none;
  stroke: var(--series);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.area {
  fill: var(--series);
  fill-opacity: 0.14;
}

.snow {
  --series: var(--app-chart-snow);
}

/* under 0 °C: the line alone, in the colour of the text */
.cold {
  --series: var(--c2c-grey-dark);

  .area {
    display: none;
  }
}

.warm {
  --series: var(--app-chart-warm);
}

.speed {
  --series: var(--c2c-text);
}

.gust {
  --series: var(--app-chart-snow);

  .line {
    stroke-width: 1.5;
    stroke-opacity: 0.7;
  }

  &.dot {
    fill-opacity: 0.7;
  }
}

.weather-chart-key {
  margin-left: 0.5rem;
  color: var(--app-text-muted);
  font-weight: normal;

  &::before {
    display: inline-block;
    width: 0.9rem;
    margin-right: 0.25rem;
    border-top: 2px solid var(--series);
    vertical-align: middle;
    content: '';
  }

  &.gust::before {
    opacity: 0.7;
  }
}

.dot {
  fill: var(--series);
  stroke: var(--app-surface);
  stroke-width: 1;
}

.crosshair {
  stroke: var(--c2c-text);
  stroke-width: 1;
}

.weather-chart-tooltip {
  position: absolute;
  top: 0;
  z-index: 1;
  white-space: nowrap;
}

.weather-chart-tooltip-time {
  color: var(--app-text-muted);
}

.weather-chart-summary {
  margin-top: 0.25rem;
  color: var(--app-text-muted);
  font-size: 0.8rem;
}
</style>
