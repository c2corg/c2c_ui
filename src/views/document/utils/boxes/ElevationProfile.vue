<template>
  <div v-if="hasData" class="elevation-profile-container" :class="{ hidden: fullScreenHidden }">
    <!-- only a track with times has two ways to read it: a gear in the corner, and its small menu -->
    <div v-if="timeAvailable" ref="settings" class="elevation-profile-settings">
      <button
        ref="gear"
        type="button"
        class="elevation-profile-gear"
        :title="$gettext('See profile based on:')"
        :aria-label="$gettext('See profile based on:')"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        @click="menuOpen = !menuOpen"
      >
        <fa-icon icon="gear" />
      </button>
      <div v-if="menuOpen" class="elevation-profile-menu" role="menu">
        <button
          v-for="choice of modes"
          :key="choice.value"
          type="button"
          role="menuitemradio"
          :aria-checked="mode === choice.value"
          :class="{ 'is-active': mode === choice.value }"
          @click="chooseMode(choice.value)"
        >
          <fa-icon icon="check" class="elevation-profile-menu-check" />
          {{ choice.label }}
        </button>
      </div>
    </div>

    <div ref="graph" class="elevation-profile-chart" />

    <button
      :title="$gettext('Toggle elevation profile')"
      class="elevation-profile-fullscreen-toggle"
      @click="toggleFullScreenProfile"
    >
      <fa-icon :icon="fullScreenHidden ? 'chevron-up' : 'chevron-down'" />
    </button>
  </div>
</template>

<script lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';

import { useEscapeLayer } from '@/js/composables/escape-layer';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useMapTrackCursor } from '@/js/composables/map-track-cursor';
import debounce from '@/js/debounce';
import bus from '@/js/event-bus';
import { fullscreenElement } from '@/js/fullscreen';
import { lineCoordinates } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';
import { linesWithSeconds } from '@/js/geo/track-time';
import { formatNumber } from '@/js/length-format';
import d3 from '@/js/libs/d3';
import { documentProperty } from '@/js/properties';
import { formatTimeOfDay, timeZoneOf } from '@/js/time-zone';

// what the elevation profile tells the map (C2cMap) and the map box (MapBox), through the event bus; the map tells it
// where the pointer is on the track (map-track-cursor.ts)
export function emitCursorEndEvent() {
  bus.emit('elevation_profile', { action: 'cursor_end' });
}

export function emitCursorMoveEvent(coord: number[]) {
  bus.emit('elevation_profile', { action: 'cursor_move', coord });
}

export function emitToggleFullScreenEvent(hide = true) {
  bus.emit('elevation_profile', { action: 'toggle_fullscreen', hide });
}

// a point of the profile, in the part (track or segment) of the geometry it belongs to
export type ProfilePoint = { date: Date | null; ele: number; d: number; elapsed: number | undefined; part: number };

/**
 * The points of the profile of the lines of a track (one for a LineString, several for a MultiLineString). The distance
 * runs on along the lines, but the gap between two lines is not counted: it was not recorded.
 */
export function profilePoints(lines: number[][][], withTime: boolean): ProfilePoint[] {
  const startTime = withTime ? lines.find((line) => line.length)?.[0][3] : undefined;
  let totalDist = 0;
  return lines.flatMap((line, part) =>
    line.map((coord, i) => {
      if (i > 0) {
        // convert from web mercator to lng/lat, then arc distance x earth radius
        const deg1 = toLonLat([coord[0], coord[1]]);
        const deg2 = toLonLat([line[i - 1][0], line[i - 1][1]]);
        totalDist += d3.geoDistance(deg1, deg2) * 6371;
      }
      return {
        date: withTime ? new Date(coord[3] * 1000) : null,
        ele: coord[2] ?? 0,
        d: totalDist,
        elapsed: withTime ? (coord[3] - startTime!) * 1000 : undefined,
        part,
      };
    })
  );
}

/** Splits the points by part: a line is drawn for each, never across the gap between two parts */
export function pointsByPart(points: ProfilePoint[]): ProfilePoint[][] {
  const parts: ProfilePoint[][] = [];
  for (const point of points) {
    if (!parts.length || parts[parts.length - 1][0].part !== point.part) {
      parts.push([]);
    }
    parts[parts.length - 1].push(point);
  }
  return parts;
}
</script>

