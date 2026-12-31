// The position of the device on the map. The maps of the lists centre on it once. On the document page (followPosition)
// the button follows it: the map shows it (a dot, its accuracy around it, the direction the device points to) and keeps
// it in the middle, until the map is moved by hand; then the button centres it again, and a tap on a centred position
// stops following it
import { type Map as MapLibreMap, Marker } from 'maplibre-gl';
import { onScopeDispose, ref, shallowRef } from 'vue';

import './follow-position.css';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { distance } from '@/js/geo/geometry';
import { positionError } from '@/js/geolocation';
import { formatDistance } from '@/js/length-format';
import { notify } from '@/js/toast';

// the zoom of a place: centred on the position, not farther than this
const INITIAL_ZOOM = 12;
// closer, the line is under the dot
const LINE_MIN_PIXELS = 30;
// the dot is 16 px wide, its border and shadow around it: the line stops just before
const DOT_RADIUS = 13;
// the distance stays this far inside the edges of the map (pixels), its text turned along the line, else this far from
// the centre
const LABEL_MARGIN = 30;
const LABEL_NEAR_CENTRE = 40;
const COMPASS_TIMEOUT = 2000;
// slower, the direction of the movement given by the GPS is noise (m/s)
const HEADING_MIN_SPEED = 1;

// in pixels of the map, from its centre to the position, and the distance between them: when the map was moved away
export type PositionLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angle: number;
  // where the distance is written
  labelX: number;
  labelY: number;
  distance: string;
};

