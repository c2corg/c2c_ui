<template>
  <!-- over the map (C2cMap.vue, in full screen or over the whole window): the camera, and over it what is drawn of the
       terrain seen from the position followed. Everything that moves with the device is drawn on the canvases, never
       in the page: a text of the page changed at each move restyles the whole page (its :has() selectors) -->
  <div class="camera-view" :class="{ 'camera-view--aligning': aligning }" @click.stop @wheel.stop.prevent>
    <video ref="videoElement" class="camera-view-video" autoplay muted playsinline />
    <canvas
      ref="canvasElement"
      class="camera-view-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
    />

    <!-- what went wrong; under the card of the alignment while it is there -->
    <p v-if="message && !aligning" class="camera-view-message" :class="{ 'camera-view-message--error': message.error }">
      {{ message.text }}
    </p>

    <!-- the terrain read: the camera, the compass and the small map are there meanwhile -->
    <div v-if="loading" class="camera-view-loading" role="status">
      <fa-icon icon="circle-notch" spin size="lg" />
      <span class="camera-view-loading-title">{{ $gettext('Reading the terrain around you') }}</span>
      <span class="camera-view-progress"><span :style="{ transform: `scaleX(${progress})` }" /></span>
      <span class="camera-view-loading-hint">{{ $gettext('The names come next.') }}</span>
    </div>

    <!-- the compass off: a drag lines up the white line with the ridges -->
    <button
      v-else-if="skyline && !aligning && !selected"
      type="button"
      class="camera-view-chip"
      @click="aligning = true"
    >
      <fa-icon icon="compass" />
      <span>{{ $gettext('Off? Drag to line up the white line') }}</span>
    </button>

    <div v-if="aligning" class="camera-view-card camera-view-align">
      <span class="camera-view-card-title">{{ $gettext('Line up the white line with the ridges') }}</span>
      <span v-if="correction" class="camera-view-card-text">{{ correction }}</span>
      <div class="camera-view-align-buttons">
        <button type="button" class="button is-small" @click="backToCompass">
          {{ $gettext('Back to the compass') }}
        </button>
        <button type="button" class="button is-small is-primary" @click="aligning = false">
          {{ $gettext('Done') }}
        </button>
      </div>
    </div>

    <!-- the map, small, turned with the device: a compass, and the way back to the map -->
    <button type="button" class="camera-view-map" :aria-label="$gettext('Back to the map')" @click="$emit('close')">
      <canvas ref="miniMapElement" class="camera-view-map-canvas" />
      <span class="camera-view-map-badge" aria-hidden="true"><fa-icon icon="map" /></span>
    </button>

    <!-- a name tapped -->
    <section v-if="selected" class="camera-view-sheet" :aria-label="selected.title">
      <div class="camera-view-sheet-head">
        <span class="camera-view-sheet-icon" aria-hidden="true">
          <icon-waypoint-type :waypoint-type="selected.type" />
        </span>
        <div class="camera-view-sheet-title">
          <h2>{{ selected.title }}</h2>
          <span>
            {{ selected.type === 'pass' ? $gettext('Pass') : $gettext('Summit') }}
            <template v-if="selected.elevation">· {{ selected.elevation }} m</template>
          </span>
        </div>
        <button type="button" class="camera-view-sheet-close" :aria-label="$gettext('Close')" @click="selected = null">
          <fa-icon icon="xmark" />
        </button>
      </div>
      <dl class="camera-view-sheet-facts">
        <div>
          <dt>{{ $gettext('Distance') }}</dt>
          <dd>{{ facts!.distance }}</dd>
        </div>
        <div v-if="facts!.above">
          <dt>{{ $gettext('Above you') }}</dt>
          <dd>{{ facts!.above }}</dd>
        </div>
        <div>
          <dt>{{ $gettext('Direction') }}</dt>
          <dd>{{ facts!.direction }}</dd>
        </div>
      </dl>
      <div class="camera-view-sheet-buttons">
        <button type="button" class="button" @click="$emit('show', [selected.lon, selected.lat])">
          {{ $gettext('Show on the map') }}
        </button>
        <button type="button" class="button is-primary" @click="$emit('open', selected.id)">
          {{ $gettext('Open its page') }}
        </button>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
// the compass lined up by hand, where it was: kept for the next openings around there (the error of a compass
// depends on the place: a rock, a pylon). Out of the setup, which runs again at each opening
let kept: { position: [number, number]; turn: number; tilt: number } | null = null;
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { columnOf, type Peak, type SeenPeak, type SeenTrack, type Skyline } from './panorama';
import {
  askOrientationPermission,
  azimuthOfVector,
  azimuthSpan,
  cameraFrame,
  type CameraFrame,
  compassMarks,
  compassName,
  compassOffset,
  densifyLines,
  elevationOfVector,
  focalLength,
  offsetMetres,
  orientationQuaternion,
  project,
  projectAll,
  type Quaternion,
  type Screen,
  smoothAngle,
  smoothQuaternion,
  stackLabels,
  tiltFrame,
  type Vector,
} from './panorama-camera';
import { requestSeenPeaks, requestSeenTrack, requestSkyline } from './panorama-client';
import { type CameraTerrain, crestAlpha, type DrawnLabel, labelHit } from './panorama-draw';
import { fetchPeaks } from './panorama-peaks';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatLength, formatNumber } from '@/js/length-format';