<script setup lang="ts">
type Point = ProfilePoint;

const props = defineProps({ ...documentProperty });

const emit = defineEmits(['has-data']);

const { $gettext, $language } = useGlobalProperties();

const graph = useTemplateRef<HTMLDivElement>('graph');
const settings = useTemplateRef<HTMLDivElement>('settings');
const gear = useTemplateRef<HTMLButtonElement>('gear');

/** The menu of the gear is open */
const menuOpen = ref(false);
const modes = [
  { value: 'distance', label: $gettext('Distance') },
  { value: 'time', label: $gettext('Time') },
];
function chooseMode(value: string) {
  mode.value = value;
  menuOpen.value = false;
  // the item chosen goes with the menu: the focus back on the gear, as after Escape
  gear.value?.focus({ preventScroll: true });
}
// Escape closes the menu alone (not the sheet or the full window map it is in), the focus back on the gear
useEscapeLayer(menuOpen, () => {
  menuOpen.value = false;
  gear.value?.focus({ preventScroll: true });
});
// a press elsewhere closes the menu; in the capture phase: a sheet stops the pointerdowns that start in it
// (DocumentSheet.vue), which would never reach the document
function closeMenuOutside(event: Event) {
  if (menuOpen.value && !settings.value?.contains(event.target as Node)) menuOpen.value = false;
}

/** Indicates whether there is any elevation data to display */
const hasData = ref(false);
/** Indicates whether time information is available */
const timeAvailable = ref(false);
/** X axis is either distance or time */
const mode = ref('distance');
/** The elevation profile can be toggled in full screen mode */
const fullScreenHidden = ref(false);

// the chart, drawn by d3: kept out of reactive state
/** Lines of the geometry (several for a MultiLineString) */
let lines: number[][][] = [];
/** Geometry coordinates, all the lines one after the other */
let coords: number[][] = [];
/** Graph data */
let data: Point[] = [];
/** The time zone of the place of the document, for the times of day: local time while unknown */
let timeZone: string | null = null;
let margin = { top: 0, right: 0, bottom: 0, left: 0 };
// d3 selections, scales, axes and line generators (d3 is untyped)
let svg: any = null;
let container: any = null;
/** Horizontal scale (distance) */
let x1: any = null;
/** Horizontal axis (distance) */
let x1Axis: any = null;
/** Horizontal scale (time) */
let x2: any = null;
/** Horizontal axis (time) */
let x2Axis: any = null;
/** Vertical scale (elevation) */
let y: any = null;
/** Vertical axis (elevation) */
let yAxis: any = null;
/** Time line generator */
let tLine: any = null;
/** Distance line generator */
let dLine: any = null;
/** Svg path element representing the distance or time line */
let line: any = null;
/** Vertical line for focusing a specific point */
let focusv: any = null;
/** Horizontal line for focusing a specific point */
let focush: any = null;
/** Marker for focusing a specific point */
let focus: any = null;
/** Focused point info (distance) */
let bubble1: any = null;
/** Focused point info (time) */
let bubble2: any = null;
let resizeObserver: ResizeObserver | undefined;
let debouncedOnResize: (width: number, height: number) => void;

const i18n_ = {
  elevation: $gettext('Elevation'),
  distance: $gettext('Distance'),
  time: $gettext('Time'),
  duration: $gettext('Duration'),
};

function computeCoords() {
  const geom_detail = JSON.parse(props.document.geometry!.geom_detail!);
  // the single line of a LineString, or the lines of a MultiLineString (or equivalent splitted data), without the
  // empty ones (an empty GPX segment)
  lines = lineCoordinates(geom_detail).filter((line) => line.length);
  coords = lines.flat();

  // is there any elevation data?
  if (!coords.some((coord) => coord.length > 2 && coord[2] !== 0)) {
    return;
  }

  // the times in seconds (some tracks have milliseconds, some points 0)
  const timed = linesWithSeconds(lines);
  timeAvailable.value = !!timed;
  if (timed) {
    lines = timed;
    coords = lines.flat();
    void timeZoneOf(props.document.geometry!.geom).then((zone) => (timeZone = zone));
  }
  hasData.value = true;
  emit('has-data');
}

