// The full screen of an element, for all that asks for it (map, flyover, panorama, image viewer). With the Fullscreen
// API (prefixed on iPad before iPadOS 16.4) where the browser has it; else (iPhone, which only has it for videos) and
// where it is refused, the element over the whole window. Either way the element has the attribute data-fullscreen
// ("window" for the latter; style with it, not :fullscreen), and onFullscreenChange tells the change.
import './fullscreen.css';

import { effectScope, shallowRef } from 'vue';

import { useEscapeLayer } from '@/js/composables/escape-layer';

// an attribute, not a class: Vue writes the whole className of an element with a bound class again when it changes
const ATTRIBUTE = 'data-fullscreen';
const WINDOW = 'window';
const LOCK_ATTRIBUTE = 'data-fullscreen-lock';
const WINDOW_EVENT = 'c2c-fullscreenchange';
const EVENTS = ['fullscreenchange', 'webkitfullscreenchange', WINDOW_EVENT];
// a browser may never answer (some embedded views): over the window after a while, in full screen if it comes later
const REQUEST_TIMEOUT = 1500;

type WebkitElement = HTMLElement & { webkitRequestFullscreen?(): void };
type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?(): void;
};

export type FullscreenOptions = {
  /** Escape leaves the full window (default): false for what closes on Escape by itself. */
  escape?: boolean;
  /** Over the window without a full screen of the browser (default): false for what covers the window already. */
  fallback?: boolean;
};

// the element over the whole window (without the Fullscreen API)
const windowElement = shallowRef<HTMLElement | null>(null);
let windowEscape = true;
// what was changed around it, given back after
let restore: (() => void) | null = null;
// the element with the class
let marked: Element | null = null;
// the last request: an older one answered late is dropped
let lastRequest = 0;
// the element last asked for, until the full screen is left; while the browser has not answered, also pending
let wanted: Element | null = null;
let pending: Element | null = null;

/** The element in the full screen of the browser. */
export const nativeFullscreenElement = (): Element | null =>
  document.fullscreenElement ?? (document as WebkitDocument).webkitFullscreenElement ?? null;

/** The element in full screen, of the browser or over the window. */
export const fullscreenElement = (): Element | null => nativeFullscreenElement() ?? windowElement.value;

/** Whether the browser has a full screen of its own for `element`: not on the iPhone, for any but a video. */
export function hasNativeFullscreen(element: Element = document.documentElement) {
  const doc = document as WebkitDocument;
  if (typeof element.requestFullscreen === 'function') return doc.fullscreenEnabled !== false;
  return !!(element as WebkitElement).webkitRequestFullscreen && doc.webkitFullscreenEnabled !== false;
}

/** Calls `listener` on each change of the full screen, until the function returned is called. */
export function onFullscreenChange(listener: () => void) {
  EVENTS.forEach((event) => document.addEventListener(event, listener));
  return () => EVENTS.forEach((event) => document.removeEventListener(event, listener));
}

function mark() {
  const element = fullscreenElement();
  if (element === marked && element?.getAttribute(ATTRIBUTE) === (element === windowElement.value ? WINDOW : ''))
    return;
  marked?.removeAttribute(ATTRIBUTE);
  element?.setAttribute(ATTRIBUTE, element === windowElement.value ? WINDOW : '');
  marked = element;
}

// before the listeners of the others (registered first): they see the class
EVENTS.forEach((event) => document.addEventListener(event, mark));

const changed = () => document.dispatchEvent(new Event(WINDOW_EVENT));

/** Whether the browser has still to answer a request for `element`, or for what holds it or is in it. */
export const isFullscreenPending = (element: Element) =>
  !!pending && (pending.contains(element) || element.contains(pending));

function leaveWindow() {
  if (!windowElement.value) return false;
  windowElement.value = null;
  restore?.();
  restore = null;
  return true;
}

function coverWindow(element: HTMLElement, { escape = true }: FullscreenOptions) {
  // removed from the page meanwhile: nothing to show
  if (!element.isConnected) return;
  leaveWindow();
  const restored: (() => void)[] = [];
  const set = (target: HTMLElement, property: string, value: string) => {
    const previous = target.style.getPropertyValue(property);
    target.style.setProperty(property, value);
    restored.push(() => target.style.setProperty(property, previous));
  };
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    // an ancestor with a z-index of its own (the map pinned to the top of a waypoint, under the navigation bar) would
    // keep the element under the bar and the menu, whatever its z-index: raised meanwhile
    if (style.zIndex && style.zIndex !== 'auto') set(parent, 'z-index', '999');
    // a query container (the public transports box) holds its fixed descendants in Safari before 18.4
    const containerType = style.getPropertyValue('container-type');
    if (containerType && containerType !== 'normal') set(parent, 'container-type', 'normal');
  }
  // the page under it does not scroll: an attribute, as others set and reset the overflow of the page (pinned map)
  const root = document.documentElement;
  root.setAttribute(LOCK_ATTRIBUTE, '');
  restore = () => {
    restored.forEach((undo) => undo());
    root.removeAttribute(LOCK_ATTRIBUTE);
  };
  windowEscape = escape;
  windowElement.value = element;
  changed();
}

