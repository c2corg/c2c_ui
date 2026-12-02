<template>
  <!-- over the whole screen; in the panorama, not on the body: the map in full screen shows only what is in it -->
  <div class="panorama-camera" @click.stop @wheel.stop.prevent>
    <video ref="videoElement" class="panorama-camera-video" autoplay muted playsinline />
    <canvas
      ref="canvasElement"
      class="panorama-camera-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
    />

    <p v-if="message" class="panorama-camera-status" :class="{ 'panorama-camera-status--error': message.error }">
      <fa-icon v-if="message.busy" icon="circle-notch" spin />
      <span>{{ message.text }}</span>
    </p>
    <p v-else-if="hintShown" class="panorama-camera-status">
      {{ $gettext('Drag to line the white line up with the ridges, pinch to fit their width') }}
    </p>

    <div class="ol-control panorama-camera-close" :title="$gettext('Close')">
      <button type="button" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>
    <!-- lined up by hand: back to the compass -->
    <div v-if="aligned" class="ol-control panorama-camera-reset" :title="$gettext('Back to the compass')">
      <button type="button" :aria-label="$gettext('Back to the compass')" @click="resetAlignment">
        <fa-icon icon="compass" />
      </button>
    </div>
    <p v-if="heading !== null" class="panorama-camera-heading">{{ heading }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { columnOf, type Panorama, type SeenPeak } from './panorama';
import {
  askOrientationPermission,
  azimuthOfVector,
  cameraFrame,
  compassOffset,
  type CameraFrame,
  focalLength,
  orientationQuaternion,
  project,
  type Quaternion,
  type Screen,
  smoothAngle,
  smoothQuaternion,
} from './panorama-camera';
import { type DrawnLabel, labelHit } from './panorama-draw';

import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{
  /** The panorama from the position of the device, null while it is computed */
  panorama: Panorama | null;
  seen: SeenPeak[];
  loading: boolean;
  /** What went wrong before the panorama: the position, the terrain */
  error?: string;
}>();
const emit = defineEmits<{ close: []; open: [id: number] }>();

const { $gettext } = useGlobalProperties();

const RAD = Math.PI / 180;
// the field of view of the main camera of a phone along the long side of its picture (a lens of 26 mm in 24 × 36):
// fitted by a pinch, kept on the device
const FIELD = 67 * RAD;
const [FIELD_MIN, FIELD_MAX] = [20 * RAD, 120 * RAD];
const FIELD_KEY = 'panorama-camera-field';
// the sensors: each new orientation this much of the way from the last one (shake and noise smoothed); the compass of
// iOS, slower (it jumps by a few degrees)
const SMOOTHING = 0.3;
const COMPASS_SMOOTHING = 0.05;
// no orientation after this (ms): no sensor
const SENSOR_WAIT = 2_000;
// a peak named every so many pixels (CSS) at most; names this long at most
const LABEL_GAP = 22;
const LABEL_LENGTH = 28;
const LABEL_SLANT = 60 * RAD;
const LABEL_SIZE = 14;
// the skyline: a point every so many radians
const SKYLINE_STEP = 0.2 * RAD;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const videoElement = ref<HTMLVideoElement>();
const canvasElement = ref<HTMLCanvasElement>();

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
    video.onresize = scheduleDraw;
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
const handTurn = ref(0);
const aligned = computed(() => Math.abs(handTurn.value) > 0.2 * RAD);
const sensorFailed = ref('');
const sensed = ref(false);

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

// the azimuth of the middle of the screen, written at the top
const heading = ref<string | null>(null);

// --- the drawing ---

let ratio = 1;
let frame = 0;
let placed: DrawnLabel[] = [];
const scheduleDraw = () => {
  frame ||= requestAnimationFrame(draw);
};
const px = (n: number) => n * ratio;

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
  const canvas = canvasElement.value;
  if (!canvas) return;
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  scheduleDraw();
}