function createChart() {
  // queued until d3 is loaded: the chart may be gone by then (a parent that remounts it)
  const wrapper = graph.value;
  if (!wrapper) return;
  data = profilePoints(lines, timeAvailable.value);

  // create chart

  const size = {
    width: wrapper.offsetWidth,
    height: wrapper.offsetHeight,
  };

  // the room of the figures that follow the cursor (two lines with times), of the last label with its unit and of
  // the labels of the elevations
  margin = {
    top: timeAvailable.value ? 40 : 26,
    right: 20,
    bottom: 22,
    left: 48,
  };

  const width = size.width - margin.left - margin.right;
  const height = size.height - margin.top - margin.bottom;

  // Add an SVG element with the desired dimensions and margin
  svg = d3.select(wrapper).append('svg').attr('width', size.width).attr('height', size.height);
  container = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

  // Scales and axes
  y = d3.scaleLinear().range([height, 0]);
  yAxis = d3.axisLeft().scale(y).tickSize(6).tickSizeOuter(0);
  // the last label tells the unit, where a legend would be over the line
  yAxis.tickFormat(withUnit(yAxis, (t: number) => formatNumber(t, $language?.current), 'm'));
  y.domain(d3.extent(data, (d: Point) => d.ele)).nice();

  x1 = d3.scaleLinear().range([0, width]);
  x1Axis = d3.axisBottom().scale(x1).tickSize(6).tickSizeOuter(0);
  x1Axis.tickFormat(
    withUnit(x1Axis, (t: number) => formatNumber(t, $language?.current, { maximumFractionDigits: 2 }), 'km')
  );
  x1.domain(d3.extent(data, (d: Point) => d.d)).nice();

  if (timeAvailable.value) {
    x2 = d3.scaleTime().range([0, width]);
    x2Axis = d3.axisBottom().scale(x2).tickSize(6).tickSizeOuter(0);
    // force display of elapsed time as hrs:mins. It is not datetime!
    x2Axis.tickFormat(
      withUnit(x2Axis, (t: number) => ~~(t / 3600000) + ':' + d3.format('02d')(~~((t % 3600000) / 60000)), 'h')
    );

    x2.domain(d3.extent(data, (d: Point) => d.elapsed)).nice(d3.timeHour);
  }

  updateAxisTicks(width, height);

  container.append('g').attr('class', 'y axis').call(yAxis);
  // the mode may have been chosen while d3 was loading
  container
    .append('g')
    .attr('class', 'x axis')
    .attr('transform', 'translate(0,' + height + ')')
    .call(mode.value === 'distance' ? x1Axis : x2Axis);
  drawMinorTicks();

  // data lines: a line for each part of the track, in one path
  const byPart = (partLine: (points: Point[]) => string) => (points: Point[]) =>
    pointsByPart(points).map(partLine).join('');
  dLine = byPart(
    d3
      .line()
      .x((d: Point) => x1(d.d))
      .y((d: Point) => y(d.ele))
  );

  if (timeAvailable.value) {
    tLine = byPart(
      d3
        .line()
        .x((d: Point) => x2(d.elapsed))
        .y((d: Point) => y(d.ele))
    );
  }

  // display line path
  line = container
    .append('path')
    .datum(data)
    .attr('class', 'line')
    .attr('d', mode.value === 'distance' ? dLine : tLine);

  // Display point information on hover
  focusv = container
    .append('line')
    .attr('class', 'target')
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', 0)
    .attr('y2', height)
    .style('display', 'none');

  focush = container
    .append('line')
    .attr('class', 'target')
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', size.width - margin.right - margin.left)
    .attr('y2', 0)
    .style('display', 'none');

  focus = container.append('circle').attr('class', 'circle').attr('r', 4.5).style('display', 'none');

  bubble1 = container
    .append('text')
    .attr('x', (size.width - margin.left - margin.right) / 2)
    .attr('dy', '-.71em')
    .attr('class', 'bubble')
    .style('text-anchor', 'middle')
    .style('display', 'none')
    .text('');

  bubble2 = container
    .append('text')
    .attr('x', (size.width - margin.left - margin.right) / 2)
    .attr('dy', '-1.71em')
    .attr('class', 'bubble')
    .style('text-anchor', 'middle')
    .style('display', 'none')
    .text('');

  container
    .append('rect')
    .attr('class', 'overlay')
    .attr('width', width)
    .attr('height', height)
    // pointer events, not mouse ones: a finger dragged on the profile moves the cursor (and the point on the map), where
    // mouse events only come from a tap; `touch-action: pan-y` (below) leaves the vertical drags to the page
    .on('pointerover', () => showFocus(true), { passive: true })
    .on(
      'pointerout',
      (event: PointerEvent) => {
        // a finger lifted leaves the cursor where it was, as a tap does: the next tap elsewhere moves it
        if (event.pointerType === 'touch') return;
        showFocus(false);
        emitCursorEndEvent();
      },
      { passive: true }
    )
    // a tap sends no move: the cursor goes where it lands
    .on('pointerdown', setCursor, { passive: true })
    .on('pointermove', setCursor, { passive: true });

  // update the graph when it is resized
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry.contentBoxSize) {
      // Firefox implements `contentBoxSize` as a single content rect, rather than an array
      const contentBoxSize = Array.isArray(entry.contentBoxSize) ? entry.contentBoxSize[0] : entry.contentBoxSize;
      debouncedOnResize(contentBoxSize.inlineSize, contentBoxSize.blockSize);
    } else {
      debouncedOnResize(entry.contentRect.width, entry.contentRect.height);
    }
  });
  resizeObserver.observe(wrapper);
}