const props = defineProps<{
  /** The position followed, [lon, lat] */
  position: [number, number];
  /** The lines of the document of the map (a route, an outing), [lon, lat]: drawn on the terrain */
  lines: [number, number][][];
}>();
defineEmits<{ close: []; show: [lonLat: [number, number]]; open: [id: number] }>();

const { $gettext, $language } = useGlobalProperties();

const RAD = Math.PI / 180;
// the field of view of the main camera of a phone along the long side of its picture (a lens of 26 mm in 24 × 36):
// fitted by a pinch, kept on the device
const FIELD = 67 * RAD;
const [FIELD_MIN, FIELD_MAX] = [20 * RAD, 120 * RAD];
const FIELD_KEY = 'camera-view-field';
// the sensors: each new orientation this much of the way from the last one (shake and noise smoothed); the compass of
// iOS, slower (it jumps by a few degrees)
const SMOOTHING = 0.3;
const COMPASS_SMOOTHING = 0.05;
// no orientation after this (ms): no sensor
const SENSOR_WAIT = 2_000;
// the terrain read again once the device moved this far (m) from where it was read
const RELOAD_DISTANCE = 500;
// the tilt lined up by hand: this much at most (radians), more is no error of the sensors
const MAX_TILT = 10 * RAD;
// the compass lined up by hand: kept for the next openings within this distance (m)
const KEPT_DISTANCE = 2_000;
// the points of the lines this far apart at most (m)
const TRACK_STEP = 25;
// the points of the lines closer than this (m) are not drawn: under the feet, far out of the picture
const TRACK_NEAR = 15;
// the names: a peak every so many pixels (CSS) at most, this long at most, slanted (upright), so high
const LABEL_GAP = 22;
const LABEL_LENGTH = 28;
const LABEL_SLANT = 60 * RAD;
const LABEL_SIZE = 13;
// held sideways (the screen wider than high): upright, on this many rows from this far below the top (CSS pixels)
const LABEL_ROWS = 2;
const LABEL_ROW_TOP = 56;
const LABEL_ROW_HEIGHT = 24;
// the ridge lines: as white as this at most (over the picture of the camera)
const RIDGE_STRENGTH = 0.7;
// the skyline: a point every so many radians
const SKYLINE_STEP = 0.2 * RAD;
// the strip of the directions at the bottom (CSS pixels); its degrees at least this far apart
const COMPASS_HEIGHT = 44;
const COMPASS_GAP = 50;
// the small map: as wide as this (CSS pixels, its border included) shows this far around (m)
const MINI_MAP_RADIUS = 2_000;
// the colours of the lines of the documents on the map (map-documents.ts): yellow on dark grey
const LINE_COLOR = 'yellow';
const LINE_CASING = '#404040';

const videoElement = ref<HTMLVideoElement>();
const canvasElement = ref<HTMLCanvasElement>();
const miniMapElement = ref<HTMLCanvasElement>();

function readField(): number {
  try {
    const value = Number(localStorage.getItem(FIELD_KEY));
    return value >= FIELD_MIN && value <= FIELD_MAX ? value : FIELD;
  } catch {
    return FIELD;
  }
}
let field = readField();
function saveField() {
  try {
    localStorage.setItem(FIELD_KEY, String(field));
  } catch {
    // not kept: the default next time
  }
}

const distanceTo = (a: [number, number], b: [number, number]) => Math.hypot(...offsetMetres(a, b));

// --- the camera ---

const cameraFailed = ref('');
let stream: MediaStream | null = null;
let closed = false;

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraFailed.value = $gettext('This browser cannot use the camera.');
    return;
  }
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    // closed meanwhile
    if (closed) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = media;
    const video = videoElement.value!;
    video.srcObject = media;
    video.onresize = redraw;
    await video.play().catch(() => undefined);
  } catch (error) {
    cameraFailed.value =
      (error as Error).name === 'NotAllowedError'
        ? $gettext('Camera refused. Allow it in the settings of the browser, then try again.')
        : $gettext('The camera could not be started.');
  }
}

// --- the orientation ---

// smoothed, in the earth frame (alpha towards the north or not, by the source)
let rotation: Quaternion | null = null;
// the source of the north: the sensors themselves (absolute), the compass of iOS, or none (lined up by hand)
let compass: 'absolute' | 'ios' | null = null;
// the turn that brings the camera of iOS on its compass; that of the hand of the user, over the compass
let compassTurn: number | null = null;
let handTurn = 0;
// the tilt lined up by hand, up (radians): the height of the eye a little off, the lens a little off the axis
let handTilt = 0;
const sensorFailed = ref('');
const sensed = ref(false);

function keepTurn() {
  kept = { position: props.position, turn: handTurn, tilt: handTilt };
}

type OrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

function orient(event: OrientationEvent, source: 'absolute' | 'ios' | null) {
  if (event.alpha === null || event.beta === null || event.gamma === null) return;
  compass = source;
  rotation = smoothQuaternion(rotation, orientationQuaternion(event.alpha, event.beta, event.gamma), SMOOTHING);
  if (source === 'ios')
    compassTurn = smoothAngle(
      compassTurn,
      compassOffset(rotation, event.webkitCompassHeading! * RAD),
      COMPASS_SMOOTHING
    );
  sensed.value = true;
  // a device slow to start its sensors: no longer said to have none
  sensorFailed.value = '';
  scheduleDraw();
}

