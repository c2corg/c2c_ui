// The position of the device on the map, for the owner of the map: its button (MapLocateButton.vue) centres the map on
// it once, or follows it (followPosition): the map shows it (a dot, its accuracy around it, the direction the device
// points to) and keeps it in the middle, until the map is moved by hand; then the button centres it again, and a tap on
// a centred position stops following it. The owner forwards the map events (release, onMove, onZoom), and draws the
// line to the position (MapPositionLine.vue).
import { Marker } from 'maplibre-gl';
import { onBeforeUnmount, ref } from 'vue';

import type { MapShell } from './use-map-shell';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { distance } from '@/js/geo/geometry';
import { positionError } from '@/js/geolocation';
import { formatDistance } from '@/js/length-format';
import { notify } from '@/js/toast';

export type FollowState = 'off' | 'waiting' | 'centred' | 'moved';
// in pixels of the map, from its centre to the position, and the distance between them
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

const TRACKING_INITIAL_ZOOM = 12;
// closer, the line is under the dot
const POSITION_LINE_MIN_PIXELS = 30;
// the dot is 16 px wide, its border and shadow around it: the line stops just before
const POSITION_DOT_RADIUS = 13;
// the distance stays this far inside the edges of the map (pixels), its text turned along the line, else this far from
// the centre
const POSITION_LABEL_MARGIN = 30;
const POSITION_LABEL_NEAR_CENTRE = 40;
const COMPASS_TIMEOUT = 2000;
// slower, the direction of the movement given by the GPS is noise (m/s)
const HEADING_MIN_SPEED = 1;