function onResize(graphWidth: number, graphHeight: number) {
  const width = graphWidth - margin.left - margin.right;
  const height = graphHeight - margin.top - margin.bottom;

  // recompute axes, lines and resize elements
  x1.range([0, width]);
  if (timeAvailable.value) {
    x2.range([0, width]);
  }
  y.range([height, 0]);
  updateAxisTicks(width, height);
  const axis = mode.value === 'distance' ? x1Axis : x2Axis;
  container
    .select('.x.axis')
    .call(axis)
    .attr('transform', 'translate(0,' + height + ')');
  container.select('.y.axis').call(yAxis);
  drawMinorTicks();

  line.attr('d', mode.value === 'distance' ? dLine : tLine);
  focush.attr('x2', width);
  focusv.attr('y2', height);
  bubble1.attr('x', (width - margin.left - margin.right) / 2);
  bubble2.attr('x', (width - margin.left - margin.right) / 2);
  container.select('rect.overlay').attr('width', width).attr('height', height);
  svg
    .attr('width', graphWidth)
    // while on fullscreen, the x axis switch is displayed in top right corner
    .attr('height', !isFullView() ? graphHeight : graphHeight + margin.top);

  showFocus(false);
}

/** Shows or hides the cursor of the profile: its point, its lines and what it tells */
function showFocus(visible: boolean) {
  for (const element of [focus, focush, focusv, bubble1, bubble2]) {
    element.style('display', visible ? null : 'none');
  }
}

// in the OS full screen, or in the map box pinned to the whole window (MapBox.vue)
function isFullView() {
  return !!fullscreenElement() || !!graph.value?.closest('.full-window');
}

/** A tick label, the last one with the unit of the axis (the axis has no legend to cross the line) */
function withUnit(axis: any, format: (t: number) => string, unit: string) {
  return (t: number, i: number) => {
    const count = axis.scale().ticks(...axis.tickArguments()).length;
    return i === count - 1 ? `${format(t)}\u00a0${unit}` : format(t);
  };
}

/** The room of the chart sets the number of labels, not a fixed one: a label every ~60 px on a row, ~30 px on a column */
function updateAxisTicks(width: number, height: number) {
  const xCount = Math.max(2, Math.round(width / 60));
  x1Axis?.ticks(xCount);
  x2Axis?.ticks(xCount);
  yAxis?.ticks(Math.max(2, Math.round(height / 30)));
}

