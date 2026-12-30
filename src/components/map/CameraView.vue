<template>
  <!-- over the map (C2cMap.vue, in full screen or over the whole window): the camera, and over it what is drawn of the
       terrain seen from the position followed. Everything that moves with the device is drawn on the canvases, never
       in the page: a text of the page changed at each move restyles the whole page (its :has() selectors) -->
  <!-- (in the drawing: the terrain shaded in place of the picture, the rest over it alike) -->
  <div
    ref="rootElement"
    class="camera-view"
    :class="drawing && `camera-view--${theme}`"
    @click.stop
    @wheel.stop.prevent
  >
    <!-- the picture of the camera, turned with the device by the browser, always as the screen -->
    <!-- never in a small window (Chrome on Android puts a video playing in full screen in one when the home screen is
         shown, the page still visible): closed instead, the camera with it -->
    <video
      v-show="!drawing"
      ref="videoElement"
      class="camera-view-video"
      autoplay
      muted
      playsinline
      disablepictureinpicture
      @enterpictureinpicture="$emit('close')"
    />
    <!-- the rest, turned a quarter when the device is held sideways on a screen that did not turn -->
    <div class="camera-view-layer" :class="{ 'camera-view-layer--turned': turn }" :style="layerStyle">
      <!-- the drawing: the terrain (another canvas when the graphics card gives up, see drawTerrain) -->
      <canvas
        v-if="drawnOnce"
        v-show="drawing && sheetShown"
        :key="software ? 'software' : 'webgl'"
        ref="terrainElement"
        class="camera-view-terrain"
        @webglcontextlost="software = true"
      />
      <canvas
        ref="canvasElement"
        class="camera-view-canvas"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
      />

      <!-- how to line up the white line with the ridges: by itself the first time, then with its button -->
      <camera-help v-if="helpShown" />

      <!-- what went wrong -->
      <p v-if="message" class="camera-view-message" :class="{ 'camera-view-message--error': message.error }">
        {{ message.text }}
      </p>

      <!-- the terrain read: the camera, the compass and the small map are there meanwhile -->
      <div v-if="loading" class="camera-view-loading" role="status">
        <fa-icon icon="circle-notch" spin size="lg" />
        <span class="camera-view-loading-title">{{ $gettext('Reading the terrain around you') }}</span>
        <span class="camera-view-progress"><span :style="{ transform: `scaleX(${progress})` }" /></span>
        <span class="camera-view-loading-hint">{{ $gettext('The names come next.') }}</span>
      </div>

      <!-- the same drawing again, until the view is lined up -->
      <button
        v-if="helpReady && !helpShown && !adjusted && !drawing"
        type="button"
        class="camera-view-help"
        :title="$gettext('Line up the white line with the ridges')"
        :aria-label="$gettext('Line up the white line with the ridges')"
        @click="openHelp"
      >
        <fa-icon icon="question" />
      </button>

      <!-- closed: back to the map -->
      <button
        type="button"
        class="camera-view-close"
        :title="$gettext('Close', 'Map controls')"
        :aria-label="$gettext('Close', 'Map controls')"
        @click="$emit('close')"
      >
        <fa-icon icon="xmark" />
      </button>

      <!-- the drawing of the terrain in place of the camera, and back: under the button to close -->
      <button
        type="button"
        class="camera-view-switch"
        :title="drawing ? $gettext('Show the camera') : $gettext('Show the drawing of the terrain')"
        :aria-label="drawing ? $gettext('Show the camera') : $gettext('Show the drawing of the terrain')"
        @click="switchView"
      >
        <fa-icon :icon="drawing ? 'camera' : 'mountain'" />
      </button>

      <!-- the drawing turned by hand: back to where the device looks -->
      <button
        v-if="drawing && lookingAround && sensed"
        type="button"
        class="camera-view-recentre"
        :title="$gettext('Follow the device again')"
        :aria-label="$gettext('Follow the device again')"
        @click="followDevice"
      >
        <fa-icon icon="location-crosshairs" />
      </button>

      <!-- the map, small, turned with the device: a compass, and the way back to the map -->
      <button type="button" class="camera-view-map" :aria-label="$gettext('Back to the map')" @click="$emit('close')">
        <canvas ref="miniMapElement" class="camera-view-map-canvas" />
        <span class="camera-view-map-badge" aria-hidden="true"><fa-icon icon="map" /></span>
      </button>

      <!-- the waypoints of the route marked, or not: above the strip of the directions, on the right -->
      <button
        v-if="routePeaks.length && skyline"
        type="button"
        class="camera-view-waypoints"
        :class="{ 'camera-view-waypoints--on': showWaypoints }"
        :aria-pressed="showWaypoints"
        :aria-label="$gettext('The waypoints of the route')"
        :title="$gettext('The waypoints of the route')"
        @click="showWaypoints = !showWaypoints"
      >
        <fa-icon icon="route" />
      </button>

      <!-- the telephoto lens, its zoom not known yet (the browser does not tell it): for a while, the way to fit its
           field; a tap opens the drawing of the gestures, the pinch that fits it among them -->
      <button
        v-if="teleHint && !aligning && !helpShown && !drawing"
        type="button"
        class="camera-view-hint"
        @click="fitTele"
      >
        <fa-icon icon="search" />
        <span>{{ $gettext('Zoom of this lens unknown. Names too close or too far apart? Tap, then pinch.') }}</span>
      </button>

      <!-- the zooms the device has (none: no buttons), between the small map and the button of the waypoints; not over
           the drawing of the gestures, nor in the drawing of the terrain, which a pinch zooms -->
      <div
        v-if="stopButtons.length && !helpShown && !drawing"
        class="camera-view-zoom"
        role="group"
        :aria-label="$gettext('Zoom')"
      >
        <button
          v-for="stop in stopButtons"
          :key="stop.index"
          type="button"
          class="camera-view-zoom-stop"
          :class="{ 'camera-view-zoom-stop--on': stop.pressed }"
          :aria-pressed="stop.pressed"
          @click="pickStop(stop.index)"
        >
          {{ stop.text }}
        </button>
      </div>

      <!-- a name tapped -->
      <peak-sheet
        v-if="selected"
        :peak="selected"
        :eye="skyline?.eye ?? null"
        from-device
        @close="selected = null"
        @show="$emit('show', $event)"
        @open="$emit('open', $event)"
      />
    </div>
  </div>
</template>

<script lang="ts">
// the compass lined up by hand, where it was: kept for the next openings around there (the error of a compass
// depends on the place: a rock, a pylon). Out of the setup, which runs again at each opening
let kept: { position: [number, number]; turn: number; tilt: number } | null = null;
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import CameraHelp from './CameraHelp.vue';
import PeakSheet from './PeakSheet.vue';
import { lensZoom, telephotoLens, zoomedField, zoomRange, zoomStops, type ZoomStop } from './camera-zoom';
import { columnOf, type Peak, type SeenPeak, type SeenTrack, type Skyline } from './panorama';
import {
  askOrientationPermission,
  azimuthOfVector,
  azimuthSpan,
  cameraFrame,
  type CameraFrame,
  compassMarks,
  compassOffset,
  densifyLines,
  elevationOfVector,
  focalLength,
  levelFrame,
  northOffset,
  offsetMetres,
  orientationQuaternion,
  project,
  projectAll,
  type Quaternion,
  type Screen,
  smoothAngle,
  followAmount,
  smoothQuaternion,
  spreadBadges,
  stackLabels,
  tiltFrame,
  type Vector,
  wayOut,
} from './panorama-camera';
import { requestSeenPeaks, requestSeenTrack, requestSkyline, requestTerrainSheet } from './panorama-client';
import { type CameraTerrain, crestAlpha, type DrawnLabel, labelHit } from './panorama-draw';
import { fetchPeaks, peakOf, type Waypoint } from './panorama-peaks';
import { type TerrainRenderer, terrainRenderer, type TerrainSheet } from './panorama-shade';

import { useEscapeLayer } from '@/js/composables/escape-layer';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { nativeFullscreenElement, onFullscreenChange } from '@/js/fullscreen';
import { formatLength, formatNumber } from '@/js/length-format';
import { useAppSettingsStore } from '@/stores/app-settings';

