<template>
  <div class="map-panorama" :class="{ 'map-panorama--wide': wide }" @click.stop @wheel.stop.prevent="onWheel">
    <canvas
      ref="canvasElement"
      class="map-panorama-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @dblclick="onDoubleClick"
    />

    <!-- in the middle: nothing to see meanwhile -->
    <p v-if="loading" class="map-panorama-status map-panorama-status--centred">
      <fa-icon icon="circle-notch" spin size="2x" />
      <span>{{ $gettext('Computing the panorama') }}</span>
    </p>
    <p v-else-if="failed" class="map-panorama-status map-panorama-status--centred">
      {{ $gettext('The panorama could not be computed') }}
    </p>
    <p v-else-if="namesFailed" class="map-panorama-status">
      {{ $gettext('The names of the summits could not be loaded') }}
    </p>

    <!-- wide screen of a computer: where the panorama is seen from, and what is in view, in a corner; a click or a drag of the point
         there moves it -->
    <template v-if="wide">
      <div v-if="miniMapShown" class="map-panorama-mini-map" @pointerdown.stop @wheel.stop @dblclick.stop>
        <panorama-mini-map
          :lon="point[0]"
          :lat="point[1]"
          :layer="layer"
          :azimuth="viewState.azimuth"
          :field="viewState.field"
          @move="moveTo"
        />
      </div>
      <div
        class="ol-control map-panorama-mini-map-toggle"
        :class="{ 'map-panorama-mini-map-toggle--open': miniMapShown }"
        :title="miniMapShown ? $gettext('Hide the map') : $gettext('Show the map')"
      >
        <button
          type="button"
          :aria-label="miniMapShown ? $gettext('Hide the map') : $gettext('Show the map')"
          :aria-pressed="miniMapShown"
          @click="miniMapShown = !miniMapShown"
        >
          <fa-icon :icon="miniMapShown ? 'chevron-down' : 'map'" />
        </button>
      </div>
    </template>

    <!-- narrow screen, phone or tablet: the point is moved on a map of the whole screen, under a cross -->
    <div v-else class="ol-control map-panorama-move" :title="$gettext('Move the point')">
      <button type="button" :aria-label="$gettext('Move the point')" @click="openPicker">
        <fa-icon icon="location-crosshairs" />
      </button>
    </div>
    <!-- a phone: the names over its camera, seen from its position -->
    <div v-if="cameraPossible" class="ol-control map-panorama-camera" :title="$gettext('Names over the camera')">
      <button type="button" :aria-label="$gettext('Names over the camera')" @click="openCamera">
        <fa-icon icon="camera" />
      </button>
    </div>
    <panorama-camera
      v-if="cameraOpen"
      :panorama="panorama"
      :seen="seen"
      :loading="loading || locating"
      :error="cameraError"
      @close="closeCamera"
      @open="openPeak"
    />
    <div v-if="picking" class="map-panorama-picker" @pointerdown.stop @wheel.stop @dblclick.stop>
      <panorama-mini-map
        ref="pickerMap"
        picker
        :lon="point[0]"
        :lat="point[1]"
        :layer="layer"
        :azimuth="viewState.azimuth"
        :field="viewState.field"
      />
      <p v-if="positionFailed" class="map-panorama-picker-hint map-panorama-picker-hint--error">{{ positionFailed }}</p>
      <p v-else class="map-panorama-picker-hint">{{ $gettext('Move the map to put the point under the cross') }}</p>
      <!-- as the buttons of the site: Cancel plain, the two ways to choose the point in the colour of the site; in a
           row, in a column on a phone held upright, the point under the cross on top -->
      <div class="buttons map-panorama-picker-buttons">
        <button type="button" class="button" @click="closePicker">{{ $gettext('Cancel') }}</button>
        <!-- a phone is often where the user stands: seen from the position of the device -->
        <button v-if="touch" type="button" class="button is-primary" @click="seeFromPosition">
          <fa-icon icon="bullseye" :spin="locating" />
          <span class="ml-1">{{ $gettext('See from my position') }}</span>
        </button>
        <button type="button" class="button is-primary" @click="pick">
          <fa-icon icon="mountain" />
          <span class="ml-1">{{ $gettext('See from here') }}</span>
        </button>
      </div>
    </div>

    <!-- the zoom, as that of the map: no buttons for a finger (map-controls.css), which pinches or taps twice; the
         wheel and a double click too -->
    <div class="ol-control ol-zoom map-panorama-zoom">
      <button
        type="button"
        class="ol-zoom-in"
        :title="$gettext('Zoom in', 'Map controls')"
        :aria-label="$gettext('Zoom in', 'Map controls')"
        @click="zoomBy(ZOOM_STEP)"
      >
        +
      </button>
      <button
        type="button"
        class="ol-zoom-out"
        :title="$gettext('Zoom out', 'Map controls')"
        :aria-label="$gettext('Zoom out', 'Map controls')"
        @click="zoomBy(1 / ZOOM_STEP)"
      >
        −
      </button>
    </div>

    <!-- zoomed in or out: how much, a click goes back to the view of the opening -->
    <div
      v-if="zoomed"
      class="ol-control map-panorama-zoomed"
      :title="$gettext('Zoomed: click to go back to the whole view')"
    >
      <button type="button" :aria-label="$gettext('Zoomed: click to go back to the whole view')" @click="resetZoom">
        ×{{ zoomFactor.toFixed(zoomFactor < 2 ? 1 : 0) }}
      </button>
    </div>

    <div class="ol-control map-panorama-close" :title="$gettext('Close')">
      <button type="button" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>

    <!-- a name clicked: what it is, then its page or the map (as the camera view); hidden under the point picker -->
    <section
      v-if="selected && !picking"
      class="map-panorama-sheet"
      :aria-label="selected.title"
      @pointerdown.stop
      @wheel.stop
    >
      <div class="map-panorama-sheet-head">
        <span class="map-panorama-sheet-icon" aria-hidden="true">
          <icon-waypoint-type :waypoint-type="selected.type" />
        </span>
        <div class="map-panorama-sheet-title">
          <h2>{{ selected.title }}</h2>
          <span>
            {{ selected.type === 'pass' ? $gettext('Pass') : $gettext('Summit') }}
            <template v-if="selected.elevation">· {{ selected.elevation }} m</template>
          </span>
        </div>
        <button type="button" class="map-panorama-sheet-close" :aria-label="$gettext('Close')" @click="selected = null">
          <fa-icon icon="xmark" />
        </button>
      </div>
      <dl class="map-panorama-sheet-facts">
        <div>
          <dt>{{ $gettext('Distance') }}</dt>
          <dd>{{ facts!.distance }}</dd>
        </div>
        <div v-if="facts!.above">
          <dt>{{ $gettext('Above the point') }}</dt>
          <dd>{{ facts!.above }}</dd>
        </div>
        <div>
          <dt>{{ $gettext('Direction') }}</dt>
          <dd>{{ facts!.direction }}</dd>
        </div>
      </dl>
      <div class="map-panorama-sheet-buttons">
        <button type="button" class="button" @click="$emit('show', [selected.lon, selected.lat])">
          {{ $gettext('Show on the map') }}
        </button>
        <button type="button" class="button is-primary" @click="openPage(selected.id)">
          {{ $gettext('Open its page') }}
        </button>
      </div>
    </section>

    <div class="map-panorama-bar">
      <input v-model="day" type="date" :aria-label="$gettext('Day')" required />
      <label class="map-panorama-time">
        <span>{{ formatTime(time) }}</span>
        <input v-model.number="minute" type="range" min="0" max="1439" step="1" :aria-label="$gettext('Time')" />
      </label>
      <span v-if="sunshine" class="map-panorama-sunshine">
        <fa-icon icon="sun" />
        <template v-if="sunshine.spans.length">
          {{ sunshine.spans.map((span) => `${formatTime(span.start)}–${formatTime(span.end)}`).join(', ') }}
          ({{ formatDuration(sunshine.minutes) }})
        </template>
        <template v-else>{{ $gettext('No sun') }}</template>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import PanoramaCamera from './PanoramaCamera.vue';
