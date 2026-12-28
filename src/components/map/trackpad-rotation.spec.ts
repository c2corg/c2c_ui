import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WHEEL_GESTURE_GAP, scrollPassthrough } from './scroll-passthrough';
import { SLIDE_SPEED, TWIST_THRESHOLD, trackpadRotation } from './trackpad-rotation';

let root: HTMLElement;
let mapElement: HTMLElement;
let container: HTMLElement;
let canvas: HTMLElement;
let enabled: boolean;
let zooming: boolean;
let bearing: number;
let stop: () => void;
// false: slow frames, the ease is not drawn yet
let drawn: boolean;
let rotateListeners: ((event: object) => void)[];
// the map turned, by anyone
const rotate = (eventData: object = {}) => rotateListeners.forEach((listener) => listener(eventData));
// what MapLibre would receive: its listeners are on the canvas container, in the bubbling phase
let received: string[];
let moves: { camera: Record<string, unknown>; eventData: Record<string, unknown>; by: string }[];

const move = (by: string) => (camera: { bearing: number }, eventData: Record<string, unknown>) => {
  moves.push({ camera, eventData, by });
  if (!drawn) return;
  bearing = camera.bearing;
  rotate(eventData);
};
const map = () =>
  ({
    getCanvasContainer: () => container,
    getBearing: () => bearing,
    scrollZoom: { isZooming: () => zooming },
    easeTo: move('easeTo'),
    jumpTo: move('jumpTo'),
    on: (_: string, listener: (event: object) => void) => rotateListeners.push(listener),
    off: (_: string, listener: (event: object) => void) =>
      (rotateListeners = rotateListeners.filter((other) => other !== listener)),
  }) as never;

const wheel = (deltaX: number, deltaY = 0, init: WheelEventInit = {}) => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY, ...init });
  canvas.dispatchEvent(event);
  return event;
};
const gesture = (type: string, rotation = 0) => {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { rotation });
  canvas.dispatchEvent(event);
  return event;
};
const touch = (type: string, touches: number) =>
  canvas.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: new Array(touches) }));
const pause = () => vi.advanceTimersByTime(WHEEL_GESTURE_GAP + 1);
const start = (twist: boolean) => {
  stop = trackpadRotation(map(), () => enabled, twist);
};

beforeEach(() => {
  // Date: the timeStamp of the events of jsdom
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.advanceTimersByTime(10_000);
  root = document.createElement('div');
  mapElement = document.createElement('div');
  container = document.createElement('div');
  canvas = document.createElement('canvas');
  container.append(canvas);
  mapElement.append(container);
  root.append(mapElement);
  document.body.append(root);
  received = [];
  moves = [];
  ['wheel', 'gesturestart', 'gesturechange', 'gestureend'].forEach((type) =>
    container.addEventListener(type, () => received.push(type))
  );
  enabled = true;
  zooming = false;
  bearing = 0;
  drawn = true;
  rotateListeners = [];
});

afterEach(() => {
  stop();
  root.remove();
  vi.useRealTimers();
});