/** `element` over the whole window, without the full screen of the browser. */
export function enterFullWindow(element: HTMLElement, options: FullscreenOptions = {}) {
  lastRequest++;
  wanted = element;
  pending = null;
  coverWindow(element, options);
}

// prefixed (iPad before iPadOS 16.4): no promise, events tell the answer. One request awaited, the last: a browser
// that never answers would keep the listeners of each
let prefixed: { element: Element; resolve: () => void; reject: (error: Error) => void } | null = null;
document.addEventListener('webkitfullscreenchange', () => {
  if (!prefixed || nativeFullscreenElement() !== prefixed.element) return;
  prefixed.resolve();
  prefixed = null;
});
document.addEventListener('webkitfullscreenerror', () => {
  prefixed?.reject(new Error('full screen refused'));
  prefixed = null;
});

function request(element: HTMLElement): Promise<void> {
  if (typeof element.requestFullscreen === 'function') return Promise.resolve(element.requestFullscreen());
  return new Promise((resolve, reject) => {
    prefixed = { element, resolve, reject };
    (element as WebkitElement).webkitRequestFullscreen!();
  });
}

/**
 * `element` in full screen, over the whole window where the browser has no full screen or refuses it. To be called on
 * the click itself (the browser allows it then only). Resolves to whether this request is still the current one: false
 * once left, cancelled or followed by another, and then nothing is left to do for its caller.
 */
export function enterFullscreen(element: HTMLElement, options: FullscreenOptions = {}): Promise<boolean> {
  const { fallback = true } = options;
  if (!hasNativeFullscreen(element)) {
    if (fallback) enterFullWindow(element, options);
    return Promise.resolve(true);
  }
  const id = ++lastRequest;
  wanted = pending = element;
  const answered = () => {
    if (id === lastRequest) pending = null;
  };
  return new Promise((resolve) => {
    const fallBack = () => {
      clearTimeout(timeout);
      // the same request still: the answer of the browser, if it comes late, is for this window. Nothing to cover when
      // an earlier request was granted
      if (fallback && id === lastRequest && nativeFullscreenElement() !== element) coverWindow(element, options);
      resolve(id === lastRequest);
    };
    const timeout = setTimeout(fallBack, REQUEST_TIMEOUT);
    request(element).then(
      () => {
        clearTimeout(timeout);
        answered();
        // left, or another element asked for, meanwhile
        if (wanted !== element) {
          if (nativeFullscreenElement() === element) void exitNative();
        } else if (leaveWindow()) changed();
        resolve(id === lastRequest);
      },
      () => {
        answered();
        // refused after the timeout: already over the window
        if (windowElement.value === element) {
          clearTimeout(timeout);
          resolve(id === lastRequest);
        } else fallBack();
      }
    );
  });
}

function exitNative(): Promise<void> {
  const doc = document as WebkitDocument;
  if (doc.exitFullscreen) {
    // already left by the browser
    return Promise.resolve(doc.exitFullscreen()).catch(() => undefined);
  }
  if (!doc.webkitExitFullscreen) return Promise.resolve();
  // prefixed: no promise, resolved once left, for who then shows what was hidden
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timeout);
      document.removeEventListener('webkitfullscreenchange', done);
      resolve();
    };
    const timeout = setTimeout(done, REQUEST_TIMEOUT);
    document.addEventListener('webkitfullscreenchange', done);
    doc.webkitExitFullscreen!();
  });
}

/** Drops the request for `element` the browser has not answered yet, the full screen of others left as it is. */
export function cancelFullscreen(element: Element) {
  if (!isFullscreenPending(element)) return;
  lastRequest++;
  wanted = pending = null;
}

export function exitFullscreen(): Promise<void> {
  lastRequest++;
  wanted = pending = null;
  if (leaveWindow()) changed();
  return nativeFullscreenElement() ? exitNative() : Promise.resolve();
}

// Escape leaves the full window, as the browser does with its own full screen
effectScope(true).run(() => {
  useEscapeLayer(
    () => !!windowElement.value && windowEscape,
    () => void exitFullscreen()
  );
});
