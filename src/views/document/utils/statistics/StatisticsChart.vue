<template>
  <div class="statistics-chart">
    <div ref="graph" class="statistics-chart-graph" />
    <!-- after a touch, a tap on the tooltip hides it (it would otherwise move the cursor to the point under it) -->
    <div
      v-if="tooltip"
      class="statistics-chart-tooltip"
      :class="{ 'is-touch': tooltip.touch }"
      :style="{ left: tooltip.left + 'px' }"
      role="status"
      @pointerdown.stop="tooltip.touch && hideCursor?.()"
    >
      <div v-for="row of tooltip.rows" :key="row.label">
        <span v-if="row.color" class="statistics-chart-swatch" :style="{ background: row.color }" />
        {{ row.label }}&nbsp;: <strong>{{ row.value }}</strong>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// The chart of the statistics page of an outing (OutingStatisticsView), drawn by d3 as the small elevation profile of
// the outing page (ElevationProfile.vue): its series, each on its own axis (the slopes of the track and of the terrain
// on the same one), the pauses as vertical lines, and a cursor that tells the map where it is (the event bus), and
// follows the pointer on the track of the map
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch, type PropType } from 'vue';

import { SERIES_COLORS, formatDuration, xValues, type SeriesKey, type XMode } from './statistics-series';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useMapTrackCursor } from '@/js/composables/map-track-cursor';
import debounce from '@/js/debounce';
import type { TrackProfile } from '@/js/geo/track-statistics';
import { formatNumber } from '@/js/length-format';
import d3 from '@/js/libs/d3';
import { emitCursorEndEvent, emitCursorMoveEvent } from '@/views/document/utils/boxes/ElevationProfile.vue';

const props = defineProps({
  profile: { type: Object as PropType<TrackProfile>, required: true },
  // the coordinates of the points of the profile, in EPSG:3857, for the map
  coords: { type: Array as PropType<number[][]>, required: true },
  terrainSlopes: { type: Array as PropType<(number | null)[] | null>, default: null },
  series: { type: Object as PropType<Record<SeriesKey, boolean>>, required: true },
  xMode: { type: String as PropType<XMode>, required: true },
  // only the longest pauses are drawn: all of them are unreadable
  maxPauses: { type: Number, default: 15 },
});

const { $gettext, $language } = useGlobalProperties();

const graph = useTemplateRef<HTMLDivElement>('graph');

type Row = { label: string; value: string; color?: string };
const tooltip = ref<{ left: number; rows: Row[]; touch: boolean } | null>(null);
// hides the cursor of the chart, its tooltip and the marker on the map; shows it on a point (set by draw)
let hideCursor: (() => void) | null = null;
let showCursor: ((index: number) => void) | null = null;

// the pointer on the track of the map, or on one of its time labels (C2cMap): the cursor on the point under it
useMapTrackCursor(
  () => props.coords,
  (index) => showCursor?.(index),
  () => hideCursor?.()
);

const format = (value: number, digits = 0) =>
  formatNumber(value, $language?.current, { maximumFractionDigits: digits, minimumFractionDigits: digits });

// the series drawn as lines, by axis: the unit of the axis, and its series
type Line = { key: SeriesKey; label: string; values: (number | null)[] };
type Axis = { unit: string; lines: Line[]; digits: number };

function axes(): Axis[] {
  const { profile, series } = props;
  const time = profile.hasTime;
  const all: Axis[] = [
    {
      unit: 'm',
      digits: 0,
      lines: series.elevation ? [{ key: 'elevation', label: $gettext('Elevation'), values: profile.elevations }] : [],
    },
    {
      unit: '°',
      digits: 0,
      lines: [
        ...(series.slope ? [{ key: 'slope' as const, label: $gettext('Track slope'), values: profile.slopes }] : []),
        ...(series.terrainSlope && props.terrainSlopes
          ? [{ key: 'terrainSlope' as const, label: $gettext('Terrain slope'), values: props.terrainSlopes }]
          : []),
      ],
    },
    {
      unit: 'km/h',
      digits: 1,
      lines: series.speed && time ? [{ key: 'speed', label: $gettext('Speed'), values: profile.speeds }] : [],
    },
    {
      unit: 'm/h',
      digits: 0,
      lines:
        series.verticalSpeed && time
          ? [{ key: 'verticalSpeed', label: $gettext('Vertical speed'), values: profile.verticalSpeeds }]
          : [],
    },
  ];
  return all.filter((axis) => axis.lines.length);
}

const AXIS_WIDTH = 48;
// the chart is never higher than this times its width (a phone held upright would stretch it)
const MAX_ASPECT_RATIO = 1.2;

// d3 selections and scales (d3 is untyped)