/** The small ticks between the labelled ones, of the axes as they are now: 4 or 5 per step, half the size */
function drawMinorTicks() {
  const draw = (selector: string, axis: any, horizontal: boolean) => {
    const group = container.select(selector);
    group.select('g.minor').remove();
    const scale = axis.scale();
    const [first, second] = scale.ticks(...axis.tickArguments()).map(Number);
    if (second === undefined) return;
    const step = second - first;
    // 1, 2 and 5 times a power of ten (distances, elevations): 5, 4 and 5 parts; the hours of a duration: 2 parts
    const mantissa = Math.round(step / 10 ** Math.floor(Math.log10(step)));
    const parts = scale.invert && scale.domain()[0] instanceof Date ? 2 : mantissa === 2 ? 4 : 5;
    const [low, high] = scale
      .domain()
      .map(Number)
      .sort((a: number, b: number) => a - b);
    const minor = group.append('g').attr('class', 'minor');
    const from = Math.ceil((low - first) / (step / parts));
    for (let k = from; first + (k * step) / parts <= high; k++) {
      if (k % parts === 0) continue;
      const position = scale(first + (k * step) / parts);
      minor
        .append('line')
        .attr(horizontal ? 'y1' : 'x1', position)
        .attr(horizontal ? 'y2' : 'x2', position)
        .attr(horizontal ? 'x1' : 'y1', 0)
        .attr(horizontal ? 'x2' : 'y2', horizontal ? -3 : 3);
    }
  };
  draw('.y.axis', yAxis, true);
  draw('.x.axis', mode.value === 'distance' ? x1Axis : x2Axis, false);
}

function toggleFullScreenProfile() {
  if (!isFullView()) {
    return;
  }

  fullScreenHidden.value = !fullScreenHidden.value;
  emitToggleFullScreenEvent(fullScreenHidden.value);
}

function setCursor(mouseMoveEvent: PointerEvent) {
  const bisectDistance = d3.bisector((d: Point) => d.d).left;
  const bisectDate = d3.bisector((d: Point) => d.elapsed).left;

  const bisect = mode.value === 'distance' ? bisectDistance : bisectDate;
  const x0 =
    mode.value === 'distance'
      ? x1.invert(d3.pointer(mouseMoveEvent, container.node())[0])
      : x2.invert(d3.pointer(mouseMoveEvent, container.node())[0]);

  const i = bisect(data, x0, 1, data.length - 1);
  const d0 = data[i - 1];
  const d1 = data[i];

  const d =
    mode.value === 'distance' ? (x0 - d0.d > d1.d - x0 ? d1 : d0) : x0 - d0.elapsed! > d1.elapsed! - x0 ? d1 : d0;

  showPoint(d === d0 ? i - 1 : i);
}