function draw() {
  frame = 0;
  const canvas = canvasElement.value;
  if (!canvas || !canvas.width) return;
  const context = canvas.getContext('2d')!;
  context.clearRect(0, 0, canvas.width, canvas.height);
  placed = [];
  if (!rotation) {
    heading.value = null;
    return;
  }
  const view = cameraFrame(rotation, screenAngle(), (compass === 'ios' ? (compassTurn ?? 0) : 0) + handTurn.value);
  const screenSize = currentScreen(canvas);
  const azimuth = azimuthOfVector(view.forward) / RAD;
  heading.value = `${COMPASS[Math.round(azimuth / 45) % 8]} ${Math.round(azimuth) % 360}°`;
  if (!props.panorama) return;
  drawSkyline(context, props.panorama, view, screenSize);
  drawPeaks(context, props.panorama, view, screenSize);
}

function line(context: CanvasRenderingContext2D, draw: () => void, width: number, color: string) {
  context.beginPath();
  draw();
  context.lineWidth = px(width + 2);
  context.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  context.stroke();
  context.lineWidth = px(width);
  context.strokeStyle = color;
  context.stroke();
}

// the skyline computed, across the whole screen: what the hand lines up with the ridges
function drawSkyline(context: CanvasRenderingContext2D, data: Panorama, view: CameraFrame, size: Screen) {
  const middle = azimuthOfVector(view.forward);
  const half = Math.atan(Math.hypot(size.width, size.height) / 2 / size.focal) + 2 * SKYLINE_STEP;
  context.lineJoin = 'round';
  line(
    context,
    () => {
      let open = false;
      for (let a = middle - half; a <= middle + half; a += SKYLINE_STEP) {
        const azimuth = (a + 2 * Math.PI) % (2 * Math.PI);
        const point = project(view, size, azimuth, data.skyline[columnOf(data, azimuth)]);
        if (!point) {
          open = false;
          continue;
        }
        if (open) context.lineTo(...point);
        else context.moveTo(...point);
        open = true;
      }
    },
    1.5,
    'rgba(255, 255, 255, 0.85)'
  );
}

function text(context: CanvasRenderingContext2D, value: string, color: string) {
  context.lineWidth = px(3);
  context.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  context.strokeText(value, 0, 0);
  context.fillStyle = color;
  context.fillText(value, 0, 0);
}

// the names: the summits first, the highest first, one every LABEL_GAP; slanted, over a line down to the peak
function drawPeaks(context: CanvasRenderingContext2D, data: Panorama, view: CameraFrame, size: Screen) {
  const ordered = [...props.seen].sort(
    (a, b) => Number(a.type !== 'summit') - Number(b.type !== 'summit') || (b.elevation ?? 0) - (a.elevation ?? 0)
  );
  const shown: { peak: SeenPeak; x: number; y: number }[] = [];
  for (const peak of ordered) {
    // on the skyline when it is a little above it (its elevation and the terrain differ by a few tens of metres)
    const angle = Math.max(peak.angle, data.skyline[columnOf(data, peak.azimuth)]);
    const point = project(view, size, peak.azimuth, angle);
    if (!point) continue;
    const [x, y] = point;
    if (x < 0 || x > size.width || y < px(60) || y > size.height) continue;
    if (shown.some((other) => Math.abs(other.x - x) < px(LABEL_GAP))) continue;
    shown.push({ peak, x, y });
  }
  // the names start together, above the highest peak in view, low enough for their length
  const highest = Math.min(...shown.map(({ y }) => y), size.height);
  const baseline = Math.max(px(220), highest - px(30));
  context.font = `bold ${px(LABEL_SIZE)}px sans-serif`;
  context.textAlign = 'left';
  for (const { peak, x, y } of shown) {
    const top = Math.min(baseline, y - px(12));
    line(
      context,
      () => {
        context.moveTo(x, y - px(3));
        context.lineTo(x, top);
      },
      1,
      'rgba(255, 255, 255, 0.8)'
    );
    context.save();
    context.translate(x, top - px(4));
    context.rotate(-LABEL_SLANT);
    const title = peak.title.length > LABEL_LENGTH ? `${peak.title.slice(0, LABEL_LENGTH - 1)}…` : peak.title;
    const label = `${title}${peak.elevation ? ` ${peak.elevation} m` : ''}`;
    text(context, label, peak.type === 'summit' ? 'white' : '#cfe3ff');
    context.restore();
    placed.push({ id: peak.id, x, top, width: context.measureText(label).width });
  }
}