let svg: any = null;
let xs: number[] = [];
let resizeObserver: ResizeObserver | undefined;

function xLabel(mode: XMode) {
  return mode === 'distance'
    ? $gettext('Distance') + ' (km)'
    : mode === 'time'
      ? $gettext('Duration')
      : $gettext('Moving time');
}

function draw() {
  const element = graph.value;
  if (!element) return;
  // the cursor of the previous chart, and its marker on the map, go with it
  hideCursor?.();
  hideCursor = null;
  showCursor = null;
  d3.select(element).selectAll('*').remove();
  tooltip.value = null;

  const { profile } = props;
  const mode: XMode = profile.hasTime ? props.xMode : 'distance';
  xs = xValues(profile, mode);
  const shown = axes();
  const width = element.clientWidth;
  const height = Math.min(element.clientHeight, width * MAX_ASPECT_RATIO);
  const margin = { top: 18, right: 12 + AXIS_WIDTH * Math.max(0, shown.length - 1), bottom: 34, left: AXIS_WIDTH + 4 };
  const innerWidth = Math.max(10, width - margin.left - margin.right);
  const innerHeight = Math.max(10, height - margin.top - margin.bottom);

  svg = d3.select(element).append('svg').attr('width', width).attr('height', height);
  const container = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  const x = d3
    .scaleLinear()
    .domain([xs[0], xs[xs.length - 1]])
    .range([0, innerWidth]);
  const xAxis = d3
    .axisBottom(x)
    .ticks(Math.max(2, Math.round(innerWidth / 80)))
    .tickFormat((t: number) => (mode === 'distance' ? format(t, t % 1 ? 1 : 0) : formatDuration(t)));
  container.append('g').attr('class', 'axis').attr('transform', `translate(0,${innerHeight})`).call(xAxis);
  container
    .append('text')
    .attr('class', 'legend')
    .attr('x', innerWidth)
    .attr('y', innerHeight + 30)
    .style('text-anchor', 'end')
    .text(xLabel(mode));

  // the pauses: a vertical line where each one starts, with its duration
  if (props.series.pauses && profile.hasTime) {
    // the labels of pauses close to each other one under the other
    let [labelX, labelY] = [-Infinity, 10];
    const longest = [...profile.pauses].sort((a, b) => b.duration - a.duration).slice(0, props.maxPauses);
    for (const pause of longest.sort((a, b) => a.start - b.start)) {
      const px = x(xs[pause.start]);
      labelY = px - labelX < 32 ? labelY + 12 : 10;
      labelX = px;
      container
        .append('line')
        .attr('class', 'pause')
        .attr('x1', px)
        .attr('x2', px)
        .attr('y1', 0)
        .attr('y2', innerHeight)
        .style('stroke', SERIES_COLORS.pauses);
      container
        .append('text')
        .attr('class', 'pause-label')
        .attr('x', px + 3)
        .attr('y', labelY)
        .style('fill', SERIES_COLORS.pauses)
        .text(formatDuration(pause.duration));
    }
  }

  // each axis and its lines: the first one on the left, the others on the right
  const scales: { line: Line; y: any; axis: Axis }[] = [];
  shown.forEach((axis, i) => {
    const values = axis.lines.flatMap((line) => line.values).filter((v): v is number => v !== null);
    const [min, max] = d3.extent(values) as [number, number];
    const y = d3
      .scaleLinear()
      .domain(min === undefined ? [0, 1] : min === max ? [min - 1, max + 1] : [min, max])
      .range([innerHeight, 0])
      .nice();
    const color = SERIES_COLORS[axis.lines[0].key];
    const left = i === 0;
    const offset = left ? 0 : innerWidth + AXIS_WIDTH * (i - 1);
    const generator = left ? d3.axisLeft(y) : d3.axisRight(y);
    const group = container
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${offset},0)`)
      .call(generator.ticks(Math.max(2, Math.round(innerHeight / 40))).tickFormat((t: number) => format(t)))
      .style('color', color);
    group
      .append('text')
      .attr('class', 'legend')
      .attr('x', left ? -6 : 6)
      .attr('y', -6)
      .style('text-anchor', left ? 'end' : 'start')
      .style('fill', color)
      .text(axis.unit);

    for (const line of axis.lines) {
      const path = d3
        .line()
        .defined((i: number) => line.values[i] !== null)
        .x((i: number) => x(xs[i]))
        .y((i: number) => y(line.values[i]));
      container
        .append('path')
        .datum(xs.map((_, index) => index))
        .attr('class', 'series')
        .attr('d', path)
        .style('stroke', SERIES_COLORS[line.key])
        .style('stroke-width', line.key === 'elevation' ? 2.5 : 1.5);
      scales.push({ line, y, axis });
    }
  });

  // the cursor
  const cursor = container
    .append('line')
    .attr('class', 'cursor')
    .attr('y1', 0)
    .attr('y2', innerHeight)
    .style('display', 'none');
  const dots = scales.map(({ line }) =>
    container
      .append('circle')
      .attr('r', 4)
      .attr('class', 'dot')
      .style('stroke', SERIES_COLORS[line.key])
      .style('display', 'none')
  );

  const bisect = d3.bisector((v: number) => v).left;

  function show(index: number, touch: boolean) {
    const cx = x(xs[index]);
    cursor.attr('x1', cx).attr('x2', cx).style('display', null);
    scales.forEach(({ line, y }, k) => {
      const value = line.values[index];
      dots[k].style('display', value === null ? 'none' : null);
      if (value !== null) dots[k].attr('cx', cx).attr('cy', y(value));
    });

    const rows: Row[] = [
      { label: $gettext('Distance'), value: `${format(profile.distances[index], 2)} km` },
      ...(profile.hasTime
        ? [
            { label: $gettext('Duration'), value: formatDuration(profile.cumulativeTime[index]) },
            { label: $gettext('Moving time'), value: formatDuration(profile.cumulativeMovingTime[index]) },
          ]
        : []),
      ...scales
        .filter(({ line }) => line.values[index] !== null)
        .map(({ line, axis }) => ({
          label: line.label,
          value: `${format(line.values[index]!, axis.digits)} ${axis.unit}`,
          color: SERIES_COLORS[line.key],
        })),
    ];
    // the tooltip on the side of the cursor with the most room
    const left = margin.left + cx;
    tooltip.value = { left: left > width / 2 ? left - 190 : left + 12, rows, touch };

    emitCursorMoveEvent(props.coords[index]);
  }

  function hide() {
    cursor.style('display', 'none');
    dots.forEach((dot) => dot.style('display', 'none'));
    tooltip.value = null;
    emitCursorEndEvent();
  }
  hideCursor = hide;
  showCursor = (index: number) => show(index, false);

  function onPointer(event: PointerEvent) {
    const [px] = d3.pointer(event, container.node());
    const value = x.invert(px);
    let index = Math.min(xs.length - 1, Math.max(0, bisect(xs, value)));
    if (index > 0 && value - xs[index - 1] < xs[index] - value) index--;
    show(index, event.pointerType !== 'mouse');
  }

  container
    .append('rect')
    .attr('class', 'overlay')
    .attr('width', innerWidth)
    .attr('height', innerHeight)
    .on('pointermove', onPointer, { passive: true })
    .on('pointerdown', onPointer, { passive: true })
    .on('pointerleave', (event: PointerEvent) => {
      // a finger lifted leaves the cursor where it was, as a mark on the map
      if (event.pointerType === 'mouse') hide();
    });
}

const redraw = () => d3.then(draw);

watch(() => [props.profile, props.terrainSlopes, props.xMode, props.series, props.maxPauses], redraw, { deep: true });

onMounted(() => {
  redraw();
  const debounced = debounce(redraw, 100);
  resizeObserver = new ResizeObserver(() => debounced());
  resizeObserver.observe(graph.value!);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  emitCursorEndEvent();
});
</script>

<style scoped>
.statistics-chart {
  position: relative;
}

.statistics-chart-graph {
  /* the page sets it on a phone: the graph fills the screen under the map */
  height: var(--statistics-chart-height, 280px);
  /* a finger dragged across the chart moves its cursor, up or down it scrolls the page (on the element of the page:
     the browsers do not apply it to the elements of the SVG, the overlay) */
  touch-action: pan-y;
  color: var(--c2c-grey-darker);

  :deep(.axis) {
    font-size: 11px;
  }

  :deep(.legend) {
    fill: currentColor;
    font-size: 12px;
  }

  :deep(.series) {
    fill: none;
  }

  :deep(.pause) {
    stroke-width: 1px;
    stroke-dasharray: 4 3;
  }

  :deep(.pause-label) {
    font-size: 10px;
  }

  :deep(.cursor) {
    stroke: currentColor;
    stroke-width: 1px;
    opacity: 0.5;
  }

  :deep(.dot) {
    fill: var(--app-surface, white);
    stroke-width: 2px;
  }

  :deep(.overlay) {
    fill: none;
    pointer-events: all;
  }
}

.statistics-chart-tooltip {
  position: absolute;
  top: 0;
  width: 180px;
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  pointer-events: none;
  background: var(--app-surface, white);

  &.is-touch {
    pointer-events: auto;
  }
  border: 1px solid var(--c2c-grey-lighter, #ddd);
  border-radius: 4px;
  box-shadow: 0 1px 4px rgb(0 0 0 / 20%);
}

.statistics-chart-swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 2px;
}
</style>