/** The cursor on a point of the profile (its index), with its figures; the map shows it too */
function showPoint(index: number) {
  const formatDistance = (km: number) =>
    formatNumber(km, $language?.current, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatMinutes = d3.format('02d');
  const formatElevation = (m: number) => formatNumber(m, $language?.current);
  const d = data[index];

  const dy = y(d.ele);
  const dx = mode.value === 'distance' ? x1(d.d) : x2(d.elapsed);

  focus.attr('transform', 'translate(' + dx + ',' + dy + ')');
  focush.attr('transform', 'translate(0,' + dy + ')');
  focusv.attr('transform', 'translate(' + dx + ',0)');

  bubble1.text(
    i18n_.elevation +
      ' ' +
      formatElevation(d.ele) +
      '\u00a0m' +
      ' / ' +
      i18n_.distance +
      ' ' +
      formatDistance(d.d) +
      '\u00a0km'
  );

  if (timeAvailable.value) {
    const elapsed = d.elapsed! / 1000;
    bubble2.text(
      i18n_.time +
        ' ' +
        formatTimeOfDay(d.date!, $language?.current ?? 'en', timeZone) +
        ' / ' +
        i18n_.duration +
        ' ' +
        ~~(elapsed / 3600) +
        ':' +
        formatMinutes(~~((elapsed % 3600) / 60))
    );
  }

  emitCursorMoveEvent(coords[index]);
}

// the pointer on the track of the map, or on one of its time labels (C2cMap): the cursor on the point under it
useMapTrackCursor(
  () => coords,
  (index) => {
    // not drawn yet
    if (!focus) return;
    showFocus(true);
    showPoint(index);
  },
  () => {
    if (!focus) return;
    showFocus(false);
    emitCursorEndEvent();
  }
);

function updateChartXAxis() {
  // not drawn yet: createChart reads the mode
  if (!line) return;
  const nLine = mode.value === 'distance' ? dLine : tLine;
  const axis = mode.value === 'distance' ? x1Axis : x2Axis;

  line.transition().duration(1000).attr('d', nLine);

  // this chart's axis: several profiles can be on the page (the panel of /map and the sheet)
  container.select('.x.axis').call(axis);
  drawMinorTicks();
}

watch(mode, updateChartXAxis);

if (props.document.geometry && props.document.geometry.geom_detail) {
  computeCoords();
}

onMounted(() => {
  window.document.addEventListener('pointerdown', closeMenuOutside, { passive: true, capture: true });
  if (hasData.value) {
    d3.then(createChart);
  }

  debouncedOnResize = debounce(onResize, 100);
});

onBeforeUnmount(() => {
  window.document.removeEventListener('pointerdown', closeMenuOutside, { capture: true });
  // a cursor kept on the map after a finger was lifted goes with its profile
  emitCursorEndEvent();
  resizeObserver?.unobserve(graph.value!);
});
</script>

<style scoped>
:deep(.elevation-profile-chart) {
  height: 150px; /* on the page, under the map (#5450) */

  /* a horizontal drag moves the cursor, a vertical one scrolls the page, the panel or the sheet. On the container: the
     browsers do not read it on the shapes of an SVG, and a drag then scrolls (and cancels the pointer) */
  touch-action: pan-y;

  /* the axes, their ticks (currentColor in d3) and the texts follow the theme: dark text, light on the dark theme */
  .axis {
    color: var(--c2c-grey-darker);
  }

  .axis path,
  .axis line {
    fill: none;
    stroke: currentColor;
    shape-rendering: crispEdges;
  }

  /* the domain line is a hairline, the labelled ticks (6 px) a bit darker than the small ones (3 px) */
  .axis path {
    stroke-opacity: 0.6;
  }

  .axis .tick text {
    font-size: 11px;
  }

  .axis .minor line {
    stroke-opacity: 0.45;
  }

  .line {
    fill: none;
    stroke: red;
    stroke-width: 2.5px;
    stroke-linejoin: round;
  }

  .circle {
    fill: white;
    stroke: red;
    stroke-width: 2px;
  }

  line.target {
    stroke: lightgray;
    stroke-width: 1px;
  }

  .bubble {
    font-size: 12px;
    fill: var(--c2c-grey-darker);
  }

  .overlay {
    fill: none;
    pointer-events: all;
  }
}

:deep(.elevation-profile-fullscreen-toggle) {
  display: none;
}

.elevation-profile-container {
  position: relative;
}

/* a gear in the top right corner of the chart, and its menu under it */
.elevation-profile-settings {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 2;
}

.elevation-profile-gear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--c2c-grey);
  font-size: 0.9rem;
  cursor: pointer;

  &:hover,
  &[aria-expanded='true'] {
    background: var(--c2c-white-ter);
    color: var(--c2c-grey-darker);
  }
}

.elevation-profile-menu {
  position: absolute;
  top: 100%;
  right: 0;
  display: flex;
  flex-direction: column;
  min-width: 7rem;
  padding: 0.25rem;
  border-radius: var(--c2c-floating-radius);
  background: var(--app-surface, white);
  box-shadow: var(--c2c-floating-shadow);

  button {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.6rem;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--c2c-text);
    font-size: 0.85rem;
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--c2c-white-ter);
    }

    &.is-active {
      font-weight: 700;
    }
  }

  /* the tick of the way chosen: its room stays, for the labels to line up */
  .elevation-profile-menu-check {
    width: 0.8rem;
    visibility: hidden;
    color: var(--c2c-primary-text);
  }

  .is-active .elevation-profile-menu-check {
    visibility: visible;
  }
}

:is([data-fullscreen], .full-window) .elevation-profile-container {
  position: absolute;
  bottom: 0;
  height: 30%;
  max-height: 350px;
  min-height: 200px;
  width: 100%;
  background-color: var(--app-surface, white);
  box-shadow: 1px -4px 5px rgb(0 0 0 / 20%);

  &.hidden {
    height: 0;
    min-height: 0;
  }

  > .elevation-profile-fullscreen-toggle {
    display: inline-block;
    position: absolute;
    width: 48px;
    height: 23px;
    top: -23px;
    left: 0;
    right: 0;
    margin: 0 auto;
    text-align: center;
    background-color: var(--app-surface, white);
    cursor: pointer;
    border-radius: 8px 8px 0 0;
    border: 0;
    padding: 0;
    box-shadow: 1px -4px 5px rgb(0 0 0 / 20%);
  }

  .elevation-profile-chart {
    height: 100%;

    :deep(svg) {
      position: absolute;
    }
  }
}
</style>