// Chrome on Android: towards the north in an event of its own
let absoluteSeen = false;
function onAbsolute(event: Event) {
  absoluteSeen = true;
  orient(event as OrientationEvent, 'absolute');
}
// Safari (its compass beside), Firefox (absolute itself), else relative to where the device was at the start
function onOrientation(event: Event) {
  if (absoluteSeen) return;
  const orientation = event as OrientationEvent;
  if (Number.isFinite(orientation.webkitCompassHeading)) orient(orientation, 'ios');
  else orient(orientation, orientation.absolute ? 'absolute' : null);
}

let sensorTimer = 0;
async function startSensors() {
  const granted = await askOrientationPermission();
  if (closed) return;
  if (!granted) {
    sensorFailed.value = $gettext('The orientation of the device is refused or unknown: the names cannot follow it.');
    return;
  }
  window.addEventListener('deviceorientationabsolute', onAbsolute);
  window.addEventListener('deviceorientation', onOrientation);
  sensorTimer = window.setTimeout(() => {
    if (!sensed.value) sensorFailed.value = $gettext('This device does not tell its orientation.');
  }, SENSOR_WAIT);
}

// --- the terrain, the names and the lines, from the position followed ---

const loading = ref(true);
const progress = ref(0);
const failed = ref(false);
const namesFailed = ref(false);
const skyline = shallowRef<CameraTerrain | null>(null);
const seen = shallowRef<SeenPeak[]>([]);
// the points of the lines seen from the eye, and where each line starts
const track = shallowRef<(SeenTrack & { starts: number[] }) | null>(null);
// the names sorted once for all the drawings: the summits first, the highest first
const ordered = computed(() =>
  [...seen.value].sort(
    (a, b) => Number(a.type !== 'summit') - Number(b.type !== 'summit') || (b.elevation ?? 0) - (a.elevation ?? 0)
  )
);

let request = 0;
// where the terrain was last asked from, read or not: asked again after as many metres from there (not at each
// position after a failure, on a weak signal)
let attempted: [number, number] | null = null;
async function load([lon, lat]: [number, number]) {
  const current = ++request;
  attempted = [lon, lat];
  loading.value = true;
  failed.value = false;
  namesFailed.value = false;
  progress.value = 0;
  // the names from the API while the terrain is read
  const peaks = fetchPeaks(lon, lat, $language.current ?? 'fr').catch(() => {
    if (current === request) namesFailed.value = true;
    return [];
  });
  try {
    const result = await requestSkyline({ lon, lat }, (done) => {
      if (current === request) progress.value = done;
    });
    if (current !== request) return;
    skyline.value = result;
    seen.value = [];
    track.value = null;
    // the lines first (no API), then the names: each drawn as it comes
    // the lines are a plus: the names without them
    await placeLines(current).catch(() => undefined);
    await nameThePeaks(current, peaks);
  } catch {
    if (current === request) failed.value = true;
  } finally {
    if (current === request) loading.value = false;
    redraw();
  }
  // moved far meanwhile (the position is not read again while loading): from there now. Not after a failure, which
  // waits for another move (a weak signal)
  if (current === request && !failed.value && distanceTo([lon, lat], props.position) > RELOAD_DISTANCE)
    void load(props.position);
}

async function placeLines(current: number) {
  if (!props.lines.length) return;
  const { points, starts } = densifyLines(props.lines, TRACK_STEP);
  const result = await requestSeenTrack(points);
  if (current !== request || !result) return;
  track.value = { ...result, starts };
  redraw();
}

async function nameThePeaks(current: number, peaks: Promise<Peak[]>) {
  const found = await requestSeenPeaks(await peaks).catch(() => []);
  if (current !== request) return;
  seen.value = found;
  redraw();
}

// moved far from where the terrain was last asked from: read again from there (what was drawn stays meanwhile)
watch(
  () => props.position,
  (position) => {
    if (attempted && !loading.value && distanceTo(attempted, position) > RELOAD_DISTANCE) void load(position);
    else scheduleMiniMap();
  }
);

// --- the drawing ---

let ratio = 1;
let frame = 0;
// what was drawn last: drawn again when something else changed (the names, the size, the field), or when the view
// turned by more than a pixel or so (not for the noise of the sensors of a device lying still)
let changed = true;
let drawn: CameraFrame | null = null;
const STILL = Math.cos(0.02 * RAD);
const scheduleDraw = () => {
  frame ||= requestAnimationFrame(draw);
};
const redraw = () => {
  changed = true;
  scheduleDraw();
};
let miniMapChanged = true;
const scheduleMiniMap = () => {
  miniMapChanged = true;
  scheduleDraw();
};
const px = (n: number) => n * ratio;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function screenAngle(): number {
  const angle = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  return ((angle % 360) + 360) % 360;
}

function currentScreen(canvas: HTMLCanvasElement): Screen {
  const video = videoElement.value;
  const size = { width: canvas.width, height: canvas.height };
  // the video not there yet: as large as the screen
  const picture = video?.videoWidth ? { width: video.videoWidth, height: video.videoHeight } : size;
  return { ...size, focal: focalLength(picture, size, field) };
}

function resize() {
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  for (const canvas of [canvasElement.value, miniMapElement.value]) {
    if (!canvas) continue;
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
  }
  miniMapChanged = true;
  redraw();
}