describe('trackpadRotation, the slide sideways', () => {
  beforeEach(() => start(false));

  it('turns the map as a drag to the right does: fingers to the right, negative deltaX', () => {
    const event = wheel(-100);
    expect(bearing).toBe(100 * SLIDE_SPEED);
    wheel(50, 5);
    expect(bearing).toBe(50 * SLIDE_SPEED);
    expect(event.defaultPrevented).toBe(true);
    expect(received).toEqual([]);
    // one movement, which the user made
    expect(moves.at(-1)).toMatchObject({
      by: 'easeTo',
      camera: { easeId: 'trackpadRotation', essential: true },
      eventData: { originalEvent: expect.any(WheelEvent) },
    });
  });

  it('turns from the bearing of the map at the start of each gesture, its inertia included', () => {
    bearing = 40;
    wheel(-20);
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(WHEEL_GESTURE_GAP - 50);
      wheel(-20);
    }
    expect(bearing).toBe(40 + 120 * SLIDE_SPEED);
    pause();
    bearing = 100;
    wheel(-20);
    expect(bearing).toBe(100 + 20 * SLIDE_SPEED);
  });

  it('waits for a few pixels before it decides, then applies them all', () => {
    wheel(-3);
    wheel(-3);
    expect(moves).toEqual([]);
    wheel(-4);
    expect(bearing).toBe(10 * SLIDE_SPEED);
    expect(received).toEqual([]);
  });

  it('keeps a gesture whole when slow frames hold its events back', () => {
    const first = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -5 });
    const second = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -5 });
    canvas.dispatchEvent(first);
    pause();
    pause();
    canvas.dispatchEvent(second);
    expect(bearing).toBe(10 * SLIDE_SPEED);
  });

  it('leaves a slide up or down to the zoom, for the whole gesture', () => {
    const event = wheel(0, 2);
    wheel(1, 4);
    wheel(0, 20);
    wheel(-50, 1);
    expect(received).toHaveLength(4);
    expect(event.defaultPrevented).toBe(false);
    expect(moves).toEqual([]);
    // the next gesture is decided again
    pause();
    wheel(-50);
    expect(bearing).toBe(50 * SLIDE_SPEED);
  });

  it('gives a mouse wheel to the zoom at once', () => {
    wheel(0, 100);
    expect(received).toEqual(['wheel']);
  });

  it('leaves a diagonal slide to the zoom', () => {
    wheel(-20, 15);
    expect(received).toEqual(['wheel']);
    expect(moves).toEqual([]);
  });

  it('keeps turning however the gesture ends', () => {
    wheel(-20);
    wheel(0, 10);
    expect(received).toEqual([]);
    expect(bearing).toBe(20 * SLIDE_SPEED);
  });

  it('never turns with a pinch (Ctrl) or the slow zoom (Shift)', () => {
    wheel(-50, 0, { ctrlKey: true });
    wheel(-50, 0, { shiftKey: true });
    expect(received).toHaveLength(2);
    expect(moves).toEqual([]);
  });

  it('counts lines as pixels', () => {
    wheel(-2, 0, { deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(bearing).toBe(80 * SLIDE_SPEED);
  });

  it('comes back north up when the gesture ends close to it', () => {
    wheel(-100);
    wheel(90);
    expect(bearing).toBe(10 * SLIDE_SPEED);
    pause();
    expect(bearing).toBe(0);
    // further, it stays
    wheel(-100);
    pause();
    expect(bearing).toBe(100 * SLIDE_SPEED);
  });

  it('comes back north up even before its turn is drawn', () => {
    drawn = false;
    wheel(-10);
    pause();
    expect(moves.at(-1)!.camera.bearing).toBe(0);
  });

  it('leaves alone a map another has turned since', () => {
    wheel(-10);
    // the 2D view restored
    bearing = 40;
    rotate();
    pause();
    expect(bearing).toBe(40);
  });

  it('goes on from where another left the map', () => {
    wheel(-10);
    bearing = 40;
    rotate();
    wheel(-10);
    expect(bearing).toBe(40 + 10 * SLIDE_SPEED);
  });

  it('jumps during a zoom, whose frames would stop an ease, saying that the move goes on', () => {
    zooming = true;
    wheel(-100);
    expect(moves).toMatchObject([{ by: 'jumpTo', eventData: { duringZoom: true } }]);
  });

  it('leaves everything to the map when it cannot turn', () => {
    enabled = false;
    const event = wheel(-100);
    expect(received).toEqual(['wheel']);
    expect(event.defaultPrevented).toBe(false);
    expect(moves).toEqual([]);
  });

  it('does not get what the page scrolls', () => {
    const stopPassthrough = scrollPassthrough(mapElement, root, () => true);
    document.dispatchEvent(new Event('scroll'));
    wheel(-100);
    expect(moves).toEqual([]);
    stopPassthrough();
  });

  it('leaves the gesture events alone', () => {
    gesture('gesturestart');
    gesture('gesturechange', 30);
    expect(moves).toEqual([]);
  });

  it('stops', () => {
    wheel(-10);
    stop();
    pause();
    wheel(-100);
    expect(bearing).toBe(10 * SLIDE_SPEED);
    expect(received).toEqual(['wheel']);
  });
});

describe('trackpadRotation, the twist of Safari', () => {
  beforeEach(() => start(true));

  it('turns the map with the fingers, from a few degrees on, without a jump', () => {
    bearing = 30;
    gesture('gesturestart');
    gesture('gesturechange', TWIST_THRESHOLD - 1);
    expect(moves).toEqual([]);
    gesture('gesturechange', TWIST_THRESHOLD + 1);
    expect(bearing).toBe(29);
    // clockwise turns the map clockwise: the bearing decreases
    gesture('gesturechange', TWIST_THRESHOLD + 20);
    expect(bearing).toBe(10);
    // and back below the threshold, once turning
    gesture('gesturechange', 0);
    expect(bearing).toBe(30 + TWIST_THRESHOLD);
    expect(moves.at(-1)).toMatchObject({ by: 'easeTo', eventData: { originalEvent: expect.any(Event) } });
  });

  it('turns the other way', () => {
    gesture('gesturestart');
    gesture('gesturechange', -TWIST_THRESHOLD - 20);
    expect(bearing).toBe(20);
  });

  it('leaves the events to Safari, for its pinch', () => {
    const events = [gesture('gesturestart'), gesture('gesturechange', 30), gesture('gestureend', 30)];
    expect(events.some((event) => event.defaultPrevented)).toBe(false);
    expect(received).toEqual(['gesturestart', 'gesturechange', 'gestureend']);
  });

  it('comes back north up when the twist ends close to it', () => {
    gesture('gesturestart');
    gesture('gesturechange', TWIST_THRESHOLD + 3);
    gesture('gestureend', TWIST_THRESHOLD + 3);
    expect(bearing).toBe(0);
  });

  it('ignores the fingers on a screen, which MapLibre turns the map with', () => {
    touch('touchstart', 2);
    gesture('gesturestart');
    gesture('gesturechange', 30);
    expect(moves).toEqual([]);
    // the trackpad again, once they are lifted
    touch('touchend', 0);
    gesture('gesturestart');
    gesture('gesturechange', 30);
    expect(moves).toHaveLength(1);
  });

  it('leaves a slide sideways to the map, as before', () => {
    const event = wheel(-100);
    expect(received).toEqual(['wheel']);
    expect(event.defaultPrevented).toBe(false);
    expect(moves).toEqual([]);
  });

  it('does nothing when the map cannot turn', () => {
    enabled = false;
    gesture('gesturestart');
    gesture('gesturechange', 30);
    expect(moves).toEqual([]);
  });

  it('stops', () => {
    stop();
    gesture('gesturestart');
    gesture('gesturechange', 30);
    expect(moves).toEqual([]);
  });
});