const props = defineProps<{
  /** The position followed, [lon, lat] */
  position: [number, number];
  /** The lines of the route or of the outing, [lon, lat]: drawn on the terrain */
  lines: [number, number][][];
  /** The waypoints of the document of the map (those of a route): marked on the terrain, wherever they are */
  waypoints?: Waypoint[];
}>();
const emit = defineEmits<{ close: []; show: [lonLat: [number, number]]; open: [id: number] }>();

const { $gettext, $language } = useGlobalProperties();
const appSettings = useAppSettingsStore();

const RAD = Math.PI / 180;
// the field of view of the main camera of a phone along the long side of its picture (as measured on a phone in the
// field, under the 67° of a lens of 26 mm in 24 × 36: the picture cropped): fitted by a pinch, kept on the device
const FIELD = 62 * RAD;
// the zoom of a telephoto lens until a pinch fits its field (iPhones have 2×, 3× or 5×)
const TELE_GUESS = 3;
const [FIELD_MIN, FIELD_MAX] = [20 * RAD, 120 * RAD];
// that of a telephoto lens goes narrower (14° for a lens of 5×)
const TELE_FIELD_MIN = 8 * RAD;
const FIELD_KEY = 'camera-view-field';
// that of the telephoto lens, its zoom unknown: first taken for a lens of 3×, then fitted by a pinch on it
const TELE_FIELD_KEY = 'camera-view-field-tele';
// the sensors: each new orientation this much of the way from the last one (shake and noise smoothed), all of it once
// it is FAST away (turned quickly: no lag behind the camera); the compass, slower (it jumps by a few degrees)
const SMOOTHING = 0.3;
const FAST = 3 * RAD;
// close enough to the last reading: no longer drawn again for it
const SETTLED = 0.01 * RAD;
const COMPASS_SMOOTHING = 0.05;
// no orientation after this (ms): no sensor
const SENSOR_WAIT = 2_000;
// the terrain read again once the device moved this far (m) from where it was read
const RELOAD_DISTANCE = 500;
// the tilt lined up by hand: this much at most (radians), more is no error of the sensors
const MAX_TILT = 10 * RAD;
// a drag across drifts a little up or down: it tilts nothing until this far up or down (CSS pixels), and either this
// much of the way across or, on a long drag, that far
const TILT_START = 10;
const TILT_SLOPE = 0.4;
const TILT_FAR = 40;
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
// the waypoints of the route: orange; their badge so high (CSS pixels), its name this long at most (shorter on the
// sides); the badges on the sides under the messages at the top, clear of the small map (on the left) and of the
// button of the waypoints (on the right) from the bottom
const WAYPOINT_COLOR = '#f93';
const WAYPOINT_DISTANCE_COLOR = '#ffc58f';
const WAYPOINT_HEIGHT = 20;
const WAYPOINT_LENGTH = 14;
const WAYPOINT_SIDE_LENGTH = 10;
// (on the right, under the button of the drawing too)
const WAYPOINT_LEFT_TOP = 96;
const WAYPOINT_RIGHT_TOP = 122;
const WAYPOINT_TEXT = 11;
const WAYPOINT_LEFT_CLEAR = 160;
const WAYPOINT_RIGHT_CLEAR = 112;
const WAYPOINTS_KEY = 'camera-view-waypoints';
// the drawing of the gestures: shown by itself until seen once on the device; hidden once the camera turned this far
const HELP_KEY = 'camera-view-help';
const HELP_TURN = 90 * RAD;

// the colours of the lines and of the names: white over the picture of the camera and the dark drawing, dark over the
// light one (as those of the panorama)
type Ink = Record<'line' | 'casing' | 'text' | 'pass' | 'halo', string> & { ridges: string };
const WHITE_INK: Ink = {
  ridges: '255, 255, 255',
  line: 'rgba(255, 255, 255, 0.85)',
  casing: 'rgba(0, 0, 0, 0.35)',
  text: 'white',
  pass: '#d6e8ff',
  halo: 'rgba(0, 0, 0, 0.7)',
};
const DARK_INK: Ink = {
  ridges: '40, 40, 40',
  line: 'rgba(40, 40, 40, 0.85)',
  casing: 'rgba(255, 255, 255, 0.5)',
  text: '#222',
  pass: '#1d4f91',
  halo: 'rgba(255, 255, 255, 0.9)',
};
// the drawing looked around by hand: this far up or down at most (radians)
const MAX_LOOK = 80 * RAD;

const videoElement = ref<HTMLVideoElement>();
const rootElement = ref<HTMLDivElement>();
const canvasElement = ref<HTMLCanvasElement>();
const miniMapElement = ref<HTMLCanvasElement>();
const terrainElement = ref<HTMLCanvasElement>();

// the drawing of the terrain in place of the picture of the camera (see "the drawing of the terrain" below)
const drawing = ref(false);
// its canvas: made at the first drawing, then kept (a browser only keeps a few WebGL contexts)
const drawnOnce = ref(false);
// its field, zoomed by a pinch: never kept, those of the lenses are not touched
let drawingField = FIELD;

// the field kept for a lens, if any
function readField(key: string, min: number): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return value >= min && value <= FIELD_MAX ? value : null;
  } catch {
    return null;
  }
}
// the field of each lens without zoom: the main camera, the telephoto lens
let field = readField(FIELD_KEY, FIELD_MIN) ?? FIELD;
let teleField = readField(TELE_FIELD_KEY, TELE_FIELD_MIN);
// the zoom of the telephoto lens, written on its button: null until its field is fitted
const teleZoom = ref(teleField && lensZoom(field, teleField));
function saveField() {
  teleZoom.value = teleField && lensZoom(field, teleField);
  try {
    if (onTele()) localStorage.setItem(TELE_FIELD_KEY, String(teleField));
    else localStorage.setItem(FIELD_KEY, String(field));
  } catch {
    // not kept: the default next time
  }
}
// the field of the picture now: that of the lens, zoomed
function currentField(): number {
  if (drawing.value) return drawingField;
  return onTele() ? (teleField ?? zoomedField(field, TELE_GUESS)) : zoomedField(field, zoom);
}

const distanceTo = (a: [number, number], b: [number, number]) => Math.hypot(...offsetMetres(a, b));

// --- the camera ---

const cameraFailed = ref('');
let stream: MediaStream | null = null;
let closed = false;
// the camera opened last: one opened before it, answered after it, is let go
let opening = 0;

// --- the zoom: the buttons of the zooms the device has (camera-zoom.ts), the one pressed ---

const stops = shallowRef<ZoomStop[]>([]);
const stopIndex = ref(0);
// the zoom of the track of the main camera, as the browser set it (it may round it)
let zoom = 1;
// the main camera, as the browser chose it at the opening: the same one asked for when back from the telephoto lens
let mainDevice: string | undefined;
// the track of the camera (the stream has no other: no sound)
const videoTrack = () => stream?.getTracks()[0];
const onTele = () => stops.value[stopIndex.value]?.kind === 'tele';

const stopButtons = computed(() =>
  stops.value.map((stop, index) => ({
    index,
    pressed: index === stopIndex.value,
    text:
      stop.kind === 'zoom'
        ? `${formatNumber(stop.zoom, $language.current)}×`
        : teleZoom.value
          ? `${formatNumber(teleZoom.value, $language.current, { maximumFractionDigits: 1 })}×`
          : $gettext('Tele', 'Camera lens'),
  }))
);

// the hint of the telephoto lens not fitted yet: shown at each opening of it until a pinch fits it
const TELE_HINT_TIME = 6_000;
const teleHint = ref(false);
let teleHintTimer = 0;
function showTeleHint(shown: boolean) {
  clearTimeout(teleHintTimer);
  teleHint.value = shown;
  if (shown) teleHintTimer = window.setTimeout(() => (teleHint.value = false), TELE_HINT_TIME);
}
function fitTele() {
  showTeleHint(false);
  openHelp();
}