export function useFollowPosition(
  shell: Pick<MapShell, 'map'>,
  options: {
    // follows the position, else centres the map on it once
    follow: () => boolean;
    // the map moved to the position (the owner no longer fits its documents)
    onCentre?: () => void;
    // each position, while followed
    onPosition?: (coords: GeolocationCoordinates) => void;
  }
) {
  const { $gettext, $language } = useGlobalProperties();
  const following = ref<FollowState>('off');
  // the location refused to the site: the icon is crossed out, a tap says how to allow it (and tries again)
  const blocked = ref(false);
  // when the map was moved away from the position followed
  const line = ref<PositionLine | null>(null);
  let watchId: number | null = null;
  let marker: Marker | null = null;
  let lastPosition: GeolocationCoordinates | null = null;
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

  // the button
  function toggle() {
    if (!options.follow()) {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          options.onCentre?.();
          shell.map()?.jumpTo({ center: [coords.longitude, coords.latitude], zoom: TRACKING_INITIAL_ZOOM });
        },
        () => undefined,
        { enableHighAccuracy: true }
      );
    } else if (following.value === 'moved' && lastPosition) {
      following.value = 'centred';
      line.value = null;
      centre(lastPosition);
    } else if (following.value === 'off') {
      following.value = 'waiting';
      watchId = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true });
      startCompass();
    } else {
      stop();
    }
  }

  function onPosition({ coords }: GeolocationPosition) {
    const map = shell.map();
    if (!map) return;
    const first = following.value === 'waiting';
    blocked.value = false;
    lastPosition = coords;
    options.onPosition?.(coords);
    marker ??= new Marker({ element: markerElement(), rotationAlignment: 'map', pitchAlignment: 'map' });
    marker.setLngLat([coords.longitude, coords.latitude]).addTo(map);
    onZoom();
    showHeading();
    if (first) following.value = 'centred';
    if (following.value === 'centred') centre(coords, first);
    else drawLine();
  }

  function drawLine() {
    const map = shell.map();
    if (!map || !lastPosition || following.value !== 'moved') {
      line.value = null;
      return;
    }
    const { lng, lat } = map.getCenter();
    const position: [number, number] = [lastPosition.longitude, lastPosition.latitude];
    const centre = map.project([lng, lat]);
    const dot = map.project(position);
    const pixels = Math.hypot(dot.x - centre.x, dot.y - centre.y);
    // the line stops at the edge of the dot
    const end = (pixels - POSITION_DOT_RADIUS) / pixels;
    // the distance written along the line, never upside down
    let angle = (Math.atan2(dot.y - centre.y, dot.x - centre.x) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    else if (angle < -90) angle += 180;
    // the distance in the middle of the line, else (the middle out of the map) near the centre, along the line
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const dx = dot.x - centre.x;
    const dy = dot.y - centre.y;
    const middle = { x: centre.x + (dx * end) / 2, y: centre.y + (dy * end) / 2 };
    const inside = ({ x, y }: { x: number; y: number }) =>
      x >= POSITION_LABEL_MARGIN &&
      x <= width - POSITION_LABEL_MARGIN &&
      y >= POSITION_LABEL_MARGIN &&
      y <= height - POSITION_LABEL_MARGIN;
    const label = inside(middle)
      ? middle
      : {
          x: centre.x + (dx * POSITION_LABEL_NEAR_CENTRE) / pixels,
          y: centre.y + (dy * POSITION_LABEL_NEAR_CENTRE) / pixels,
        };
    line.value =
      pixels < POSITION_LINE_MIN_PIXELS
        ? null
        : {
            x1: centre.x,
            y1: centre.y,
            x2: centre.x + dx * end,
            y2: centre.y + dy * end,
            angle,
            labelX: label.x,
            labelY: label.y,
            distance: formatDistance(distance([lng, lat], position), $language.current),
          };
  }

  // a weak signal for a while, once the position is known, does not stop following it
  function onError(error: GeolocationPositionError) {
    if (error.code === error.PERMISSION_DENIED) blocked.value = true;
    else if (lastPosition) return;
    stop();
    notify(positionError(error, $gettext), 'is-warning');
  }

  function centre(coords: GeolocationCoordinates, first = false) {
    const map = shell.map();
    options.onCentre?.();
    const center: [number, number] = [coords.longitude, coords.latitude];
    // the first time, not farther than the usual zoom of a place, nor closer than what is shown
    if (first) map?.jumpTo({ center, zoom: Math.max(map.getZoom(), TRACKING_INITIAL_ZOOM) });
    else map?.easeTo({ center, duration: 300 });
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

  // the accuracy circle, in pixels at the zoom of the map (MapLibre tiles are 512 px): on each zoom
  function onZoom() {
    const map = shell.map();
    if (!map || !lastPosition || !marker) return;
    const metresPerPixel =
      (40075016.686 * Math.cos((lastPosition.latitude * Math.PI) / 180)) / (512 * Math.pow(2, map.getZoom()));
    const diameter = Math.min((2 * lastPosition.accuracy) / metresPerPixel, 4000);
    const circle = marker.getElement().firstElementChild as HTMLElement;
    circle.style.width = circle.style.height = `${diameter}px`;
  }

  // --- the direction: the compass of the device, else the direction of the movement ---

  // the events come on Android and desktops without a prompt; iOS sends them only once the motion sensors are allowed,
  // which it asks within the tap that starts following (recent Chromium has requestPermission too, and answers alone)
  function startCompass() {
    window.addEventListener('deviceorientationabsolute', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);
    const orientation = (globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
      .DeviceOrientationEvent;
    orientation?.requestPermission?.().catch(() => undefined);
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
    else if (
      typeof lastPosition?.heading === 'number' &&
      !isNaN(lastPosition.heading) &&
      (lastPosition.speed ?? 0) >= HEADING_MIN_SPEED
    )
      heading = lastPosition.heading;
    marker.getElement().classList.toggle('with-heading', heading !== null);
    if (heading !== null) marker.setRotation(heading);
  }

  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    stopCompass();
    marker?.remove();
    marker = null;
    lastPosition = null;
    line.value = null;
    following.value = 'off';
  }

  // the map moved by the user, or by another feature (a peak shown): the position no longer kept in the middle
  function release() {
    if (following.value === 'centred') following.value = 'moved';
  }

  // before the map is removed (useMapShell, once unmounted)
  onBeforeUnmount(stop);

  return {
    following,
    blocked,
    line,
    lastPosition: () => lastPosition,
    toggle,
    stop,
    release,
    watchPermission,
    // the map events the owner forwards: 'move' and 'zoom'
    onMove: () => following.value === 'moved' && drawLine(),
    onZoom,
  };
}