const currentView = () =>
  tiltFrame(cameraFrame(rotation!, screenAngle(), (compass === 'ios' ? (compassTurn ?? 0) : 0) + handTurn), handTilt);

function draw() {
  frame = 0;
  const canvas = canvasElement.value;
  if (!canvas || !canvas.width || !rotation) return;
  const view = currentView();
  const still = !changed && drawn && dot(view.forward, drawn.forward) > STILL && dot(view.up, drawn.up) > STILL;
  // the field across the screen (the picture is cropped to cover it)
  if (!still || miniMapChanged)
    drawMiniMap(azimuthOfVector(view.forward), Math.atan(canvas.width / 2 / currentScreen(canvas).focal));
  if (still) return;
  changed = false;
  drawn = view;
  const context = canvas.getContext('2d')!;
  context.clearRect(0, 0, canvas.width, canvas.height);
  placed = [];
  const size = currentScreen(canvas);
  if (skyline.value) {
    drawRidges(context, skyline.value, view, size);
    drawTrack(context, view, size);
    drawSkyline(context, skyline.value, view, size);
    drawPeaks(context, skyline.value, view, size);
  }
  drawCompass(context, view, size);
}

// a line with a dark edge under it
function cased(context: CanvasRenderingContext2D, path: Path2D, width: number, color: string, casing: string) {
  context.lineWidth = px(width + 3);
  context.strokeStyle = casing;
  context.stroke(path);
  context.lineWidth = px(width);
  context.strokeStyle = color;
  context.stroke(path);
}

// the ridge lines of the panorama (the crests, each one joined to the same ridge in the next column), thin, fainter far
// away, in a few batches of whiteness; brighter while the compass is lined up by hand (more to line up with). At each
// move, thousands of crests: their directions computed once for a terrain, only those of the columns on the screen
// projected, and each ridge drawn as one line from its first column on the screen (not a piece for each column)
let ridgeCache: {
  terrain: CameraTerrain;
  directions: Float32Array;
  // a crest the same ridge comes to from the column before
  joined: Uint8Array;
  xs: Float32Array;
  ys: Float32Array;
  // the crests drawn at a drawing (its number): two ridges meeting are drawn once from there
  drawnAt: Uint32Array;
  drawing: number;
} | null = null;

function ridgeCacheOf(data: CameraTerrain) {
  if (ridgeCache?.terrain === data) return ridgeCache;
  const { offsets, angles, next } = data.ridges;
  const count = angles.length;
  const directions = new Float32Array(3 * count);
  for (let c = 0; c < data.columns; c++) {
    const azimuth = ((c + 0.5) / data.columns) * 2 * Math.PI;
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    for (let k = offsets[c]; k < offsets[c + 1]; k++) {
      const flat = Math.cos(angles[k]);
      directions.set([sin * flat, cos * flat, Math.sin(angles[k])], 3 * k);
    }
  }
  const joined = new Uint8Array(count);
  for (let k = 0; k < count; k++) if (next[k] >= 0) joined[next[k]] = 1;
  ridgeCache = {
    terrain: data,
    directions,
    joined,
    xs: new Float32Array(count),
    ys: new Float32Array(count),
    drawnAt: new Uint32Array(count),
    drawing: 0,
  };
  return ridgeCache;
}

// the azimuths of the screen either side of its middle: within the circle of its corners around the axis of the camera
const screenSpan = (view: CameraFrame, size: Screen) =>
  azimuthSpan(elevationOfVector(view.forward), Math.atan(Math.hypot(size.width, size.height) / 2 / size.focal));

function drawRidges(context: CanvasRenderingContext2D, data: CameraTerrain, view: CameraFrame, size: Screen) {
  const { offsets, distances, next } = data.ridges;
  const cache = ridgeCacheOf(data);
  const { xs, ys, joined, drawnAt } = cache;
  const drawing = ++cache.drawing;
  const columnAngle = (2 * Math.PI) / data.columns;
  const middle = azimuthOfVector(view.forward);
  // the directions on the screen, wider in azimuth looking up or down (all round near the zenith or the nadir)
  const span = screenSpan(view, size);
  const first = Math.floor((middle - span) / columnAngle) - 1;
  const last = Math.min(first + data.columns - 1, Math.ceil((middle + span) / columnAngle) + 1);
  const column = (n: number) => ((n % data.columns) + data.columns) % data.columns;
  for (let n = first; n <= last; n++) {
    const c = column(n);
    projectAll(view, size, cache.directions, offsets[c], offsets[c + 1], xs, ys);
  }
  const batches = new Map<number, Path2D>();
  const seen = (k: number) => !Number.isNaN(xs[k]);
  for (let n = first; n <= last; n++) {
    const c = column(n);
    for (let k = offsets[c]; k < offsets[c + 1]; k++) {
      // a ridge starts on the screen where nothing comes to it from the column before (or at the first column)
      if ((n > first && joined[k]) || drawnAt[k] === drawing) continue;
      const alpha = Math.round(crestAlpha(distances[k]) * 10);
      let path = batches.get(alpha);
      if (!path) batches.set(alpha, (path = new Path2D()));
      let open = false;
      for (let crest = k, m = n; ;) {
        const again = drawnAt[crest] === drawing;
        drawnAt[crest] = drawing;
        if (!seen(crest)) open = false;
        else {
          if (open) path.lineTo(xs[crest], ys[crest]);
          else path.moveTo(xs[crest], ys[crest]);
          open = true;
        }
        const following = next[crest];
        // the end of the ridge, of the screen, or a ridge already drawn from there
        if (again || following < 0 || m >= last) break;
        // a jump (behind the camera, at the side): no line across the screen
        if (seen(crest) && seen(following) && Math.abs(xs[following] - xs[crest]) > size.width / 4) open = false;
        crest = following;
        m++;
      }
    }
  }
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = px(1.2);
  const strength = aligning.value ? 0.95 : RIDGE_STRENGTH;
  for (const [alpha, path] of batches) {
    context.strokeStyle = `rgba(255, 255, 255, ${(alpha / 10) * strength})`;
    context.stroke(path);
  }
}