import PanoramaMiniMap from './PanoramaMiniMap.vue';
import type { MapLayer } from './map-layers';
import { columnOf, type Panorama, type Peak, type SeenPeak } from './panorama';
import { askOrientationPermission } from './panorama-camera';
import { requestPanorama, requestSeenPeaks } from './panorama-client';
import {
  crestSegments,
  DARK_PALETTE,
  drawMoonPhase,
  drawTerrain,
  LIGHT_PALETTE,
  placePeaks,
  RELIEF,
  terrainGreys,
  skyEdges,
  type DrawnLabel,
  labelHit,
  type View,
  xOf,
  yOf,
} from './panorama-draw';
import { fetchPeaks } from './panorama-peaks';
import { apparentPosition, dayPath, moonPhase, type PathSample } from './sun-position';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { getPosition } from '@/js/geolocation';
import { formatLength } from '@/js/length-format';
import { useAppSettingsStore } from '@/stores/app-settings';

const props = defineProps<{
  /** The point seen from, when it opens */
  lon: number;
  lat: number;
  /** The map of the small map */
  layer: MapLayer;
  /** Seen from the highest terrain around the point (that of a document, often a little off its top) */
  snap?: boolean;
}>();
const emit = defineEmits<{ close: []; show: [lonLat: [number, number]] }>();

const { $gettext, $language } = useGlobalProperties();
const router = useRouter();
const appSettings = useAppSettingsStore();

const RAD = Math.PI / 180;
// the colours of the panorama: white, as the site, or dark with the dark theme of the app
const COLORS = {
  light: {
    palette: LIGHT_PALETTE,
    crest: '40, 40, 40',
    text: '#222',
    pass: '#555',
    halo: 'rgba(255, 255, 255, 0.9)',
    sun: '#e09400',
    moon: '#1a8fc4',
    compass: 'rgba(255, 255, 255, 0.85)',
    compassText: '#222',
    compassMinor: '#777',
  },
  dark: {
    palette: DARK_PALETTE,
    crest: '255, 255, 255',
    text: 'white',
    pass: '#cfd8dc',
    halo: 'rgba(0, 0, 0, 0.8)',
    sun: '#f2b705',
    moon: '#19b5e6',
    compass: 'rgba(0, 0, 0, 0.45)',
    compassText: 'white',
    compassMinor: '#9aa5ad',
  },
};
const colors = computed(() => COLORS[appSettings.effectiveTheme]);