// --- the hand: a drag turns the view (lines up the compass), a pinch fits the field of view ---

const pointers = new Map<number, { x: number; y: number }>();
let pinch = 0;
let moved = 0;
let tap = false;
const hintShown = ref(true);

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

function onPointerMove(event: PointerEvent) {
  const last = pointers.get(event.pointerId);
  const canvas = canvasElement.value;
  if (!last || !canvas) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2) {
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
    const dx = event.clientX - last.x;
    moved += Math.abs(dx) + Math.abs(event.clientY - last.y);
    // dragged to the right: the names follow, the camera as if turned to the left
    handTurn.value -= (dx * ratio) / currentScreen(canvas).focal;
  }
  if (moved > 5) hintShown.value = false;
  scheduleDraw();
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
  pinch = 0;
  if (!tap || moved > 5 || pointers.size) return;
  const rect = canvasElement.value!.getBoundingClientRect();
  const [x, y] = [(event.clientX - rect.left) * ratio, (event.clientY - rect.top) * ratio];
  const hit = placed.find((label) =>
    labelHit(label, x, y, { slant: LABEL_SLANT, gap: px(4), height: px(LABEL_SIZE), margin: px(6) })
  );
  if (hit) emit('open', hit.id);
}

function resetAlignment() {
  handTurn.value = 0;
  field = FIELD;
  saveField();
  scheduleDraw();
}

// --- what is said at the top ---

const message = computed<{ text: string; error?: boolean; busy?: boolean } | null>(() => {
  if (props.error) return { text: props.error, error: true };
  if (sensorFailed.value) return { text: sensorFailed.value, error: true };
  if (props.loading) return { text: $gettext('Computing the panorama'), busy: true };
  if (cameraFailed.value) return { text: cameraFailed.value, error: true };
  if (!sensed.value) return { text: $gettext('Waiting for the orientation of the device'), busy: true };
  return null;
});

let observer: ResizeObserver | null = null;
const onScreenTurn = () => scheduleDraw();
onMounted(() => {
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(canvasElement.value!);
  screen.orientation?.addEventListener('change', onScreenTurn);
  void startCamera();
  void startSensors();
});

onBeforeUnmount(() => {
  closed = true;
  observer?.disconnect();
  screen.orientation?.removeEventListener('change', onScreenTurn);
  window.removeEventListener('deviceorientationabsolute', onAbsolute);
  window.removeEventListener('deviceorientation', onOrientation);
  clearTimeout(sensorTimer);
  if (frame) cancelAnimationFrame(frame);
  stream?.getTracks().forEach((track) => track.stop());
});

// a new panorama or new names: drawn at once, not at the next move of the device
watch(() => [props.panorama, props.seen], scheduleDraw);
</script>

<style scoped>
.panorama-camera {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: black;
  touch-action: none;
  user-select: none;
}

.panorama-camera-video,
.panorama-camera-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.panorama-camera-video {
  object-fit: cover;
}

.panorama-camera-status {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 0.5em);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.5em;
  width: max-content;
  max-width: calc(100% - 7em);
  margin: 0;
  padding: 0.3em 0.8em;
  border-radius: 1em;
  background: rgba(0, 0, 0, 0.6);
  color: white;
  font-size: 0.85rem;
  text-align: center;
}

.panorama-camera-status--error {
  background: rgba(160, 20, 20, 0.85);
}

.panorama-camera-close {
  top: calc(env(safe-area-inset-top) + 0.5em);
  right: 0.5em;
}

.panorama-camera-reset {
  top: calc(env(safe-area-inset-top) + 1em + var(--map-button-size));
  right: 0.5em;
}

.panorama-camera .ol-control button {
  display: flex;
  align-items: center;
  justify-content: center;
}

.panorama-camera-heading {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom) + 1em);
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.2em 0.7em;
  border-radius: 1em;
  background: rgba(0, 0, 0, 0.55);
  color: white;
  font-weight: bold;
  font-variant-numeric: tabular-nums;
}
</style>
