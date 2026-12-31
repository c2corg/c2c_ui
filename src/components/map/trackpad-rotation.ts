// The map turns under two fingers on a trackpad: a twist where the browser tells it (Safari's gesture events), else a
// slide sideways (the deltaX of the wheel events, which MapLibre's scroll zoom leaves aside). One or the other: a slide
// in Safari stays what it was.

import type { Map as MapLibreMap } from 'maplibre-gl';

import { WHEEL_GESTURE_GAP } from './scroll-passthrough';

// degrees of bearing per pixel slid sideways
export const SLIDE_SPEED = 0.3;
// the distance slid, in pixels, before a gesture is told to be sideways or not
export const SLIDE_LOCK_DISTANCE = 8;
// how many times further sideways than up or down a gesture goes to turn the map
const SIDEWAYS_RATIO = 2;
// the fingers of a pinch turn a little: the map turns from this many degrees of twist
export const TWIST_THRESHOLD = 5;
// north up when a gesture ends this close to it, as MapLibre's gestures (bearingSnap)
export const NORTH_SNAP = 7;
// an ease that goes on continues the movement of the previous one: one movestart and one moveend for a gesture, as long
// as its events come closer than this
const EASE_DURATION = WHEEL_GESTURE_GAP + 50;
const EASE_ID = 'trackpadRotation';
// pixels per line and per page of a wheel event (deltaMode)
const DELTA_UNITS = [1, 40, 400];

type RotatableMap = Pick<
  MapLibreMap,
  'getCanvasContainer' | 'getBearing' | 'scrollZoom' | 'easeTo' | 'jumpTo' | 'on' | 'off'
>;
// Safari's, not in the DOM types
type GestureEvent = Event & { rotation: number };

/**
 * Turns the map with the trackpad. `enabled` says whether the map can be turned now, and `twist` whether the browser
 * has the gesture events. Returns the function that stops it.
 */