// the point seen from: moved with the small map
// (replaced, never changed in place: a shallow ref keeps the array assigned, which `snapped` compares)
const point = shallowRef<[number, number]>([props.lon, props.lat]);
// the point of a summit is moved to the highest terrain next to it, until the point is moved by hand
let snapAllowed = !!props.snap;
const moveTo = (lon: number, lat: number) => {
  snapAllowed = false;
  point.value = [lon, lat];
};
// a phone or a tablet (a finger, not a mouse), not a narrow window of a computer
const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
// a wide screen of a computer has the small map in a corner; a narrow one, a phone or a tablet, a map of the whole
// screen to move the point (a finger moves a map that small badly, a phone held sideways has no room for it)
const WIDE = 600;
const wide = ref(!touch && window.innerWidth >= WIDE);
const miniMapShown = ref(true);
const picking = ref(false);
const pickerMap = ref<InstanceType<typeof PanoramaMiniMap>>();
function openPicker() {
  positionFailed.value = '';
  picking.value = true;
}
// closed: a position of the device asked meanwhile is not used
function closePicker() {
  locating.value = false;
  positionAsked++;
  picking.value = false;
}
function pick() {
  const center = pickerMap.value?.center();
  closePicker();
  if (center) moveTo(...center);
}

// the day and the time of the sun and of the moon: today, now
const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const day = ref(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
const minute = ref(now.getHours() * 60 + now.getMinutes());
// the view across, when it opens (degrees), and the limits of the zoom
const FIELD = 70;
const [FIELD_MIN, FIELD_MAX] = [8, 180];
// a click on a zoom button, or a double click
const ZOOM_STEP = 1.6;
// the highest terrain around the point of a document is looked for within this (m)
const SNAP_RADIUS = 150;
// a peak named every so many pixels (CSS) at most
const LABEL_GAP = 20;
// the names: at most so many characters, and room for them above the peaks (CSS pixels)
const LABEL_LENGTH = 28;
const LABEL_ROOM = 210;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
// the band of the directions at the top (CSS pixels): the controls under it (--panorama-top in the styles)
const COMPASS_HEIGHT = 26;

const canvasElement = ref<HTMLCanvasElement>();
const loading = ref(true);
const failed = ref(false);
const panorama = shallowRef<Panorama | null>(null);
const seen = shallowRef<SeenPeak[]>([]);

// the day of the input, the last complete one while it is being typed or emptied (an invalid date breaks the times)
function parseDay(value: string): Date | null {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return y > 0 && Number.isFinite(date.getTime()) ? date : null;
}
const dayDate = shallowRef(parseDay(day.value) ?? new Date(now.getFullYear(), now.getMonth(), now.getDate()));
watch(day, (value) => {
  const parsed = parseDay(value);
  if (parsed) dayDate.value = parsed;
});
const time = computed(
  () => new Date(dayDate.value.getFullYear(), dayDate.value.getMonth(), dayDate.value.getDate(), 0, minute.value)
);
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const formatTime = (date: Date) => timeFormat.format(date);
// rounded first: 119.7 minutes is 2 h 00, not 1 h 60
const formatDuration = (minutes: number) => {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)} h ${pad(total % 60)}`;
};

// the paths of the day, every 2 minutes, and where they cross the terrain
// the sky of the point of the terrain shown (the point asked can be another one, being computed)
const skyPoint = computed<[number, number]>(() =>
  panorama.value ? [panorama.value.lon, panorama.value.lat] : point.value
);
const sunPath = computed(() => dayPath('sun', dayDate.value, skyPoint.value[0], skyPoint.value[1], 2));
const moonPath = computed(() => dayPath('moon', dayDate.value, skyPoint.value[0], skyPoint.value[1], 2));
const sunEdges = computed(() => (panorama.value ? skyEdges(panorama.value, sunPath.value) : null));
const moonEdges = computed(() => (panorama.value ? skyEdges(panorama.value, moonPath.value) : null));
const sunshine = computed(() => {
  const edges = sunEdges.value;
  if (!edges) return null;
  const minutes = edges.spans.reduce((sum, span) => sum + (span.end.getTime() - span.start.getTime()) / 60_000, 0);
  return { spans: edges.spans, minutes };
});

// the greys of the terrain, lit to show its relief the same way in every direction (not by the sun of the time: its
// slopes would show more or less relief by the time and the direction)
const greys = computed(() => (panorama.value ? terrainGreys(panorama.value, colors.value.palette, RELIEF) : null));

// --- the view ---

const view: View = { width: 0, height: 0, azimuth: Math.PI, angle: 5 * RAD, scale: 1 };
// what the small map shows of the view, updated with each drawing
const viewState = ref({ azimuth: view.azimuth, field: FIELD * RAD });
let ratio = 1;
let image: ImageData | null = null;
let shadingCanvas: OffscreenCanvas | null = null;
let frame = 0;
const scheduleDraw = () => {
  frame ||= requestAnimationFrame(draw);
};

function resize() {
  const canvas = canvasElement.value;
  if (!canvas) return;
  const field = view.width ? view.width / view.scale : FIELD * RAD;
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  wide.value = !touch && canvas.clientWidth >= WIDE;
  view.width = canvas.width;
  view.height = canvas.height;
  view.scale = view.width / field;
  image = null;
  scheduleDraw();
}

function draw() {
  frame = 0;
  const canvas = canvasElement.value;
  const data = panorama.value;
  if (!canvas || !view.width) return;
  viewState.value = { azimuth: view.azimuth, field: view.width / view.scale };
  const context = canvas.getContext('2d')!;
  if (!data) {
    const sky = colors.value.palette.sky;
    context.fillStyle = `rgb(${sky}, ${sky}, ${sky})`;
    context.fillRect(0, 0, view.width, view.height);
    // no names to click either
    placed = [];
    return;
  }
  // the terrain, soft greys, at a pixel of the screen (CSS), 4 times fewer than the canvas on a sharp screen: then
  // stretched to it, under the lines, paths and names drawn at full sharpness
  const shading: View = {
    ...view,
    width: Math.ceil(view.width / ratio),
    height: Math.ceil(view.height / ratio),
    scale: view.scale / ratio,
  };
  if (!image || image.width !== shading.width || image.height !== shading.height) {
    image = new ImageData(shading.width, shading.height);
    shadingCanvas = new OffscreenCanvas(shading.width, shading.height);
  }
  drawTerrain(data, shading, image, colors.value.palette, greys.value!);
  shadingCanvas!.getContext('2d')!.putImageData(image, 0, 0);
  context.imageSmoothingEnabled = true;
  context.drawImage(shadingCanvas!, 0, 0, shading.width * ratio, shading.height * ratio);
  drawCrests(context, data);
  // the sun and the moon under the names
  drawBody(context, moonPath.value, moonEdges.value!.edges, colors.value.moon, 'moon');
  drawBody(context, sunPath.value, sunEdges.value!.edges, colors.value.sun, 'sun');
  drawPeaks(context);
  drawCompass(context);
}

const px = (n: number) => n * ratio;

// the ridge lines, white, fainter far: in a few batches of whiteness
function drawCrests(context: CanvasRenderingContext2D, data: Panorama) {
  const batches = new Map<number, ReturnType<typeof crestSegments>>();
  for (const segment of crestSegments(data, view)) {
    const alpha = Math.round(segment.alpha * 10) / 10;
    const batch = batches.get(alpha);
    if (batch) batch.push(segment);
    else batches.set(alpha, [segment]);
  }
  context.lineWidth = px(1.2);
  context.lineCap = 'round';
  for (const [alpha, segments] of batches) {
    context.strokeStyle = `rgba(${colors.value.crest}, ${alpha})`;
    context.beginPath();
    for (const { x1, y1, x2, y2 } of segments) {
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
    }
    context.stroke();
  }
}

function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, color: string) {
  context.lineWidth = px(3);
  context.strokeStyle = colors.value.halo;
  context.strokeText(value, x, y);
  context.fillStyle = color;
  context.fillText(value, x, y);
}

// the path of a body where it is seen, up to the terrain (the part behind it is not drawn: under the ground, the
// path of a projection of the sky on a cylinder means nothing); the times it crosses the terrain; the body at the time
// of the slider, when it is seen
function drawBody(
  context: CanvasRenderingContext2D,
  path: PathSample[],
  edges: { date: Date; up: boolean; azimuth: number; altitude: number }[],
  color: string,
  body: 'sun' | 'moon'
) {
  const data = panorama.value!;
  const margin = (sample: { azimuth: number; altitude: number }) =>
    sample.altitude - data.skyline[columnOf(data, sample.azimuth)];
  // where the path between two samples meets the terrain, by the margin of each one over it
  const crossing = (a: PathSample, b: PathSample) => {
    const t = margin(a) / (margin(a) - margin(b));
    let delta = (b.azimuth - a.azimuth) % (2 * Math.PI);
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    return { azimuth: a.azimuth + t * delta, altitude: a.altitude + t * (b.altitude - a.altitude) };
  };
  context.strokeStyle = color;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = px(2.5);
  context.beginPath();
  let open = false;
  let lastX = 0;
  const to = (position: { azimuth: number; altitude: number }) => {
    const [x, y] = [xOf(view, position.azimuth), yOf(view, position.altitude)];
    // a jump across the back of the view: the line starts again
    if (open && Math.abs(x - lastX) < view.width / 2) context.lineTo(x, y);
    else context.moveTo(x, y);
    open = true;
    lastX = x;
  };
  path.forEach((sample, i) => {
    const seen = margin(sample) > 0;
    const previous = path[i - 1];
    if (previous && margin(previous) > 0 !== seen) {
      // out of the terrain: from where it comes out; behind it: up to where it goes
      const edge = crossing(previous, sample);
      if (seen) open = false;
      to(edge);
      if (!seen) open = false;
    }
    if (seen) to(sample);
  });
  context.stroke();

  context.font = `bold ${px(13)}px sans-serif`;
  context.textAlign = 'center';
  for (const edge of edges) {
    const x = xOf(view, edge.azimuth);
    const y = yOf(view, edge.altitude);
    text(context, `${edge.up ? '↑' : '↓'} ${formatTime(edge.date)}`, x, y - px(10), color);
  }

  const current = apparentPosition(body, time.value, skyPoint.value[0], skyPoint.value[1]);
  if (margin(current) <= 0) return;
  if (body === 'moon') {
    drawMoon(context, current, color);
    return;
  }
  context.beginPath();
  context.arc(xOf(view, current.azimuth), yOf(view, current.altitude), px(body === 'sun' ? 9 : 7), 0, 2 * Math.PI);
  context.fillStyle = color;
  context.strokeStyle = colors.value.halo;
  context.lineWidth = px(1.5);
  context.fill();
  context.stroke();
}

// the moon as it is seen, larger than the sun to show its phase
function drawMoon(context: CanvasRenderingContext2D, moon: PathSample, color: string) {
  const sun = apparentPosition('sun', time.value, skyPoint.value[0], skyPoint.value[1]);
  const sky = colors.value.palette.sky;
  drawMoonPhase(context, xOf(view, moon.azimuth), yOf(view, moon.altitude), px(11), moonPhase(moon, sun), {
    lit: color,
    dark: `rgb(${sky}, ${sky}, ${sky})`,
    halo: colors.value.halo,
  });
}

// the names of the peaks: slanted, over a line down to the peak
let placed: DrawnLabel[] = [];
// the names: slanted by this, their letters this high (CSS pixels), clickable this far around (a finger's width)
const LABEL_SLANT = 60 * RAD;
const LABEL_SIZE = 13;
const LABEL_MARGIN = 6;
function drawPeaks(context: CanvasRenderingContext2D) {
  const peaks = placePeaks(seen.value, view, px(LABEL_GAP));
  const highest = Math.min(...peaks.map((peak) => peak.y), view.height);
  const baseline = Math.max(px(LABEL_ROOM), Math.min(highest - px(30), view.height * 0.6));
  context.font = `${px(LABEL_SIZE)}px sans-serif`;
  context.textAlign = 'left';
  placed = [];
  for (const peak of peaks) {
    // on the skyline when it is a little above it (its elevation and the terrain differ by a few tens of metres)
    peak.y = Math.max(peak.y, yOf(view, panorama.value!.skyline[columnOf(panorama.value!, peak.azimuth)]));
    const top = Math.min(baseline, peak.y - px(12));
    context.strokeStyle = `rgba(${colors.value.crest}, 0.6)`;
    context.lineWidth = px(1);
    context.beginPath();
    context.moveTo(peak.x, peak.y - px(4));
    context.lineTo(peak.x, top);
    context.stroke();
    context.save();
    context.translate(peak.x, top - px(4));
    context.rotate(-LABEL_SLANT);
    const elevation = peak.elevation ? ` ${peak.elevation} m` : '';
    const title = peak.title.length > LABEL_LENGTH ? `${peak.title.slice(0, LABEL_LENGTH - 1)}…` : peak.title;
    const label = `${title}${elevation}`;
    text(context, label, 0, 0, peak.type === 'summit' ? colors.value.text : colors.value.pass);
    context.restore();
    placed.push({ id: peak.id, x: peak.x, top, width: context.measureText(label).width });
  }
}

// the directions, in a band at the top: the names every 45°, the degrees between, as close as they fit, and ticks
function drawCompass(context: CanvasRenderingContext2D) {
  const height = px(COMPASS_HEIGHT);
  context.fillStyle = colors.value.compass;
  context.fillRect(0, 0, view.width, height);
  const perDegree = view.scale * RAD;
  const labelStep = [5, 10, 15, 30, 45, 90].find((step) => step * perDegree >= px(44)) ?? 90;
  // steps that fall on every 45°, for the names
  const tickStep = [1, 5, 15].find((step) => step * perDegree >= px(6)) ?? 45;
  // the degrees in view, from the left
  const left = Math.floor((view.azimuth / RAD - view.width / 2 / perDegree) / tickStep) * tickStep;
  context.font = `${px(11)}px sans-serif`;
  context.textAlign = 'center';
  context.lineWidth = px(1);
  context.strokeStyle = colors.value.compassMinor;
  context.beginPath();
  for (let n = left; (n - left) * perDegree <= view.width + tickStep * perDegree; n += tickStep) {
    const degrees = ((n % 360) + 360) % 360;
    const x = xOf(view, degrees * RAD);
    const named = degrees % 45 === 0;
    const labelled = named || degrees % labelStep === 0;
    // a number next to a name: not written
    const nearName = Math.abs(((degrees + 22.5) % 45) - 22.5) * perDegree < px(30);
    if (labelled && (named || !nearName)) {
      context.fillStyle = named ? colors.value.compassText : colors.value.compassMinor;
      context.font = `${named ? 'bold ' : ''}${px(11)}px sans-serif`;
      context.fillText(named ? COMPASS[degrees / 45] : `${degrees}°`, x, height - px(10));
    }
    const length = labelled ? 6 : degrees % 5 === 0 ? 4 : 2.5;
    context.moveTo(x, height);
    context.lineTo(x, height - px(length));
  }
  context.stroke();
}

// --- seen from the position of the device (the map to choose the point, phone or tablet) ---

const locating = ref(false);
const positionFailed = ref('');
// the last position asked: an answer to another one (the map closed meanwhile, or asked again) is not used
let positionAsked = 0;
async function seeFromPosition() {
  const asked = ++positionAsked;
  locating.value = true;
  positionFailed.value = '';
  try {
    const { longitude, latitude } = await getPosition($gettext);
    if (asked !== positionAsked) return;
    closePicker();
    moveTo(longitude, latitude);
  } catch (error) {
    if (asked === positionAsked) positionFailed.value = (error as Error).message;
  } finally {
    if (asked === positionAsked) locating.value = false;
  }
}

// --- the names over the camera of a phone, seen from its position ---

const cameraPossible = touch && !!navigator.mediaDevices?.getUserMedia;
const cameraOpen = ref(false);
const cameraPositionFailed = ref('');
const cameraError = computed(
  () =>
    cameraPositionFailed.value ||
    (failed.value && !loading.value && !locating.value ? $gettext('The panorama could not be computed') : '')
);
function openCamera() {
  // in the tap: iOS asks it there only
  void askOrientationPermission();
  cameraOpen.value = true;
  void locateForCamera();
}
async function locateForCamera() {
  const asked = ++positionAsked;
  locating.value = true;
  cameraPositionFailed.value = '';
  try {
    const { longitude, latitude } = await getPosition($gettext);
    if (asked === positionAsked) moveTo(longitude, latitude);
  } catch (error) {
    if (asked === positionAsked) cameraPositionFailed.value = (error as Error).message;
  } finally {
    if (asked === positionAsked) locating.value = false;
  }
}
function closeCamera() {
  positionAsked++;
  locating.value = false;
  cameraOpen.value = false;
}
// a name tapped: the page of the peak, without the panorama
function openPeak(id: number) {
  closeCamera();
  emit('close');
  void router.push({ name: 'waypoint', params: { id } });
}

// --- moving the view: drag, wheel, pinch ---

const pointers = new Map<number, { x: number; y: number }>();
let moved = 0;
let pinch = 0;

function zoom(factor: number, x: number, y: number) {
  const field = view.width / (view.scale * factor);
  if (field < FIELD_MIN * RAD || field > FIELD_MAX * RAD) return;
  // the point under the pointer stays under it
  const azimuth = view.azimuth + (x - view.width / 2) / view.scale;
  const angle = view.angle + (view.height / 2 - y) / view.scale;
  view.scale *= factor;
  view.azimuth = azimuth - (x - view.width / 2) / view.scale;
  view.angle = angle - (view.height / 2 - y) / view.scale;
  scheduleDraw();
}

const zoomBy = (factor: number) => zoom(factor, view.width / 2, view.height / 2);

// the zoom against that of the opening (FIELD across): shown when it is not that one
const zoomFactor = computed(() => (FIELD * RAD) / viewState.value.field);
const zoomed = computed(() => Math.abs(zoomFactor.value - 1) > 0.05);
const resetZoom = () => zoomBy(view.width / view.scale / (FIELD * RAD));

function onDoubleClick(event: MouseEvent) {
  const rect = canvasElement.value!.getBoundingClientRect();
  zoom(ZOOM_STEP, (event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio);
}

function onWheel(event: WheelEvent) {
  const rect = canvasElement.value!.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, (event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio);
}

// a click (or a tap) on a name: a single pointer, down and up without moving nor being cancelled
let tap = false;

function onPointerDown(event: PointerEvent) {
  canvasElement.value!.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  tap = pointers.size === 1;
  moved = 0;
  pinch = 0;
}

function onPointerCancel(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinch = 0;
  tap = false;
}

// the name under (x, y), in pixels of the canvas: its text, not its line
const labelAt = (x: number, y: number) =>
  placed.find((label) =>
    labelHit(label, x, y, { slant: LABEL_SLANT, gap: px(4), height: px(LABEL_SIZE), margin: px(LABEL_MARGIN) })
  );

function onPointerMove(event: PointerEvent) {
  const last = pointers.get(event.pointerId);
  if (!last) {
    // a mouse over a name: the hand of a link
    if (event.pointerType === 'mouse') {
      const rect = canvasElement.value!.getBoundingClientRect();
      const hit = labelAt((event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio);
      canvasElement.value!.style.cursor = hit ? 'pointer' : '';
    }
    return;
  }
  if (pointers.size === 2) {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) {
      const rect = canvasElement.value!.getBoundingClientRect();
      zoom(distance / pinch, ((a.x + b.x) / 2 - rect.left) * ratio, ((a.y + b.y) / 2 - rect.top) * ratio);
    }
    pinch = distance;
    moved += 10;
    return;
  }
  const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  moved += Math.abs(dx) + Math.abs(dy);
  view.azimuth -= (dx * ratio) / view.scale;
  view.angle = Math.max(-60 * RAD, Math.min(80 * RAD, view.angle + (dy * ratio) / view.scale));
  scheduleDraw();
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinch = 0;
  if (!tap || moved > 5 || pointers.size) return;
  // a click on a name: what it is (selected), elsewhere: closed
  const rect = canvasElement.value!.getBoundingClientRect();
  const [x, y] = [(event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio];
  const hit = labelAt(x, y);
  selected.value = (hit && seen.value.find((peak) => peak.id === hit.id)) || null;
}

// --- a name clicked ---

const selected = shallowRef<SeenPeak | null>(null);
// the peaks seen again (the point moved): no longer the one of another point
watch(seen, (peaks) => {
  if (selected.value && !peaks.some((peak) => peak.id === selected.value!.id)) selected.value = null;
});

// what the sheet of a name tells: how far, how much higher than the point, in which direction
const facts = computed(() => {
  const peak = selected.value;
  if (!peak) return null;
  const { value, unit } = formatLength(peak.distance, $language.current);
  const eye = panorama.value?.eye;
  const above = peak.elevation !== null && eye !== undefined ? Math.round(peak.elevation - eye) : null;
  const degrees = ((Math.round(peak.azimuth / RAD) % 360) + 360) % 360;
  return {
    distance: `${value} ${unit}`,
    above: above === null ? '' : `${above > 0 ? '+' : above < 0 ? '−' : ''}${Math.abs(above)} m`,
    direction: `${COMPASS[Math.round(degrees / 45) % 8]} ${degrees}°`,
  };
});

// the page of the peak, without the panorama (from a waypoint, the page and its map stay)
function openPage(id: number) {
  emit('close');
  void router.push({ name: 'waypoint', params: { id } });
}

// --- loading ---

let framed = false;
let request = 0;
// the point moved to the top of the document: not a new point to load
let snapped: [number, number] | null = null;
// the peaks of the API around where they were last asked: asked again beyond PEAKS_REFRESH (m) from there
const PEAKS_REFRESH = 5_000;
const PEAKS_RETRY = 2_000;
const namesFailed = ref(false);
let peaksAround: { lon: number; lat: number; peaks: Promise<Peak[]> } | null = null;
function peaksNear(lon: number, lat: number): Promise<Peak[]> {
  const far =
    !peaksAround ||
    Math.hypot((lon - peaksAround.lon) * Math.cos(lat * RAD), lat - peaksAround.lat) * 111_195 > PEAKS_REFRESH;
  if (far) {
    const lang = $language.current ?? 'fr';
    // once more after a while (the API refuses too many requests in a row, 429)
    const asked = {
      lon,
      lat,
      peaks: fetchPeaks(lon, lat, lang).catch(
        () => new Promise<Peak[]>((resolve) => setTimeout(() => resolve(fetchPeaks(lon, lat, lang)), PEAKS_RETRY))
      ),
    };
    peaksAround = asked;
    namesFailed.value = false;
    // the names are a plus: the panorama without them when the API does not answer, said, asked again next time
    asked.peaks = asked.peaks.catch(() => {
      if (peaksAround === asked) {
        peaksAround = null;
        namesFailed.value = true;
      }
      return [];
    });
  }
  return peaksAround!.peaks;
}

async function load() {
  if (snapped && snapped === point.value) return;
  const current = ++request;
  const [lon, lat] = point.value;
  loading.value = true;
  failed.value = false;
  // the peaks from the API while the terrain is read
  const peaks = peaksNear(lon, lat);
  try {
    // the point of the document, the first time only: a point moved by hand is where it is asked
    const snap = snapAllowed && !framed;
    const result = await requestPanorama({ lon, lat, snapRadius: snap ? SNAP_RADIUS : undefined });
    // another point was asked meanwhile
    if (current !== request) return;
    panorama.value = result;
    seen.value = [];
    void nameThePeaks(current, peaks);
    if (snap) {
      snapAllowed = false;
      snapped = [result.lon, result.lat];
      point.value = snapped;
    }
    // the view stays as it is when the point moves
    if (framed) return;
    framed = true;
    // towards the sun at the time of the slider, or the south at night
    const sun = apparentPosition('sun', time.value, point.value[0], point.value[1]);
    view.azimuth = sun.altitude > 0 ? sun.azimuth : Math.PI;
    // the usual height of the skyline in view at 60 % of the height (a slope next to the point can be much higher)
    const skyline: number[] = [];
    for (let x = 0; x < view.width; x += 4)
      skyline.push(result.skyline[columnOf(result, view.azimuth + (x - view.width / 2) / view.scale)]);
    skyline.sort((a, b) => a - b);
    view.angle = skyline[Math.floor(skyline.length / 2)] + (view.height * 0.1) / view.scale;
  } catch {
    if (current === request) {
      failed.value = true;
      panorama.value = null;
      seen.value = [];
    }
  } finally {
    if (current === request) {
      loading.value = false;
      scheduleDraw();
    }
  }
}

// the names, once the peaks come: the terrain is drawn without them meanwhile
async function nameThePeaks(current: number, peaks: Promise<Peak[]>) {
  const found = await requestSeenPeaks(await peaks).catch(() => []);
  if (current !== request) return;
  seen.value = found;
  scheduleDraw();
}

watch(point, load);
watch([dayDate, time, colors], scheduleDraw);

let observer: ResizeObserver | null = null;
onMounted(() => {
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(canvasElement.value!);
  void load();
});

onBeforeUnmount(() => {
  observer?.disconnect();
  if (frame) cancelAnimationFrame(frame);
});
</script>

<style scoped>
/* white, as the site; the surfaces and texts of the dark theme of the app with it (App.vue) */
.map-panorama {
  /* the band of the directions at the top (drawCompass): the controls under it */
  --panorama-top: 26px;

  position: absolute;
  inset: 0;
  z-index: 20;
  background: white;
  color: var(--c2c-text);
  touch-action: none;
  user-select: none;
}

html[data-theme='dark'] .map-panorama {
  background: rgb(34, 34, 34);
}

.map-panorama-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
}

.map-panorama-status {
  position: absolute;
  top: calc(var(--panorama-top) + 0.5em);
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.2em 0.6em;
  /* as the controls of the map (map-controls.css) */
  border: 1px solid var(--ol-subtle-background-color);
  border-radius: 4px;
  background: var(--ol-background-color);
  color: var(--ol-foreground-color);
  font-size: 0.85rem;
  font-weight: bold;
}

.map-panorama-status--centred {
  top: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6em;
  padding: 1em 1.5em;
  transform: translate(-50%, -50%);
  font-size: 1rem;
}

.map-panorama-close {
  top: calc(var(--panorama-top) + 0.5em);
  right: 0.5em;
}

/* under the button that closes; the zoom buttons as those of the map, the icons in the middle of the others */
.map-panorama-zoom {
  top: calc(var(--panorama-top) + 1em + var(--map-button-size));
  right: 0.5em;
}

.map-panorama .ol-control:not(.ol-zoom) button {
  display: flex;
  align-items: center;
  justify-content: center;
}

/* under the zoom buttons, under the button that closes for a finger (no zoom buttons) */
.map-panorama-zoomed {
  top: calc(var(--panorama-top) + 1.5em + 3 * var(--map-button-size));
  right: 0.5em;

  @media (pointer: coarse) {
    top: calc(var(--panorama-top) + 1em + var(--map-button-size));
  }

  button {
    width: auto;
    min-width: 1.375em;
    padding: 0 0.3em;
    font-size: 0.85em;
    line-height: 1;
  }
}

.map-panorama-move {
  top: calc(var(--panorama-top) + 0.5em);
  left: 0.5em;
}

/* under the button that moves the point */
.map-panorama-camera {
  top: calc(var(--panorama-top) + 1em + var(--map-button-size));
  left: 0.5em;
}

/* wide screen: the small map in the bottom right corner, its button on its top right corner */
.map-panorama-mini-map {
  position: absolute;
  right: 0.5em;
  bottom: 0.5em;
  width: 16em;
  height: 12em;
  overflow: hidden;
  border: 2px solid var(--app-surface);
  border-radius: 6px;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3);
}

/* on the top right corner of the small map, the map button alone when it is folded */
.map-panorama-mini-map-toggle {
  right: 0.5em;
  bottom: 0.5em;
}

.map-panorama-mini-map-toggle--open {
  right: 0.7em;
  bottom: calc(0.5em + 12em - var(--map-button-size) - 0.2em);
}

/* narrow screen, phone or tablet: the point moved on a map of the whole panorama, under a cross */
.map-panorama-picker {
  /* its buttons lay out by its box */
  container: panorama-picker / size;
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--app-surface);
}

.map-panorama-picker-hint {
  position: absolute;
  top: 0.5em;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100% - 1em);
  padding: 0.3em 0.8em;
  border-radius: 1em;
  background: var(--app-surface);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
  font-size: 0.85rem;
  text-align: center;
}

.map-panorama-picker-hint--error {
  color: var(--c2c-danger);
}

.map-panorama-picker-buttons {
  position: absolute;
  right: 0.5em;
  bottom: 1.5em;
  left: 0.5em;
  justify-content: center;
  gap: 0.5em;
  margin: 0;

  /* a phone held upright: one above the other, as wide, the point under the cross on top */
  @container panorama-picker (orientation: portrait) and (max-width: 599px) {
    flex-direction: column-reverse;
    align-items: stretch;
    max-width: 20em;
    margin: 0 auto;
  }
}

/* the gap between them, not the margins of .buttons */
.buttons.map-panorama-picker-buttons .button:not(:last-child),
.buttons.map-panorama-picker-buttons .button {
  margin: 0;
}

.map-panorama-bar {
  position: absolute;
  left: 0.5em;
  right: 0.5em;
  bottom: 0.5em;

  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4em 0.8em;
  max-width: 40em;
  margin: 0 auto;
  padding: 0.4em 0.6em;
  border-radius: 6px;
  background: var(--app-surface);
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25);
  font-size: 0.85rem;
}

/* beside the small map, on a wide screen */
.map-panorama--wide .map-panorama-bar {
  right: 17em;
}

/* a name clicked: from the bottom, over the bar (as the camera view) */
.map-panorama-sheet {
  position: absolute;
  z-index: 1;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-width: 30rem;
  margin: 0 auto;
  padding: 1rem 1.1rem calc(env(safe-area-inset-bottom) + 1.2rem);
  border-radius: 16px 16px 0 0;
  background: var(--app-surface, white);
  box-shadow: 0 -4px 18px rgba(0, 0, 0, 0.3);
  color: var(--c2c-text);
  touch-action: auto;
  user-select: text;
}

.map-panorama--wide .map-panorama-sheet {
  right: 17em;
}

.map-panorama-sheet-head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.map-panorama-sheet-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--c2c-white-ter);
}

.map-panorama-sheet-title {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
  }
}

.map-panorama-sheet-close {
  width: 2.75rem;
  height: 2.75rem;
  margin: -0.5rem -0.6rem 0 0;
  border: 0;
  background: none;
  color: inherit;
  font-size: 1.1rem;
  cursor: pointer;
}

.map-panorama-sheet-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;

  div {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.6rem;
    border-radius: 8px;
    background: var(--c2c-white-ter);
  }

  dt {
    font-size: 0.75rem;
  }

  dd {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
  }
}

.map-panorama-sheet-buttons {
  display: flex;
  gap: 0.6rem;

  .button {
    flex: 1;
  }
}

.map-panorama-time {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5em;
  min-width: 12em;

  span {
    font-weight: bold;
    font-variant-numeric: tabular-nums;
  }

  input {
    flex: 1;
  }
}

.map-panorama-sunshine {
  font-variant-numeric: tabular-nums;

  .svg-inline--fa {
    color: #e09400;
  }
}
</style>