// the button tapped last: what a tap before it still waits for is dropped, even a tap on the same button
let picking = 0;
async function pickStop(index: number) {
  const stop = stops.value[index];
  if (!stop || index === stopIndex.value) return;
  const wasTele = onTele();
  stopIndex.value = index;
  await openStop(stop, wasTele);
}

// the zoom or the lens of a button; `reopen`: the main camera is not the one open
async function openStop(stop: ZoomStop, reopen: boolean) {
  showTeleHint(false);
  const picked = ++picking;
  const dropped = () => closed || picked !== picking;
  if (stop.kind === 'tele') {
    zoom = 1;
    await startCamera(stop.deviceId);
    if (dropped()) return;
    // once the lens is open
    showTeleHint(!!stream && !teleField);
  } else {
    // back from the telephoto lens or from the drawing: the main camera opened again
    if (reopen) await startCamera();
    if (dropped()) return;
    await setZoom(stop.zoom);
    if (dropped()) return;
    pressAppliedZoom();
  }
  scheduleMiniMap();
  redraw();
}

// the button of the zoom the camera really has (the one asked for may be refused): the nearest
function pressAppliedZoom() {
  const away = (stop: ZoomStop) => (stop.kind === 'zoom' ? Math.abs(stop.zoom - zoom) : Infinity);
  stopIndex.value = stops.value.reduce((best, stop, i, all) => (away(stop) < away(all[best]) ? i : best), 0);
}

async function setZoom(value: number) {
  const track = videoTrack();
  if (!track || !zoomRange(track)) {
    zoom = 1;
    return;
  }
  try {
    await track.applyConstraints({ advanced: [{ zoom: value }] } as unknown as Parameters<
      MediaStreamTrack['applyConstraints']
    >[0]);
    zoom = (track.getSettings() as { zoom?: number }).zoom ?? value;
  } catch {
    // refused: as it was
    zoom = (track.getSettings() as { zoom?: number }).zoom ?? 1;
  }
}

// the buttons, from what the browser tells of the camera opened (the names of the cameras: once it is allowed)
async function readStops() {
  const opened = opening;
  const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
  // closed, or the camera let go for the drawing meanwhile: read at its next opening
  if (closed || opened !== opening) return;
  mainDevice = videoTrack()?.getSettings?.().deviceId;
  stops.value = zoomStops(zoomRange(videoTrack()), telephotoLens(devices ?? []));
  // the zoom of the button pressed (the least of the camera may be over 1×)
  const first = stops.value[0];
  if (first?.kind !== 'zoom') return;
  await setZoom(first.zoom);
  redraw();
}

function letCameraGo() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

async function startCamera(deviceId?: string) {
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraFailed.value = $gettext('This browser cannot use the camera.');
    return;
  }
  const opened = ++opening;
  // another lens: the one open let go first (some phones open one camera at a time)
  letCameraGo();
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: 'environment' }, ...(mainDevice && { deviceId: { ideal: mainDevice } }) }),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
    // closed meanwhile, or another lens asked for meanwhile
    if (closed || opened !== opening) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = media;
    const video = videoElement.value!;
    video.srcObject = media;
    video.onresize = redraw;
    await video.play().catch((error: Error) => {
      // closed meanwhile (the play aborted), or another lens asked for: nothing to say
      if (closed || opened !== opening) return;
      throw error;
    });
    if (closed || opened !== opening) return;
    // a lens that failed before this one: no longer said
    cameraFailed.value = '';
    if (!stops.value.length) await readStops();
  } catch (error) {
    if (opened !== opening) return;
    // the stream opened but not played: let go
    letCameraGo();
    if (videoElement.value) videoElement.value.srcObject = null;
    cameraFailed.value =
      (error as Error).name === 'NotAllowedError'
        ? $gettext('Camera refused. Allow it in the settings of the browser, then try again.')
        : $gettext('The camera could not be started.');
  }
}

// --- the orientation ---

// smoothed, in the earth frame (alpha towards the north or not, by the source); the last reading, which the smoothed
// one goes on towards at each frame (Chrome sends no event while the device is still: it would stop short of it)
let rotation: Quaternion | null = null;
let rotationRead: Quaternion | null = null;
// the turn that brings an orientation relative to where the device was at the start on the compass, smoothed, and the
// last reading of it; that of the hand of the user, over the compass
let compassTurn: number | null = null;
let compassRead: number | null = null;
let handTurn = 0;
// lined up by hand since the view is open: the compass no longer followed. Its error changes by several degrees as the
// device turns, and would undo what was lined up; the gyroscope alone comes back to where it was
let held = false;
// the tilt lined up by hand, up (radians): the height of the eye a little off, the lens a little off the axis
let handTilt = 0;
const sensorFailed = ref('');
const sensed = ref(false);

function keepTurn() {
  kept = { position: props.position, turn: handTurn, tilt: handTilt };
}

type OrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

const readingOf = ({ alpha, beta, gamma }: OrientationEvent): Quaternion | null =>
  alpha === null || beta === null || gamma === null ? null : orientationQuaternion(alpha, beta, gamma);

function orient(read: Quaternion) {
  rotationRead = read;
  rotation = smoothQuaternion(rotation, rotationRead, followAmount(rotation, rotationRead, SMOOTHING, FAST));
  sensed.value = true;
  // a device slow to start its sensors: no longer said to have none
  sensorFailed.value = '';
  scheduleDraw();
}

function followCompass(read: number) {
  compassRead = read;
  if (compassTurn === null) {
    // the first one at once, the next ones at each frame (see settle)
    compassTurn = read;
    // lined up by hand before it: the view stays there, what the hand lined up counted from the compass from now on
    if (held) {
      const wasKept = kept?.turn === handTurn;
      handTurn -= read;
      if (wasKept) keepTurn();
    }
  }
  scheduleDraw();
}