export function useFollowPosition(options: {
  map: () => MapLibreMap | null;
  // follows the position, instead of centring the map on it once
  follow: () => boolean;
  // the button is on the map
  offered: () => boolean;
  // the map centred on the position: it does not move away for what comes later
  onCentre: () => void;
  // each position followed
  onPosition: (position: [number, number]) => void;
}) {
  const { $gettext, $language } = useGlobalProperties();

  const following = ref<'off' | 'waiting' | 'centred' | 'moved'>('off');
  // the location refused to the site: the icon is crossed out, a tap says how to allow it (and tries again)
  const blocked = ref(false);
  const line = shallowRef<PositionLine | null>(null);
  let watchId: number | null = null;
  let marker: Marker | null = null;
  let last: GeolocationCoordinates | null = null;
  // the direction of the compass, when the device has one, else that of the movement
  let compassHeading: number | null = null;
  let compassTime = 0;
  let headingFrame = 0;

  async function watchPermission() {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      blocked.value = status.state === 'denied';
      status.addEventListener('change', () => (blocked.value = status.state === 'denied'));
    } catch {
      // no Permissions API (or no geolocation in it): the icon is crossed out after a refusal only
    }
  }

  // a click on the button
  function centre() {
    if (!options.follow()) {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          options.onCentre();
          options.map()?.jumpTo({ center: [coords.longitude, coords.latitude], zoom: INITIAL_ZOOM });
        },
        () => undefined,
        { enableHighAccuracy: true }
      );
    } else if (following.value === 'moved' && last) {
      following.value = 'centred';
      line.value = null;
      centreOn(last);
    } else if (following.value === 'off') {
      following.value = 'waiting';
      watchId = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true });
      startCompass();
    } else {
      stop();
    }
  }

  function onPosition({ coords }: GeolocationPosition) {
    const map = options.map();
    if (!map) return;
    const first = following.value === 'waiting';
    blocked.value = false;
    last = coords;
    options.onPosition([coords.longitude, coords.latitude]);
    marker ??= new Marker({ element: markerElement(), rotationAlignment: 'map', pitchAlignment: 'map' });
    marker.setLngLat([coords.longitude, coords.latitude]).addTo(map);
    sizeAccuracy();
    showHeading();
    if (first) following.value = 'centred';
    if (following.value === 'centred') centreOn(coords, first);
    else drawLine();
  }

  // a weak signal for a while, once the position is known, does not stop following it
  function onError(error: GeolocationPositionError) {
    if (error.code === error.PERMISSION_DENIED) blocked.value = true;
    else if (last) return;
    stop();
    notify(positionError(error, $gettext), 'is-warning');
  }

  function centreOn(coords: GeolocationCoordinates, first = false) {
    options.onCentre();
    const map = options.map();
    const center: [number, number] = [coords.longitude, coords.latitude];
    // the first time, not farther than the usual zoom of a place, nor closer than what is shown
    if (first) map?.jumpTo({ center, zoom: Math.max(map.getZoom(), INITIAL_ZOOM) });
    else map?.easeTo({ center, duration: 300 });
  }

  function drawLine() {
    const map = options.map();
    if (!map || !last || following.value !== 'moved') {
      line.value = null;
      return;
    }
    const { lng, lat } = map.getCenter();
    const position: [number, number] = [last.longitude, last.latitude];
    const centrePoint = map.project([lng, lat]);
    const dot = map.project(position);
    const dx = dot.x - centrePoint.x;
    const dy = dot.y - centrePoint.y;
    const pixels = Math.hypot(dx, dy);
    if (pixels < LINE_MIN_PIXELS) {
      line.value = null;
      return;
    }
    // the line stops at the edge of the dot
    const end = (pixels - DOT_RADIUS) / pixels;
    // the distance written along the line, never upside down
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    else if (angle < -90) angle += 180;
    // the distance in the middle of the line, else (the middle out of the map) near the centre, along the line
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const middle = { x: centrePoint.x + (dx * end) / 2, y: centrePoint.y + (dy * end) / 2 };
    const inside =
      middle.x >= LABEL_MARGIN &&
      middle.x <= width - LABEL_MARGIN &&
      middle.y >= LABEL_MARGIN &&
      middle.y <= height - LABEL_MARGIN;
    const label = inside
      ? middle
      : {
          x: centrePoint.x + (dx * LABEL_NEAR_CENTRE) / pixels,
          y: centrePoint.y + (dy * LABEL_NEAR_CENTRE) / pixels,
        };
    line.value = {
      x1: centrePoint.x,
      y1: centrePoint.y,
      x2: centrePoint.x + dx * end,
      y2: centrePoint.y + dy * end,
      angle,
      labelX: label.x,
      labelY: label.y,
      distance: formatDistance(distance([lng, lat], position), $language.current),
    };
  }

  function markerElement(): HTMLElement {
    const element = document.createElement('div');
    element.className = 'c2c-map-position';
    element.innerHTML =
      '<div class="c2c-map-position-accuracy"></div><div class="c2c-map-position-dot"></div>' +
      // an arrowhead in front of the dot, pointing up (the marker turns it), its base an arc around the dot
      '<svg class="c2c-map-position-heading" width="40" height="40" viewBox="0 0 40 40">' +
      '<path d="M20 1 L27.1 11.6 A11 11 0 0 0 12.9 11.6 Z"/></svg>';
    return element;
  }

  // the accuracy circle, in pixels at the zoom of the map (MapLibre tiles are 512 px)
  function sizeAccuracy() {
    const map = options.map();
    if (!map || !last || !marker) return;
    const metresPerPixel =
      (40075016.686 * Math.cos((last.latitude * Math.PI) / 180)) / (512 * Math.pow(2, map.getZoom()));
    const diameter = Math.min((2 * last.accuracy) / metresPerPixel, 4000);
    const circle = marker.getElement().firstElementChild as HTMLElement;
    circle.style.width = circle.style.height = `${diameter}px`;
  }

  // --- the direction: the compass of the device, else the direction of the movement ---

  // the events come on Android and desktops without a prompt; iOS sends them only once the motion sensors are allowed,
  // which it asks within the tap that starts following (recent Chromium has requestPermission too, and answers alone)
  function startCompass() {
    window.addEventListener('deviceorientationabsolute', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);
    requestOrientation();
  }

  function stopCompass() {
    window.removeEventListener('deviceorientationabsolute', onOrientation);
    window.removeEventListener('deviceorientation', onOrientation);
    cancelAnimationFrame(headingFrame);
    compassHeading = null;
  }

  function onOrientation(event: DeviceOrientationEvent) {
    const ios = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    let heading: number | null = null;
    if (typeof ios === 'number') heading = ios;
    // the relative one (alpha from where the page opened) says nothing of the north
    else if (event.absolute && event.alpha !== null) heading = 360 - event.alpha;
    if (heading === null) return;
    // the screen turned (landscape): the top of the screen is no longer the top of the device
    compassHeading = (heading + (screen.orientation?.angle ?? 0)) % 360;
    compassTime = Date.now();
    cancelAnimationFrame(headingFrame);
    headingFrame = requestAnimationFrame(showHeading);
  }

  // the cone is turned with the map (rotationAlignment 'map'): a heading from the north, whatever the bearing
  function showHeading() {
    if (!marker) return;
    let heading: number | null = null;
    if (compassHeading !== null && Date.now() - compassTime < COMPASS_TIMEOUT) heading = compassHeading;
    else if (typeof last?.heading === 'number' && !isNaN(last.heading) && (last.speed ?? 0) >= HEADING_MIN_SPEED) {
      heading = last.heading;
    }
    marker.getElement().classList.toggle('with-heading', heading !== null);
    if (heading !== null) marker.setRotation(heading);
  }

  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    stopCompass();
    marker?.remove();
    marker = null;
    last = null;
    line.value = null;
    following.value = 'off';
  }

  onScopeDispose(stop);

  // the map moved away from the position: it no longer brings the map back to it
  function release() {
    if (following.value === 'centred') following.value = 'moved';
  }

  // once the map is created: the dot and the line follow it
  function attach(map: MapLibreMap) {
    map.on('movestart', (event) => event.originalEvent && release());
    map.on('zoom', sizeAccuracy);
    map.on('move', () => following.value === 'moved' && drawLine());
    if (options.follow() && options.offered()) void watchPermission();
  }

  return {
    following,
    blocked,
    line,
    centre,
    release,
    stop,
    attach,
    // the position followed, null without one yet
    position: (): [number, number] | null => (last ? [last.longitude, last.latitude] : null),
  };
}

// iOS gives the motion sensors to what asks for them within a tap
export function requestOrientation() {
  (
    globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }
  ).DeviceOrientationEvent?.requestPermission?.().catch(() => undefined);
}