// the skyline computed, across the whole screen: what the hand lines up with the ridges (thicker meanwhile)
function drawSkyline(context: CanvasRenderingContext2D, data: Skyline, view: CameraFrame, size: Screen) {
  const middle = azimuthOfVector(view.forward);
  const half = Math.min(Math.PI, screenSpan(view, size) + 2 * SKYLINE_STEP);
  const path = new Path2D();
  let open = false;
  for (let a = middle - half; a <= middle + half; a += SKYLINE_STEP) {
    const azimuth = (a + 2 * Math.PI) % (2 * Math.PI);
    const point = project(view, size, azimuth, data.skyline[columnOf(data, azimuth)]);
    if (!point) {
      open = false;
      continue;
    }
    if (open) path.lineTo(...point);
    else path.moveTo(...point);
    open = true;
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (aligning.value) cased(context, path, 4, 'white', 'rgba(0, 0, 0, 0.5)');
  else cased(context, path, 1.5, 'rgba(255, 255, 255, 0.85)', 'rgba(0, 0, 0, 0.35)');
}

// the lines of the document on the terrain, as on the map (yellow on dark grey); dotted where nearer terrain hides
// them
function drawTrack(context: CanvasRenderingContext2D, view: CameraFrame, size: Screen) {
  const data = track.value;
  if (!data) return;
  const [seenPath, hiddenPath] = [new Path2D(), new Path2D()];
  let last: { x: number; y: number; seen: boolean } | null = null;
  let start = 0;
  for (let i = 0; i < data.azimuths.length; i++) {
    if (data.starts[start + 1] === i) {
      start++;
      last = null;
    }
    if (!Number.isFinite(data.angles[i]) || data.distances[i] < TRACK_NEAR) {
      last = null;
      continue;
    }
    const point = project(view, size, data.azimuths[i], data.angles[i]);
    if (!point) {
      last = null;
      continue;
    }
    const current = { x: point[0], y: point[1], seen: data.seen[i] === 1 };
    if (last) {
      const path = last.seen && current.seen ? seenPath : hiddenPath;
      path.moveTo(last.x, last.y);
      path.lineTo(current.x, current.y);
    }
    last = current;
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.globalAlpha = aligning.value ? 0.35 : 1;
  context.setLineDash([px(2), px(7)]);
  context.lineWidth = px(3);
  context.strokeStyle = LINE_COLOR;
  context.stroke(hiddenPath);
  context.setLineDash([]);
  cased(context, seenPath, 4, LINE_COLOR, LINE_CASING);
  context.globalAlpha = 1;
}

function text(context: CanvasRenderingContext2D, value: string, color: string, x = 0, y = 0) {
  context.lineWidth = px(3);
  context.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  context.strokeText(value, x, y);
  context.fillStyle = color;
  context.fillText(value, x, y);
}

// the names drawn: where a tap finds them
type Placed = { peak: SeenPeak; hit: (x: number, y: number) => boolean };
let placed: Placed[] = [];

// the names: all alike, the summits white, the passes light blue; slanted over a line down to their peak, or upright
// on rows when the screen is wider than high (slanted, they would leave its top)
function drawPeaks(context: CanvasRenderingContext2D, data: Skyline, view: CameraFrame, size: Screen) {
  const shown: { peak: SeenPeak; x: number; y: number; label: string }[] = [];
  for (const peak of ordered.value) {
    // on the skyline when it is a little above it (its elevation and the terrain differ by a few tens of metres)
    const angle = Math.max(peak.angle, data.skyline[columnOf(data, peak.azimuth)]);
    const point = project(view, size, peak.azimuth, angle);
    if (!point) continue;
    const [x, y] = point;
    if (x < 0 || x > size.width || y < px(LABEL_ROW_TOP) || y > size.height - px(COMPASS_HEIGHT)) continue;
    if (shown.some((other) => Math.abs(other.x - x) < px(LABEL_GAP))) continue;
    const title = peak.title.length > LABEL_LENGTH ? `${peak.title.slice(0, LABEL_LENGTH - 1)}…` : peak.title;
    shown.push({ peak, x, y, label: `${title}${peak.elevation ? ` ${peak.elevation} m` : ''}` });
  }
  context.font = `bold ${px(LABEL_SIZE)}px sans-serif`;
  context.globalAlpha = aligning.value ? 0.35 : 1;
  const color = (peak: SeenPeak) => (peak.type === 'pass' ? '#d6e8ff' : 'white');
  const stem = (x: number, from: number, to: number, peak: SeenPeak) => {
    const path = new Path2D();
    path.moveTo(x, from);
    path.lineTo(x, to);
    cased(context, path, 1, 'rgba(255, 255, 255, 0.85)', 'rgba(0, 0, 0, 0.3)');
    if (selected.value?.id !== peak.id) return;
    context.beginPath();
    context.arc(x, from + px(3), px(14), 0, 2 * Math.PI);
    context.lineWidth = px(3);
    context.strokeStyle = 'white';
    context.stroke();
  };
  if (size.width > size.height) {
    const widths = shown.map(({ label }) => context.measureText(label).width);
    const rows = stackLabels(
      shown.map(({ x }, i) => ({ x, width: widths[i] })),
      LABEL_ROWS,
      px(8)
    );
    context.textAlign = 'center';
    shown.forEach(({ peak, x, y, label }, i) => {
      if (rows[i] < 0) return;
      const baseline = px(LABEL_ROW_TOP + LABEL_ROW_HEIGHT * rows[i]);
      if (y - px(4) > baseline + px(4)) stem(x, y - px(3), baseline + px(5), peak);
      text(context, label, color(peak), x, baseline);
      const [left, top, width, height] = [x - widths[i] / 2, baseline - px(LABEL_SIZE), widths[i], px(LABEL_SIZE + 6)];
      placed.push({
        peak,
        hit: (hx, hy) => hx >= left - px(6) && hx <= left + width + px(6) && hy >= top - px(6) && hy <= top + height,
      });
    });
  } else {
    // the names start together, above the highest peak in view, low enough for their length
    const highest = Math.min(...shown.map(({ y }) => y), size.height);
    const baseline = Math.max(px(220), highest - px(30));
    context.textAlign = 'left';
    for (const { peak, x, y, label } of shown) {
      const top = Math.min(baseline, y - px(12));
      stem(x, y - px(3), top, peak);
      context.save();
      context.translate(x, top - px(4));
      context.rotate(-LABEL_SLANT);
      text(context, label, color(peak));
      context.restore();
      const drawnLabel: DrawnLabel = { id: peak.id, x, top, width: context.measureText(label).width };
      const shape = { slant: LABEL_SLANT, gap: px(4), height: px(LABEL_SIZE), margin: px(6) };
      placed.push({ peak, hit: (hx, hy) => labelHit(drawnLabel, hx, hy, shape) });
    }
  }
  context.globalAlpha = 1;
}

// the directions, in a strip at the bottom: each one under the direction it names (as the camera sees it, not evenly
// spaced), the direction of the middle written under its mark
function drawCompass(context: CanvasRenderingContext2D, view: CameraFrame, size: Screen) {
  const height = px(COMPASS_HEIGHT);
  const top = size.height - height;
  context.fillStyle = 'rgba(20, 28, 36, 0.55)';
  context.fillRect(0, top, size.width, height);
  const heading = azimuthOfVector(view.forward) / RAD;
  const half = Math.atan(size.width / 2 / size.focal) / RAD;
  const xOf = (degrees: number) => size.width / 2 + size.focal * Math.tan((degrees - heading) * RAD);
  context.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  context.lineWidth = px(1);
  context.textAlign = 'center';
  context.fillStyle = 'white';
  context.beginPath();
  const marks = compassMarks(heading - half, heading + half, (size.focal * RAD) / ratio, COMPASS_GAP);
  for (const mark of marks) {
    const x = xOf(mark.degrees);
    context.moveTo(x, top);
    context.lineTo(x, top + px(mark.name ? 12 : mark.long ? 10 : 6));
    if (!mark.label) continue;
    context.font = mark.name ? `bold ${px(13)}px sans-serif` : `${px(11)}px sans-serif`;
    context.fillText(mark.label, x, top + px(mark.name ? 28 : 26));
  }
  context.stroke();
  // the middle: an orange mark, its direction under it
  const middle = size.width / 2;
  context.fillStyle = '#f93';
  context.beginPath();
  context.moveTo(middle - px(6), top);
  context.lineTo(middle + px(6), top);
  context.lineTo(middle, top + px(7));
  context.fill();
  context.font = `bold ${px(12)}px sans-serif`;
  context.fillStyle = 'white';
  context.fillText(`${Math.round(heading) % 360}°`, middle, top + px(38));
}

// the small map: the lines of the document around the position, turned with the device (up where it looks), what it
// sees in a cone, the north on the edge
function drawMiniMap(heading: number, halfField: number) {
  miniMapChanged = false;
  const canvas = miniMapElement.value;
  if (!canvas || !canvas.width) return;
  const context = canvas.getContext('2d')!;
  const size = canvas.width;
  const centre = size / 2;
  const scale = centre / MINI_MAP_RADIUS;
  context.clearRect(0, 0, size, size);
  context.fillStyle = '#eef0e4';
  context.fillRect(0, 0, size, size);
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  // east and north (m) to the canvas, turned so that the direction looked at is up
  const toCanvas = ([east, north]: [number, number]): [number, number] => [
    centre + (east * cos - north * sin) * scale,
    centre - (east * sin + north * cos) * scale,
  ];
  const cone = new Path2D();
  cone.moveTo(centre, centre);
  cone.arc(centre, centre, size, -Math.PI / 2 - halfField, -Math.PI / 2 + halfField);
  cone.closePath();
  context.fillStyle = 'rgba(0, 60, 136, 0.22)';
  context.fill(cone);
  const path = new Path2D();
  for (const line of props.lines) {
    line.forEach((point, i) => {
      const [x, y] = toCanvas(offsetMetres(props.position, point));
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    });
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.lineWidth = size / 30 + 2;
  context.strokeStyle = LINE_CASING;
  context.stroke(path);
  context.lineWidth = size / 30;
  context.strokeStyle = LINE_COLOR;
  context.stroke(path);
  context.beginPath();
  context.arc(centre, centre, size / 15, 0, 2 * Math.PI);
  context.fillStyle = 'rgba(0, 60, 136, 0.85)';
  context.fill();
  context.lineWidth = size / 45;
  context.strokeStyle = 'white';
  context.stroke();
  // the north, on the edge
  const [nx, ny] = toCanvas([0, MINI_MAP_RADIUS * 0.78]);
  context.beginPath();
  context.arc(nx, ny, size / 10, 0, 2 * Math.PI);
  context.fillStyle = '#1f2a36';
  context.fill();
  context.fillStyle = 'white';
  context.font = `bold ${size / 8}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('N', nx, ny);
  context.textBaseline = 'alphabetic';
}

// --- the hand: a drag lines up the compass, a pinch fits the field of view, a tap on a name tells of it ---

const aligning = ref(false);
// what the drag changed, written once the finger is lifted (not at each move: see the template)
const correction = ref('');
const selected = shallowRef<SeenPeak | null>(null);
const pointers = new Map<number, { x: number; y: number }>();
let pinch = 0;
let moved = 0;
let tap = false;
// what a drag lines up: the compass (across) or the tilt (up and down), by where it first goes, not both at once
let dragAxis: 'turn' | 'tilt' | null = null;
// a pinch: the finger left once the other one is lifted lines up nothing, until it is lifted too
let pinched = false;
let [dragX, dragY] = [0, 0];

// the corrections in degrees, to a tenth (a tilt is a fraction of a degree)
const degreesOf = (angle: number) =>
  formatNumber(Math.abs(angle / RAD), $language.current, { maximumFractionDigits: 1 });
function showCorrection() {
  const parts: string[] = [];
  if (degreesOf(handTurn) !== '0') {
    const side =
      handTurn < 0 ? $gettext('Compass corrected to the left:') : $gettext('Compass corrected to the right:');
    parts.push(`${side} ${degreesOf(handTurn)}°.`);
  }
  if (degreesOf(handTilt) !== '0') {
    const side = handTilt > 0 ? $gettext('Tilt corrected upwards:') : $gettext('Tilt corrected downwards:');
    parts.push(`${side} ${degreesOf(handTilt)}°.`);
  }
  correction.value = parts.length ? `${parts.join(' ')} ${$gettext('Kept while you stay around here.')}` : '';
}

function backToCompass() {
  handTurn = 0;
  handTilt = 0;
  kept = null;
  correction.value = '';
  aligning.value = false;
}

function onPointerDown(event: PointerEvent) {
  canvasElement.value!.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  tap = pointers.size === 1;
  // a second finger: a pinch, even lifted before either finger moved
  if (pointers.size > 1) pinched = true;
  moved = 0;
  pinch = 0;
  dragAxis = null;
  [dragX, dragY] = [0, 0];
}

function onPointerCancel(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinch = 0;
  tap = false;
  if (!pointers.size) pinched = false;
}

function onPointerMove(event: PointerEvent) {
  const last = pointers.get(event.pointerId);
  const canvas = canvasElement.value;
  if (!last || !canvas) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2) {
    pinched = true;
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    // spread apart: the names spread too, the field narrower
    if (pinch) {
      field = Math.max(FIELD_MIN, Math.min(FIELD_MAX, 2 * Math.atan(Math.tan(field / 2) * (pinch / distance))));
      saveField();
    }
    pinch = distance;
    moved += 10;
  } else {
    if (pinched) return;
    const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
    moved += Math.abs(dx) + Math.abs(dy);
    dragX += dx;
    dragY += dy;
    if (moved <= 5) return;
    dragAxis ??= Math.abs(dragX) >= Math.abs(dragY) ? 'turn' : 'tilt';
    const focal = currentScreen(canvas).focal;
    // dragged to the right: the names follow, the camera as if turned to the left; dragged down: as if tilted up
    if (dragAxis === 'turn') handTurn -= (dx * ratio) / focal;
    else handTilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, handTilt + (dy * ratio) / focal));
    if (!aligning.value) {
      aligning.value = true;
      selected.value = null;
    }
  }
  scheduleMiniMap();
  redraw();
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinch = 0;
  if (!pointers.size) pinched = false;
  if (moved > 5) {
    keepTurn();
    showCorrection();
    return;
  }
  if (!tap || pointers.size) return;
  const rect = canvasElement.value!.getBoundingClientRect();
  const [x, y] = [(event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio];
  const hit = placed.find((label) => label.hit(x, y));
  selected.value = hit ? hit.peak : null;
}

watch([aligning, selected], redraw);

// what the sheet of a name tells: how far, how much higher than the eye, in which direction
const facts = computed(() => {
  const peak = selected.value;
  if (!peak) return null;
  const lang = $language.current;
  const { value, unit } = formatLength(peak.distance, lang);
  const above = peak.elevation !== null && skyline.value ? Math.round(peak.elevation - skyline.value.eye) : null;
  const degrees = peak.azimuth / RAD;
  return {
    distance: `${value} ${unit}`,
    above: above === null ? '' : `${above > 0 ? '+' : above < 0 ? '−' : ''}${Math.abs(above)} m`,
    direction: `${compassName(degrees)} ${Math.round(degrees) % 360}°`,
  };
});

// --- what is said at the top ---

const message = computed<{ text: string; error?: boolean } | null>(() => {
  if (failed.value) return { text: $gettext('The terrain around you could not be read'), error: true };
  if (sensorFailed.value) return { text: sensorFailed.value, error: true };
  if (cameraFailed.value) return { text: cameraFailed.value, error: true };
  if (namesFailed.value) return { text: $gettext('The names of the summits could not be loaded'), error: true };
  if (!sensed.value && !loading.value) return { text: $gettext('Waiting for the orientation of the device') };
  return null;
});

let observer: ResizeObserver | null = null;
const onScreenTurn = () => redraw();
onMounted(() => {
  // lined up by hand around here before
  if (kept && distanceTo(kept.position, props.position) < KEPT_DISTANCE) {
    handTurn = kept.turn;
    handTilt = kept.tilt;
    showCorrection();
  }
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(canvasElement.value!);
  screen.orientation?.addEventListener('change', onScreenTurn);
  void startCamera();
  void startSensors();
  void load(props.position);
});

onBeforeUnmount(() => {
  closed = true;
  request++;
  observer?.disconnect();
  screen.orientation?.removeEventListener('change', onScreenTurn);
  window.removeEventListener('deviceorientationabsolute', onAbsolute);
  window.removeEventListener('deviceorientation', onOrientation);
  clearTimeout(sensorTimer);
  if (frame) cancelAnimationFrame(frame);
  stream?.getTracks().forEach((track) => track.stop());
});
</script>

<style scoped>
.camera-view {
  --camera-surface: rgba(20, 28, 36, 0.78);

  position: absolute;
  inset: 0;
  z-index: 20;
  overflow: hidden;
  background: black;
  color: white;
  touch-action: none;
  user-select: none;
}

.camera-view-video,
.camera-view-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.camera-view-video {
  object-fit: cover;
}

.camera-view-message,
.camera-view-chip {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 0.75rem);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100% - 2rem);
  margin: 0;
  padding: 0.35rem 0.8rem;
  border-radius: 1rem;
  background: rgba(20, 28, 36, 0.6);
  color: white;
  font-size: 0.8rem;
  font-weight: 600;
  text-align: center;
}

.camera-view-message--error {
  background: rgba(160, 20, 20, 0.85);
}

/* under the message, when there is one */
.camera-view-message ~ .camera-view-chip {
  top: calc(env(safe-area-inset-top) + 3rem);
}

.camera-view-chip {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2rem;
  border: 0;
  cursor: pointer;
}

.camera-view-loading {
  position: absolute;
  top: 36%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  width: min(20rem, calc(100% - 4rem));
  padding: 1.1rem;
  border-radius: 12px;
  background: var(--camera-surface);
  text-align: center;
}

.camera-view-loading-title {
  font-weight: 700;
}

.camera-view-loading-hint {
  color: #c9d3dd;
  font-size: 0.85rem;
}

.camera-view-progress {
  width: 100%;
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.2);

  span {
    display: block;
    height: 100%;
    background: #f93;
    transform-origin: left;
    transition: transform 0.2s;
  }
}

.camera-view-card {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 0.75rem);
  right: 0.75rem;
  left: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  max-width: 26rem;
  margin: 0 auto;
  padding: 0.8rem 0.9rem;
  border-radius: 12px;
  background: rgba(20, 28, 36, 0.85);
}

.camera-view-card-title {
  font-weight: 700;
}

.camera-view-card-text {
  color: #c9d3dd;
  font-size: 0.85rem;
}

.camera-view-align-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* the small map: a round button above the strip of the directions, its badge says it goes back to the map */
.camera-view-map {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom) + 58px);
  left: 12px;
  width: 92px;
  height: 92px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;

  @media (orientation: landscape) {
    bottom: calc(env(safe-area-inset-bottom) + 52px);
    width: 76px;
    height: 76px;
  }
}

.camera-view-map-canvas {
  width: 100%;
  height: 100%;
  border: 3px solid white;
  border-radius: 50%;
  box-sizing: border-box;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
}

.camera-view-map-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 2px solid white;
  border-radius: 50%;
  box-sizing: border-box;
  background: rgba(0, 60, 136, 0.85);
  color: white;
  font-size: 0.8rem;
}

.camera-view-sheet {
  position: absolute;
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
}

.camera-view-sheet-head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.camera-view-sheet-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--c2c-white-ter);
}

.camera-view-sheet-title {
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

.camera-view-sheet-close {
  width: 2.75rem;
  height: 2.75rem;
  margin: -0.5rem -0.6rem 0 0;
  border: 0;
  background: none;
  color: inherit;
  font-size: 1.1rem;
  cursor: pointer;
}

.camera-view-sheet-facts {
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

.camera-view-sheet-buttons {
  display: flex;
  gap: 0.6rem;

  .button {
    flex: 1;
  }
}
</style>