// Chrome on Android sends both: towards the north in an event of its own (with the compass), and relative to where the
// device was at the start (without it). The relative one is followed, the other one tells it the north
let absoluteSeen = false;
let relativeSeen = false;
// the last absolute reading, until the next relative one: the relative one before it may be a little older
let absoluteRead: Quaternion | null = null;
// (from its first complete reading: one without its angles, absolute orientation unknown, leaves the relative one)
function onAbsolute(event: Event) {
  const read = readingOf(event as OrientationEvent);
  if (!read) return;
  absoluteSeen = true;
  if (relativeSeen) {
    absoluteRead = read;
    followCompass(northOffset(rotationRead!, read));
  } else orient(read);
}
// Safari (its compass beside), Firefox (absolute itself), else relative
function onOrientation(event: Event) {
  const orientation = event as OrientationEvent;
  const read = readingOf(orientation);
  if (!read) return;
  if (Number.isFinite(orientation.webkitCompassHeading)) {
    orient(read);
    followCompass(compassOffset(rotation!, orientation.webkitCompassHeading! * RAD));
  } else if (orientation.absolute) {
    // no gyroscope: the same as the other event
    if (!absoluteSeen) orient(read);
  } else {
    // the first one after absolute ones: from there on instead of them, the view where it was
    if (!relativeSeen && rotation) {
      compassTurn = compassRead = northOffset(read, rotation);
      rotation = null;
    }
    relativeSeen = true;
    orient(read);
    if (absoluteRead) followCompass(northOffset(read, absoluteRead));
    absoluteRead = null;
  }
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

// --- the drawing of the terrain, in place of the picture of the camera ---

const theme = computed(() => appSettings.effectiveTheme);
const ink = computed(() => (drawing.value && theme.value === 'light' ? DARK_INK : WHITE_INK));
// looked around by hand: level, towards there, whatever the device does; null: as the device looks. Its ref for the
// page only (its button), not changed at each move
let look: { azimuth: number; angle: number } | null = null;
const lookingAround = ref(false);
function lookTo(next: typeof look) {
  look = next;
  lookingAround.value = !!next;
}
function followDevice() {
  lookTo(null);
  scheduleMiniMap();
  redraw();
}

function switchView() {
  closeHelp();
  selected.value = null;
  endPointers();
  if (drawing.value) {
    drawing.value = false;
    lookTo(null);
    // the same lens, the same zoom
    const stop = stops.value[stopIndex.value];
    void (stop ? openStop(stop, true) : startCamera());
  } else {
    // as large as the picture was: only its background changes
    drawingField = currentField();
    drawing.value = true;
    drawnOnce.value = true;
    // the camera let go (the battery), also one being opened, or a zoom being set
    opening++;
    picking++;
    showTeleHint(false);
    letCameraGo();
    if (videoElement.value) videoElement.value.srcObject = null;
    cameraFailed.value = '';
    // no sensor: looked around by hand, from the south
    if (!rotation) lookTo({ azimuth: Math.PI, angle: 0 });
  }
  scheduleMiniMap();
  redraw();
}

// the terrain shaded, asked for at the first drawing, then kept to switch at once; again for another terrain or theme
const sheet = shallowRef<TerrainSheet | null>(null);
const sheetFits = (candidate: TerrainSheet | null) =>
  !!candidate &&
  candidate.lon === skyline.value?.lon &&
  candidate.lat === skyline.value.lat &&
  candidate.theme === theme.value;
// (not that of the terrain before under the lines of the next one: nothing meanwhile)
const sheetShown = computed(() => sheetFits(sheet.value));
async function readSheet() {
  if (!drawing.value || !skyline.value || sheetShown.value) return;
  const result = await requestTerrainSheet(theme.value).catch(() => null);
  // another terrain or theme meanwhile: asked for it by its own change
  if (closed || !sheetFits(result)) return;
  sheet.value = result;
  redraw();
}

// what draws it, on its canvas; by the processor, on another one, once the graphics card failed
const software = ref(false);
let renderer: TerrainRenderer | null = null;
let rendererSheet: TerrainSheet | null = null;
watch(
  terrainElement,
  (canvas) => {
    renderer?.dispose();
    renderer = canvas ? terrainRenderer(canvas, software.value) : null;
    rendererSheet = null;
    if (canvas && !renderer) software.value = true;
    redraw();
  },
  { flush: 'post' }
);
function drawTerrain(view: CameraFrame, size: Screen) {
  if (!renderer || !sheetShown.value) return;
  if (rendererSheet !== sheet.value) renderer.setSheet((rendererSheet = sheet.value!));
  renderer.draw(view, size, ratio);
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
// the waypoints of the route, where they are seen from the eye (hidden ones too), and whether they are shown (kept on
// the device)
const routePeaks = computed(() => (props.waypoints ?? []).map(peakOf).filter((peak): peak is Peak => !!peak));
const marked = shallowRef<SeenPeak[]>([]);
function readShowWaypoints(): boolean {
  try {
    return localStorage.getItem(WAYPOINTS_KEY) !== 'false';
  } catch {
    return true;
  }
}
const showWaypoints = ref(readShowWaypoints());
watch(showWaypoints, (shown) => {
  closeHelp();
  try {
    localStorage.setItem(WAYPOINTS_KEY, String(shown));
  } catch {
    // not kept: shown next time
  }
  scheduleMiniMap();
  redraw();
});
// their name and their distance, written once for all the drawings
const waypointLabels = computed(
  () =>
    new Map(
      marked.value.map((waypoint) => {
        const { value, unit } = formatLength(waypoint.distance, $language.current);
        const short = (length: number) =>
          waypoint.title.length > length ? `${waypoint.title.slice(0, length - 1)}…` : waypoint.title;
        return [
          waypoint.id,
          { name: short(WAYPOINT_LENGTH), side: short(WAYPOINT_SIDE_LENGTH), distance: `${value} ${unit}` },
        ];
      })
    )
);
// the names of the other peaks: those of the route are marked instead
const markedIds = computed(() => new Set(showWaypoints.value ? marked.value.map(({ id }) => id) : []));

// the names sorted once for all the drawings: the summits first, the highest first
const ordered = computed(() =>
  [...seen.value]
    .filter(({ id }) => !markedIds.value.has(id))
    .sort(
      (a, b) => Number(a.type !== 'summit') - Number(b.type !== 'summit') || (b.elevation ?? 0) - (a.elevation ?? 0)
    )
);

// the names asked from the API waited for so long at most from when they are asked
const NAMES_DEADLINE = 20_000;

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
  // the names from the API while the terrain is read, given up after a while from now (the terrain is not read again
  // while they are waited for)
  const gaveUp = () => {
    if (current === request) namesFailed.value = true;
    return [] as Peak[];
  };
  let timer = 0;
  const late = new Promise<Peak[]>((resolve) => (timer = window.setTimeout(() => resolve(gaveUp()), NAMES_DEADLINE)));
  const peaks = Promise.race([fetchPeaks(lon, lat, $language.current ?? 'fr').catch(gaveUp), late]).finally(() =>
    clearTimeout(timer)
  );
  try {
    const result = await requestSkyline({ lon, lat }, (done) => {
      if (current === request) progress.value = done;
    });
    if (current !== request) return;
    skyline.value = result;
    seen.value = [];
    marked.value = [];
    track.value = null;
    // a name tapped was seen from the last place: its sheet closed (its height above you, its distance changed)
    selected.value = null;
    // the skyline drawn at once, before the lines and the names
    redraw();
    // the lines and the waypoints of the route first (no API), then the names: each drawn as it comes
    // the lines and the waypoints are a plus: the names without them
    await placeLines(current).catch(() => undefined);
    await markWaypoints(current).catch(() => undefined);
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

watch([skyline, theme, drawing], () => void readSheet());
// the lines and the names in the colours of the theme
watch(theme, () => redraw());

// the document shown: its lines and its waypoints answered for another one, or on another terrain, dropped
let documents = 0;
const answers = (current: number) => {
  const [asked, terrain] = [documents, skyline.value];
  return () => current === request && asked === documents && terrain === skyline.value;
};

async function placeLines(current: number) {
  if (!props.lines.length) return;
  const still = answers(current);
  const { points, starts } = densifyLines(props.lines, TRACK_STEP);
  const result = await requestSeenTrack(points);
  if (!still() || !result) return;
  track.value = { ...result, starts };
  redraw();
}

async function markWaypoints(current: number) {
  if (!routePeaks.value.length) return;
  const still = answers(current);
  const found = await requestSeenPeaks(routePeaks.value, true);
  if (!still()) return;
  marked.value = found;
  redraw();
}

async function nameThePeaks(current: number, peaks: Promise<Peak[]>) {
  const found = await requestSeenPeaks(await peaks).catch(() => []);
  if (current !== request) return;
  seen.value = found;
  redraw();
}

// another document (its lines, its waypoints) on the same terrain: placed again, those of the last one dropped, also
// while loading (the names go on). Before any terrain, or on a terrain replaced meanwhile, the load places them
watch([() => props.lines, () => props.waypoints], () => {
  documents++;
  if (!skyline.value) return;
  const current = request;
  track.value = null;
  marked.value = [];
  // a waypoint of the last route tapped: its sheet closed, unless it is named on the terrain too
  if (selected.value) selected.value = seen.value.find(({ id }) => id === selected.value!.id) ?? null;
  redraw();
  void (async () => {
    await placeLines(current).catch(() => undefined);
    await markWaypoints(current).catch(() => undefined);
  })();
});

// moved far from where the terrain was last asked from: read again from there (what was drawn stays meanwhile)
watch(
  () => props.position,
  (position) => {
    // the mini-map around the new position at once, the terrain read again or not
    scheduleMiniMap();
    if (attempted && !loading.value && distanceTo(attempted, position) > RELOAD_DISTANCE) void load(position);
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

// the last picture of the camera, and whether the view was wider than high: the drawing as large as it was
let lastPicture: { width: number; height: number; wide: boolean } | null = null;

function currentScreen(canvas: HTMLCanvasElement): Screen {
  const video = videoElement.value;
  const size = { width: canvas.width, height: canvas.height };
  const wide = size.width > size.height;
  // no picture yet: as large as the screen
  let picture = size;
  if (drawing.value) {
    // the view turned since: the picture would have turned with it
    if (lastPicture)
      picture = lastPicture.wide === wide ? lastPicture : { width: lastPicture.height, height: lastPicture.width };
  } else if (video?.videoWidth) {
    // the layer turned a quarter: the picture, as the screen, across it
    picture = turn.value
      ? { width: video.videoHeight, height: video.videoWidth }
      : { width: video.videoWidth, height: video.videoHeight };
    lastPicture = { ...picture, wide };
  }
  return { ...size, focal: focalLength(picture, size, currentField()) };
}

function resize() {
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  const root = rootElement.value;
  if (root) viewSize.value = { width: root.clientWidth, height: root.clientHeight };
  for (const canvas of [canvasElement.value, miniMapElement.value]) {
    if (!canvas) continue;
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
  }
  miniMapChanged = true;
  redraw();
}

const currentView = () =>
  look
    ? levelFrame(look.azimuth, look.angle)
    : tiltFrame(cameraFrame(rotation!, (screenAngle() + turn.value) % 360, (compassTurn ?? 0) + handTurn), handTilt);

// the smoothed compass a step further towards its last reading, unless lined up by hand: true while not there yet
function settleCompass(): boolean {
  if (held || compassTurn === null || compassRead === null) return false;
  const next = smoothAngle(compassTurn, compassRead, COMPASS_SMOOTHING);
  // under SETTLED apart: there
  if (Math.abs(next - compassTurn) < SETTLED * COMPASS_SMOOTHING) {
    compassTurn = compassRead;
    return false;
  }
  compassTurn = next;
  return true;
}

// the smoothed orientation a step further towards the last reading: true while it is not there yet
function settleRotation(): boolean {
  if (!rotation || !rotationRead) return false;
  // under SETTLED apart: there
  if (followAmount(rotation, rotationRead, 0, SETTLED) < 1) {
    rotation = rotationRead;
    return false;
  }
  rotation = smoothQuaternion(rotation, rotationRead, followAmount(rotation, rotationRead, SMOOTHING, FAST));
  return true;
}

// both a step further, each frame
function settle(): boolean {
  const compassMoves = settleCompass();
  return settleRotation() || compassMoves;
}

// nowhere to look (no sensor, the drawing left): nothing of it stays over the camera, to see nor to tap
function clearDrawn() {
  placed = [];
  drawn = null;
  for (const canvas of [canvasElement.value, miniMapElement.value])
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
}

function draw() {
  frame = 0;
  const canvas = canvasElement.value;
  if (!canvas || !canvas.width) return;
  if (!rotation && !look) {
    clearDrawn();
    return;
  }
  if (settle()) scheduleDraw();
  if (rotation) checkTurn(cameraFrame(rotation, screenAngle()));
  const view = currentView();
  followHelp(view);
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
  if (drawing.value) drawTerrain(view, size);
  if (skyline.value) {
    drawRidges(context, skyline.value, view, size);
    drawTrack(context, view, size);
    drawSkyline(context, skyline.value, view, size);
    drawPeaks(context, skyline.value, view, size);
    drawWaypoints(context, view, size);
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
// away, in a few batches of whiteness; brighter while the view is lined up by hand (more to line up with). At each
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
    context.strokeStyle = `rgba(${ink.value.ridges}, ${(alpha / 10) * strength})`;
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
  else cased(context, path, 1.5, ink.value.line, ink.value.casing);
}

// the lines of the document on the terrain, as on the map (yellow on dark grey); dotted where nearer terrain hides
// them
function drawTrack(context: CanvasRenderingContext2D, view: CameraFrame, size: Screen) {
  const data = track.value;
  if (!data) return;
  const [seenPath, hiddenPath] = [new Path2D(), new Path2D()];
  let last: { x: number; y: number; seen: boolean } | null = null;
  // the path whose subpath ends at the last point: went on (a new subpath would start the dashes again, and short
  // hidden segments would all be the first dash)
  let open: Path2D | null = null;
  let start = 0;
  for (let i = 0; i < data.azimuths.length; i++) {
    if (data.starts[start + 1] === i) {
      start++;
      last = null;
    }
    const point =
      Number.isFinite(data.angles[i]) && data.distances[i] >= TRACK_NEAR
        ? project(view, size, data.azimuths[i], data.angles[i])
        : null;
    if (!point) {
      last = null;
      continue;
    }
    const current = { x: point[0], y: point[1], seen: data.seen[i] === 1 };
    if (!last) open = null;
    else {
      const path = last.seen && current.seen ? seenPath : hiddenPath;
      if (path !== open) path.moveTo(last.x, last.y);
      path.lineTo(current.x, current.y);
      open = path;
    }
    last = current;
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.globalAlpha = aligning.value ? 0.35 : 1;
  context.setLineDash([px(2), px(7)]);
  // yellow dots on light grey: not seen without an edge
  if (ink.value === DARK_INK) cased(context, hiddenPath, 3, LINE_COLOR, LINE_CASING);
  else {
    context.lineWidth = px(3);
    context.strokeStyle = LINE_COLOR;
    context.stroke(hiddenPath);
  }
  context.setLineDash([]);
  cased(context, seenPath, 4, LINE_COLOR, LINE_CASING);
  context.globalAlpha = 1;
}

function text(context: CanvasRenderingContext2D, value: string, color: string, x = 0, y = 0) {
  context.lineWidth = px(3);
  context.strokeStyle = ink.value.halo;
  context.strokeText(value, x, y);
  context.fillStyle = color;
  context.fillText(value, x, y);
}

// the names drawn: where a tap finds them
type Placed = { peak: SeenPeak; hit: (x: number, y: number) => boolean };
let placed: Placed[] = [];

// the names: all alike, the summits white, the passes light blue (dark over the light drawing); slanted over a line down to their peak, or upright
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
  const color = (peak: SeenPeak) => (peak.type === 'pass' ? ink.value.pass : ink.value.text);
  const stem = (x: number, from: number, to: number, peak: SeenPeak) => {
    const path = new Path2D();
    path.moveTo(x, from);
    path.lineTo(x, to);
    cased(context, path, 1, ink.value.line, ink.value.casing);
    if (selected.value?.id !== peak.id) return;
    context.beginPath();
    context.arc(x, from + px(3), px(14), 0, 2 * Math.PI);
    context.lineWidth = px(3);
    context.strokeStyle = ink.value.text;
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

// a box with round ends
function pill(context: CanvasRenderingContext2D, left: number, top: number, width: number, height: number) {
  const radius = height / 2;
  context.beginPath();
  context.moveTo(left + radius, top);
  context.arcTo(left + width, top, left + width, top + height, radius);
  context.arcTo(left + width, top + height, left, top + height, radius);
  context.arcTo(left, top + height, left, top, radius);
  context.arcTo(left, top, left + width, top, radius);
  context.closePath();
}

// a badge of a waypoint: its name and its distance in a dark box edged in orange (dashed, fainter, where nearer terrain
// hides it), from `left`, with an arrow at one end towards `arrow` (out of the screen)
function badge(
  context: CanvasRenderingContext2D,
  waypoint: SeenPeak,
  left: number,
  middle: number,
  width: number,
  arrow?: { end: 'left' | 'right'; angle: number }
) {
  const label = waypointLabels.value.get(waypoint.id)!;
  const name = arrow ? label.side : label.name;
  const height = px(WAYPOINT_HEIGHT);
  const top = middle - height / 2;
  context.save();
  if (waypoint.hidden) context.globalAlpha *= 0.8;
  pill(context, left, top, width, height);
  context.fillStyle = 'rgba(20, 28, 36, 0.62)';
  context.fill();
  context.setLineDash(waypoint.hidden ? [px(3), px(2)] : []);
  context.lineWidth = px(1.5);
  context.strokeStyle = WAYPOINT_COLOR;
  context.stroke();
  context.setLineDash([]);
  let x = left + px(7);
  if (arrow) {
    const centre = arrow.end === 'left' ? left + height / 2 : left + width - height / 2;
    context.save();
    context.translate(centre, middle);
    context.rotate(arrow.angle);
    context.beginPath();
    context.moveTo(px(5), 0);
    context.lineTo(-px(3.5), -px(4));
    context.lineTo(-px(3.5), px(4));
    context.closePath();
    context.fillStyle = WAYPOINT_COLOR;
    context.fill();
    context.restore();
    if (arrow.end === 'left') x = left + height;
  }
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillStyle = 'white';
  context.fillText(name, x, middle);
  context.fillStyle = WAYPOINT_DISTANCE_COLOR;
  context.fillText(label.distance, x + context.measureText(`${name} `).width, middle);
  context.textBaseline = 'alphabetic';
  context.restore();
}

// the width of the badge of a waypoint, in view or on a side (its arrow aside)
function badgeWidth(context: CanvasRenderingContext2D, waypoint: SeenPeak, side = false) {
  const label = waypointLabels.value.get(waypoint.id)!;
  return context.measureText(`${side ? label.side : label.name} ${label.distance}`).width + px(14);
}

// The waypoints of the route, in orange: in view, a dot on the terrain (a dashed ring where nearer terrain hides it)
// and its badge above it, raised over the badges of nearer ones; out of view, its badge on the side to turn to, as high
// as the way to it, the badges stacked and their arrow towards it from where they are. As many as there is room for on
// each side, the nearest first
function drawWaypoints(context: CanvasRenderingContext2D, view: CameraFrame, size: Screen) {
  if (!showWaypoints.value || !marked.value.length) return;
  context.save();
  context.globalAlpha = aligning.value ? 0.35 : 1;
  context.font = `bold ${px(WAYPOINT_TEXT)}px sans-serif`;
  const height = px(WAYPOINT_HEIGHT);
  const [top, bottom] = [px(LABEL_ROW_TOP), size.height - px(COMPASS_HEIGHT + 8)];
  const inView: { waypoint: SeenPeak; x: number; y: number }[] = [];
  const sides = new Map<-1 | 1, { waypoint: SeenPeak; wanted: number; slope: number }[]>([
    [-1, []],
    [1, []],
  ]);
  for (const waypoint of marked.value) {
    const point = project(view, size, waypoint.azimuth, waypoint.angle);
    if (point && point[0] >= 0 && point[0] <= size.width && point[1] >= top && point[1] <= bottom) {
      inView.push({ waypoint, x: point[0], y: point[1] });
      continue;
    }
    const { side, slope } = wayOut(view, waypoint.azimuth, waypoint.angle);
    sides.get(side)!.push({ waypoint, wanted: size.height / 2 + (slope * size.width) / 2, slope });
  }

  // out of view, first (those in view move for them): on the sides, the arrow on the outer end, towards the waypoint
  // (from far beyond the side)
  const taken: [number, number, number, number][] = [];
  for (const [side, waypoints] of sides) {
    const ys = spreadBadges(
      waypoints.map(({ wanted }) => wanted),
      waypoints.map(({ waypoint }) => waypoint.distance),
      height + px(4),
      px(side < 0 ? WAYPOINT_LEFT_TOP : WAYPOINT_RIGHT_TOP),
      size.height - px(side < 0 ? WAYPOINT_LEFT_CLEAR : WAYPOINT_RIGHT_CLEAR)
    );
    waypoints.forEach(({ waypoint, slope }, i) => {
      const middle = ys[i];
      if (Number.isNaN(middle)) return;
      const width = badgeWidth(context, waypoint, true) + height - px(4);
      const left = side < 0 ? px(6) : size.width - px(6) - width;
      const [arrowX, far] = [side < 0 ? left + height / 2 : left + width - height / 2, 2 * size.width];
      const angle = Math.atan2(size.height / 2 + slope * far - middle, size.width / 2 + side * far - arrowX);
      badge(context, waypoint, left, middle, width, { end: side < 0 ? 'left' : 'right', angle });
      taken.push([left, middle - height / 2, left + width, middle + height / 2]);
      placed.unshift({
        peak: waypoint,
        hit: (hx, hy) =>
          hx >= left - px(4) &&
          hx <= left + width + px(4) &&
          hy >= middle - height / 2 - px(4) &&
          hy <= middle + height / 2 + px(4),
      });
    });
  }

  // in view: the nearest first, each badge raised until it covers none of those before it, nor those of the sides
  inView.sort((a, b) => a.waypoint.distance - b.waypoint.distance);
  for (const { waypoint, x, y } of inView) {
    const width = badgeWidth(context, waypoint);
    const left = Math.max(px(4), Math.min(size.width - width - px(4), x - width / 2));
    let middle = y - px(10) - height / 2;
    let free = false;
    for (let attempt = 0; attempt < 6 && !free; attempt++) {
      free = !taken.some(
        ([l, t, r, b]) => left < r && left + width > l && middle - height / 2 < b && middle + height / 2 > t
      );
      if (!free) middle -= height + px(3);
    }
    // the dot
    context.beginPath();
    context.arc(x, y, px(5), 0, 2 * Math.PI);
    if (waypoint.hidden) {
      context.lineWidth = px(2);
      context.setLineDash([px(2.5), px(2)]);
      context.strokeStyle = WAYPOINT_COLOR;
      context.stroke();
      context.setLineDash([]);
    } else {
      context.fillStyle = WAYPOINT_COLOR;
      context.fill();
      context.lineWidth = px(1.5);
      context.strokeStyle = 'white';
      context.stroke();
    }
    const dotHit = (hx: number, hy: number) => Math.hypot(hx - x, hy - y) < px(16);
    if (!free) {
      placed.unshift({ peak: waypoint, hit: dotHit });
      continue;
    }
    taken.push([left, middle - height / 2, left + width, middle + height / 2]);
    // raised: a stem down to its dot
    if (middle + height / 2 < y - px(8)) {
      const stem = new Path2D();
      stem.moveTo(x, y - px(6));
      stem.lineTo(x, middle + height / 2);
      cased(context, stem, 1, WAYPOINT_COLOR, 'rgba(0, 0, 0, 0.3)');
    }
    badge(context, waypoint, left, middle, width);
    placed.unshift({
      peak: waypoint,
      hit: (hx, hy) =>
        dotHit(hx, hy) ||
        (hx >= left && hx <= left + width && hy >= middle - height / 2 - px(4) && hy <= middle + height / 2 + px(4)),
    });
  }
  context.restore();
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
  // the waypoints of the route, orange dots
  if (showWaypoints.value) {
    context.fillStyle = WAYPOINT_COLOR;
    context.strokeStyle = 'white';
    context.lineWidth = size / 60;
    for (const waypoint of routePeaks.value) {
      const [x, y] = toCanvas(offsetMetres(props.position, [waypoint.lon, waypoint.lat]));
      if (Math.hypot(x - centre, y - centre) > centre) continue;
      context.beginPath();
      context.arc(x, y, size / 22, 0, 2 * Math.PI);
      context.fill();
      context.stroke();
    }
  }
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

// --- the hand (in the drawing, a drag looks around and a pinch zooms, see turnDrawing and zoomDrawing): a drag lines up the compass and the tilt, a pinch fits the field of view, a tap on a name tells of it ---

// a drag or a pinch under way: the white line and the ridges stand out, the rest fades
const aligning = ref(false);
const selected = shallowRef<SeenPeak | null>(null);
// closes what is open over the view, true if there was something: what C2cMap asks when Escape leaves the full screen,
// which the page is not told of otherwise
function stepBack() {
  const open = !!selected.value;
  selected.value = null;
  return open;
}
defineExpose({ stepBack });
// over the whole window, without the full screen: Escape closes the sheet, then the view
useEscapeLayer(true, () => emit('close'));
useEscapeLayer(() => !!selected.value, stepBack);
const pointers = new Map<number, { x: number; y: number }>();
let pinch = 0;
let moved = 0;
let tap = false;
// a pinch: the finger left once the other one is lifted lines up nothing, until it is lifted too
let pinched = false;
// how far the drag went, and whether it goes up or down enough to tilt (then until its end)
let [dragX, dragY] = [0, 0];
let tilting = false;
// a drag of this gesture changed the alignment
let aligned = false;

// a point of the screen in the canvas (CSS pixels), the layer turned or not
function canvasPoint(event: MouseEvent): { x: number; y: number } {
  const canvas = canvasElement.value!;
  const rect = canvas.getBoundingClientRect();
  if (!turn.value) return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const [dx, dy] = [event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2];
  // turned a quarter clockwise (90) or anticlockwise (270): turned back
  const [x, y] = turn.value === 90 ? [dy, -dx] : [-dy, dx];
  return { x: x + canvas.clientWidth / 2, y: y + canvas.clientHeight / 2 };
}

function onPointerDown(event: PointerEvent) {
  canvasElement.value!.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, canvasPoint(event));
  // the drawing of the gestures there: a tap only hides it, a drag or a pinch lines up at once
  tap = pointers.size === 1 && !helpShown.value;
  closeHelp();
  // a second finger: a pinch, even lifted before either finger moved
  if (pointers.size > 1) pinched = true;
  moved = 0;
  pinch = 0;
  [dragX, dragY] = [0, 0];
  tilting = false;
}

// the last finger lifted
function endGesture() {
  pinched = false;
  aligned = false;
  aligning.value = false;
}

function onPointerCancel(event: PointerEvent) {
  // a finger of a gesture ended meanwhile (the view turned): nothing to do with the next one
  if (!pointers.delete(event.pointerId)) return;
  pinch = 0;
  tap = false;
  if (!pointers.size) endGesture();
}

// the gesture under way ended there, what it lined up kept
function endPointers() {
  if (!pointers.size) return;
  if (aligned) keepTurn();
  pointers.clear();
  pinch = 0;
  tap = false;
  endGesture();
}

// the drawing dragged (CSS pixels): from where the device looks at the first drag, then level
function turnDrawing(dx: number, dy: number, canvas: HTMLCanvasElement) {
  if (!rotation && !look) return;
  const { forward } = currentView();
  const from = look ?? { azimuth: azimuthOfVector(forward), angle: elevationOfVector(forward) };
  const perPixel = ratio / currentScreen(canvas).focal;
  const angle = Math.max(-MAX_LOOK, Math.min(MAX_LOOK, from.angle + dy * perPixel));
  // the terrain under the finger follows it: a wider turn looking up or down
  lookTo({ azimuth: from.azimuth - (dx * perPixel) / Math.cos(angle), angle });
  selected.value = null;
}

function zoomDrawing(by: number) {
  drawingField = Math.max(TELE_FIELD_MIN, Math.min(FIELD_MAX, 2 * Math.atan(Math.tan(drawingField / 2) * by)));
}

function onPointerMove(event: PointerEvent) {
  const last = pointers.get(event.pointerId);
  const canvas = canvasElement.value;
  if (!last || !canvas) return;
  const point = canvasPoint(event);
  pointers.set(event.pointerId, point);
  if (pointers.size === 2) {
    pinched = true;
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    // spread apart: the names spread too, the field narrower
    // (the field of the lens fitted, its zoom kept: the narrower field of a zoom follows)
    if (pinch && drawing.value) zoomDrawing(pinch / distance);
    else if (pinch) {
      const tele = onTele();
      const from = tele ? currentField() : field;
      const min = tele ? TELE_FIELD_MIN : FIELD_MIN;
      const fitted = Math.max(min, Math.min(FIELD_MAX, 2 * Math.atan(Math.tan(from / 2) * (pinch / distance))));
      if (fitted !== from) {
        if (tele) {
          teleField = fitted;
          showTeleHint(false);
        } else field = fitted;
        saveField();
        aligning.value = true;
        adjusted.value = true;
      }
    }
    pinch = distance;
    moved += 10;
  } else {
    if (pinched) return;
    const [dx, dy] = [point.x - last.x, point.y - last.y];
    moved += Math.abs(dx) + Math.abs(dy);
    dragX += dx;
    dragY += dy;
    const rise = Math.abs(dragY);
    tilting ||= rise > TILT_START && (rise > TILT_SLOPE * Math.abs(dragX) || rise > TILT_FAR);
    if (moved <= 5) return;
    if (drawing.value) {
      turnDrawing(dx, dy, canvas);
      scheduleMiniMap();
      redraw();
      return;
    }
    const focal = currentScreen(canvas).focal;
    // dragged to the right: the names follow, the camera as if turned to the left; dragged down: as if tilted up;
    // both at once, but for the drift of a drag across
    const [turn, tilt] = [handTurn, handTilt];
    handTurn -= (dx * ratio) / focal;
    if (tilting) handTilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, handTilt + (dy * ratio) / focal));
    // against the tilt limit: nothing lined up
    if (handTurn !== turn || handTilt !== tilt) {
      aligned = true;
      // (nothing to line up before the first orientation)
      held ||= rotation !== null;
      adjusted.value = true;
    }
    aligning.value = true;
    selected.value = null;
  }
  scheduleMiniMap();
  redraw();
}

function onPointerUp(event: PointerEvent) {
  // a finger of a gesture ended meanwhile (the view turned): nothing to do with the next one
  if (!pointers.delete(event.pointerId)) return;
  pinch = 0;
  const lined = aligned;
  // the gesture over: what it lined up, if anything, kept now or never
  if (!pointers.size) endGesture();
  if (moved > 5) {
    // a drag lined up the compass or the tilt: kept for around here (a pinch alone keeps only its field)
    if (lined) keepTurn();
    return;
  }
  if (!tap || pointers.size) return;
  const point = canvasPoint(event);
  const [x, y] = [point.x * ratio, point.y * ratio];
  const hit = placed.find((label) => label.hit(x, y));
  selected.value = hit ? hit.peak : null;
}

watch([aligning, selected], redraw);

// --- how to line up the view ---

const helpShown = ref(false);
// lined up since the view is open: the help no longer offered
const adjusted = ref(false);
// the azimuth of the camera when the drawing came
let helpFrom: number | null = null;
function readHelpSeen(): boolean {
  try {
    return localStorage.getItem(HELP_KEY) === 'seen';
  } catch {
    return false;
  }
}
function openHelp() {
  helpFrom = null;
  helpShown.value = true;
  selected.value = null;
}
function closeHelp() {
  if (!helpShown.value) return;
  helpShown.value = false;
  try {
    localStorage.setItem(HELP_KEY, 'seen');
  } catch {
    // not kept: shown by itself next time
  }
}
// turned far from where the drawing came: its reader looks around, no longer at it. Not looking nearly up or down,
// where the azimuth tells nothing
function followHelp(view: CameraFrame) {
  if (!helpShown.value || Math.abs(view.forward[2]) > 0.8) return;
  const azimuth = azimuthOfVector(view.forward);
  helpFrom ??= azimuth;
  if (Math.cos(azimuth - helpFrom) <= Math.cos(HELP_TURN)) closeHelp();
}
// the white line there to line up: the terrain read, the orientation known
// (not in the drawing: there is nothing to line up)
const helpReady = computed(() => !!skyline.value && !loading.value && sensed.value && !drawing.value);
const stopFirstHelp = watch(helpReady, (ready) => {
  if (!ready) return;
  stopFirstHelp();
  if (!adjusted.value && !readHelpSeen()) openHelp();
});

// --- what is said at the top ---

const message = computed<{ text: string; error?: boolean } | null>(() => {
  if (failed.value) return { text: $gettext('The terrain around you could not be read'), error: true };
  // (the drawing goes without the camera, and without the sensors: looked around by hand)
  if (sensorFailed.value && !drawing.value) return { text: sensorFailed.value, error: true };
  if (cameraFailed.value) return { text: cameraFailed.value, error: true };
  if (namesFailed.value) return { text: $gettext('The names of the summits could not be loaded'), error: true };
  if (!sensed.value && !loading.value && !drawing.value)
    return { text: $gettext('Waiting for the orientation of the device') };
  return null;
});

// --- the screen turned with the device ---

// in full screen, the screen turns with the device even when its rotation is locked (Chrome on Android): else the
// view, drawn from the sensors, is sideways on a screen that is not, and the strip, the badges and the upright names
// are wrong. Where it cannot (no full screen, iOS, refused), the view turns itself (checkTurn)
type LockableOrientation = ScreenOrientation & { lock?: (type: string) => Promise<void>; unlock?: () => void };
let screenLocked = false;
let stopListenFullscreen: (() => void) | null = null;
function lockScreen() {
  const orientation = screen.orientation as LockableOrientation | undefined;
  // full screen left: unlocked with it
  if (!nativeFullscreenElement()) screenLocked = false;
  if (!nativeFullscreenElement() || !orientation?.lock || screenLocked) return;
  orientation.lock('any').then(
    () => {
      screenLocked = true;
      // closed meanwhile
      if (closed) unlockScreen();
    },
    () => undefined
  );
}
function unlockScreen() {
  if (!screenLocked) return;
  screenLocked = false;
  try {
    (screen.orientation as LockableOrientation | undefined)?.unlock?.();
  } catch {
    // left full screen meanwhile: unlocked with it
  }
}

// the device held sideways on a screen that did not turn: the layer over the camera turned a quarter with it, once
// held so for a second (not while the screen turns), so that the strip, the badges, the names and the cards are
// upright. 90: the top of the device to the left (its right up), 270: to the right
const turn = ref<0 | 90 | 270>(0);
let turnTimer = 0;
let turnNext = 0;
const SIDEWAYS = Math.sin(60 * RAD);
const UPRIGHT = Math.sin(30 * RAD);
// the layer turned: as high as the view is wide, and as wide as it is high, centred
const viewSize = ref({ width: 0, height: 0 });
const layerStyle = computed(() =>
  turn.value
    ? {
        width: `${viewSize.value.height}px`,
        height: `${viewSize.value.width}px`,
        transform: `translate(-50%, -50%) rotate(${turn.value}deg)`,
      }
    : undefined
);
// screen: the frame of the screen as it is, not turned
function checkTurn(screen: CameraFrame) {
  // looking down or up: the vertical tells nothing, nor about the pose held until now
  if (Math.abs(screen.forward[2]) > 0.8) {
    clearTimeout(turnTimer);
    turnTimer = 0;
    return;
  }
  const across = Math.abs(screen.right[2]) / Math.hypot(screen.right[2], screen.up[2]);
  const wanted = across > SIDEWAYS ? (screen.right[2] > 0 ? 90 : 270) : across < UPRIGHT ? 0 : turn.value;
  if (wanted === turn.value || (turnTimer && turnNext === wanted)) {
    if (wanted === turn.value) {
      clearTimeout(turnTimer);
      turnTimer = 0;
    }
    return;
  }
  clearTimeout(turnTimer);
  turnNext = wanted;
  turnTimer = window.setTimeout(() => {
    turnTimer = 0;
    turn.value = wanted;
  }, 1_000);
}
// the layer turned: the canvases resized (the observer), and drawn again. A gesture under way ends there, its points
// in the frame of before (what it lined up kept)
watch(turn, () => {
  endPointers();
  miniMapChanged = true;
  redraw();
});

// the app or the browser hidden (another app, the screen off): closed, the camera with it
const onVisibility = () => {
  if (document.visibilityState === 'hidden') emit('close');
};

let observer: ResizeObserver | null = null;
const onScreenTurn = () => redraw();
onMounted(() => {
  // lined up by hand around here before
  if (kept && distanceTo(kept.position, props.position) < KEPT_DISTANCE) {
    handTurn = kept.turn;
    handTilt = kept.tilt;
  }
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(canvasElement.value!);
  observer.observe(rootElement.value!);
  screen.orientation?.addEventListener('change', onScreenTurn);
  // the full screen asked for by the map, granted now or soon
  lockScreen();
  stopListenFullscreen = onFullscreenChange(lockScreen);
  document.addEventListener('visibilitychange', onVisibility);
  void startCamera();
  void startSensors();
  void load(props.position);
});

onBeforeUnmount(() => {
  closed = true;
  request++;
  observer?.disconnect();
  screen.orientation?.removeEventListener('change', onScreenTurn);
  stopListenFullscreen?.();
  document.removeEventListener('visibilitychange', onVisibility);
  unlockScreen();
  clearTimeout(turnTimer);
  window.removeEventListener('deviceorientationabsolute', onAbsolute);
  window.removeEventListener('deviceorientation', onOrientation);
  clearTimeout(sensorTimer);
  clearTimeout(teleHintTimer);
  if (frame) cancelAnimationFrame(frame);
  letCameraGo();
  renderer?.dispose();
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

/* the sky of the drawing (SHADE_PALETTES), until the terrain is shaded */
.camera-view--light {
  background: rgb(255, 255, 255);
}

.camera-view--dark {
  background: rgb(34, 34, 34);
}

.camera-view-video,
.camera-view-terrain,
.camera-view-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.camera-view-video {
  object-fit: cover;
}

/* the parts placed by the width and the height of the view (container queries, not media queries: the layer turned
   is wider than high on a screen that is not) */
.camera-view-layer {
  position: absolute;
  inset: 0;
  container-type: size;
}

.camera-view-layer--turned {
  inset: auto;
  top: 50%;
  left: 50%;
}

.camera-view-message {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 0.75rem);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  /* clear of the button to close, on the right (and so on the left) */
  max-width: calc(100% - 2 * (12px + 44px + 8px));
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

/* the hint of the telephoto lens: above the buttons of the zoom, and the small map with its badge */
.camera-view-hint {
  position: absolute;
  bottom: calc(var(--c2c-safe-area-bottom) + 58px + 92px + 6px + 8px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.4rem;
  width: max-content;
  max-width: calc(100% - 2 * 12px);
  min-height: 2rem;
  padding: 0.35rem 0.8rem;
  border: 0;
  border-radius: 1rem;
  background: var(--camera-surface);
  color: white;
  font-size: 0.8rem;
  font-weight: 600;
  text-align: center;
  cursor: pointer;

  @container (orientation: landscape) {
    bottom: calc(var(--c2c-safe-area-bottom) + 52px + 76px + 6px + 8px);
  }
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
  border-radius: var(--c2c-floating-radius);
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

/* the waypoints of the route shown or not: a round button above the strip of the directions, on the right; orange
   while they are */
.camera-view-close,
.camera-view-help,
.camera-view-switch,
.camera-view-recentre,
.camera-view-waypoints {
  position: absolute;
  right: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 2px solid white;
  border-radius: 50%;
  background: rgba(20, 28, 36, 0.6);
  color: white;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  cursor: pointer;
}

.camera-view-close,
.camera-view-help {
  top: calc(env(safe-area-inset-top) + 12px);
}

/* under the button to close */
.camera-view-switch {
  top: calc(env(safe-area-inset-top) + 12px + 44px + 10px);
}

/* where the help is over the camera */
.camera-view-recentre {
  top: calc(env(safe-area-inset-top) + 12px);
  right: auto;
  left: 12px;
}

/* on the other side of the button to close */
.camera-view-help {
  right: auto;
  left: 12px;
}

.camera-view-waypoints {
  bottom: calc(var(--c2c-safe-area-bottom) + 58px);

  @container (orientation: landscape) {
    bottom: calc(var(--c2c-safe-area-bottom) + 52px);
  }
}

.camera-view-zoom {
  position: absolute;
  bottom: calc(var(--c2c-safe-area-bottom) + 58px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 26px;
  background: rgba(20, 28, 36, 0.6);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);

  @container (orientation: landscape) {
    bottom: calc(var(--c2c-safe-area-bottom) + 52px);
  }
}

.camera-view-zoom-stop {
  min-width: 44px;
  height: 44px;
  padding: 0 8px;
  border: 0;
  border-radius: 22px;
  background: none;
  color: white;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}

.camera-view-zoom-stop--on {
  background: white;
  color: #18212b;
  font-size: 0.9rem;
}

.camera-view-waypoints--on {
  background: #f93;
}

/* the small map: a round button above the strip of the directions, its badge says it goes back to the map */
.camera-view-map {
  position: absolute;
  bottom: calc(var(--c2c-safe-area-bottom) + 58px);
  left: 12px;
  width: 92px;
  height: 92px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;

  @container (orientation: landscape) {
    bottom: calc(var(--c2c-safe-area-bottom) + 52px);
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
</style>