export function trackpadRotation(map: RotatableMap, enabled: () => boolean, twist = 'GestureEvent' in window) {
  // under the map container: what scrollPassthrough gives to the page does not get here
  const element = map.getCanvasContainer();

  // the camera moves once per frame at most, whatever the number of events: MapLibre draws an ease on the next one
  const turnTo = (bearing: number, originalEvent: Event) => {
    if (map.scrollZoom.isZooming()) {
      // a pinch at the same time: its frames would stop an ease. It ends the movement itself: the map is told not to
      // take this moveend for the end
      map.jumpTo({ bearing }, { originalEvent, byTrackpad: true, duringZoom: true });
    } else {
      // no animation (easing), so also with reduced motion (essential)
      map.easeTo(
        { bearing, duration: EASE_DURATION, easing: () => 1, easeId: EASE_ID, essential: true },
        { originalEvent, byTrackpad: true }
      );
    }
  };

  const snapNorth = (bearing: number, originalEvent: Event) => {
    const fromNorth = ((((bearing + 180) % 360) + 360) % 360) - 180;
    if (fromNorth && Math.abs(fromNorth) < NORTH_SNAP && enabled()) turnTo(0, originalEvent);
  };

  // --- the slide ---

  let lastWheel = -Infinity;
  // decided once per gesture, inertia included
  let axis: 'turn' | 'zoom' | null = null;
  let across = 0;
  let along = 0;
  // slid sideways, not yet applied
  let pending = 0;
  let target = 0;
  let ended: ReturnType<typeof setTimeout> | undefined;

  const onWheel = (event: WheelEvent) => {
    // a pinch (ctrlKey) and the slow zoom (Shift, with which macOS also makes a wheel sideways) are never a turn
    if (event.ctrlKey || event.shiftKey || !enabled()) {
      lastWheel = -Infinity;
      return;
    }
    const unit = DELTA_UNITS[event.deltaMode] ?? 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    // when the browser got the event, not when it is handled: slow frames do not cut a gesture in pieces
    if (event.timeStamp - lastWheel > WHEEL_GESTURE_GAP) {
      axis = null;
      across = along = pending = 0;
    }
    lastWheel = event.timeStamp;
    if (axis === 'zoom') return;
    pending += dx;
    if (axis === null) {
      across += Math.abs(dx);
      along += Math.abs(dy);
      if (across + along >= SLIDE_LOCK_DISTANCE) {
        axis = across > SIDEWAYS_RATIO * along ? 'turn' : 'zoom';
        if (axis === 'zoom') return;
        target = map.getBearing();
      } else if (Math.abs(dx) <= Math.abs(dy)) {
        // MapLibre has it at once, and a mouse wheel is as before
        return;
      }
    }
    // not for the scroll zoom, nor for the browser (a swipe back in its history)
    event.preventDefault();
    event.stopPropagation();
    if (axis !== 'turn') return;
    // the fingers to the right (negative deltaX with the natural scrolling) as a drag to the right with the mouse
    target -= pending * SLIDE_SPEED;
    pending = 0;
    turnTo(target, event);
    clearTimeout(ended);
    ended = setTimeout(() => snapNorth(target, event), WHEEL_GESTURE_GAP);
  };

  // another turns the map (the 2D view restored, a drag): the slide has it no more. No snap to north, and what follows
  // starts from where that leaves the map. Not told by the bearing: slow frames may not have drawn the slide yet
  const onRotate = (event: object) => {
    if ((event as { byTrackpad?: boolean }).byTrackpad) return;
    clearTimeout(ended);
    lastWheel = -Infinity;
  };

  // --- the twist ---

  // the bearing at the start, and the rotation from which the map turns (null below the threshold)
  let gesture: { from: number; offset: number | null; to: number } | null = null;
  // iOS and iPadOS also send gesture events for fingers on the screen, which MapLibre already turns the map with
  let fingers = 0;

  const onTouch = (event: TouchEvent) => (fingers = event.touches.length);

  // the gesture events are not cancelled: Safari's pinch stays as it was
  const onGestureStart = () => {
    const from = map.getBearing();
    gesture = !fingers && enabled() ? { from, offset: null, to: from } : null;
  };

  const onGestureChange = (event: Event) => {
    if (!gesture || fingers || !enabled()) return;
    const { rotation } = event as GestureEvent;
    if (gesture.offset === null) {
      if (Math.abs(rotation) < TWIST_THRESHOLD) return;
      // no jump: the threshold is not turned
      gesture.offset = Math.sign(rotation) * TWIST_THRESHOLD;
    }
    // degrees clockwise: the map follows the fingers, so the bearing goes the other way
    gesture.to = gesture.from - (rotation - gesture.offset);
    turnTo(gesture.to, event);
  };

  const onGestureEnd = (event: Event) => {
    if (gesture && gesture.offset !== null) snapNorth(gesture.to, event);
    gesture = null;
  };

  // capture: before MapLibre's listeners on the same element
  const wheelOptions = { capture: true, passive: false };
  const touchOptions = { capture: true, passive: true };
  const touchEvents = ['touchstart', 'touchend', 'touchcancel'] as const;
  if (twist) {
    element.addEventListener('gesturestart', onGestureStart);
    element.addEventListener('gesturechange', onGestureChange);
    element.addEventListener('gestureend', onGestureEnd);
    // on the document: before anything stops them
    touchEvents.forEach((type) => document.addEventListener(type, onTouch, touchOptions));
  } else {
    element.addEventListener('wheel', onWheel, wheelOptions);
    map.on('rotate', onRotate);
  }

  return () => {
    clearTimeout(ended);
    element.removeEventListener('gesturestart', onGestureStart);
    element.removeEventListener('gesturechange', onGestureChange);
    element.removeEventListener('gestureend', onGestureEnd);
    touchEvents.forEach((type) => document.removeEventListener(type, onTouch, touchOptions));
    element.removeEventListener('wheel', onWheel, wheelOptions);
    map.off('rotate', onRotate);
  };
}
