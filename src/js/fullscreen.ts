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

function leaveWindow() {
  if (!windowElement.value) return false;
  windowElement.value = null;
  restore?.();
  restore = null;
  return true;
}

function coverWindow(element: HTMLElement, { escape = true }: FullscreenOptions) {
  leaveWindow();
  // an ancestor with a z-index of its own (the map pinned to the top of a waypoint, under the navigation bar) would
  // keep the element under the bar and the menu, whatever its z-index: raised meanwhile
  const raised: { element: HTMLElement; zIndex: string }[] = [];
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { zIndex } = getComputedStyle(parent);
    if (!zIndex || zIndex === 'auto') continue;
    raised.push({ element: parent, zIndex: parent.style.zIndex });
    parent.style.zIndex = '999';
  }
  // the page under it does not scroll
  const root = document.documentElement;
  const { overflow } = root.style;
  root.style.overflow = 'hidden';
  restore = () => {
    raised.forEach(({ element, zIndex }) => (element.style.zIndex = zIndex));
    root.style.overflow = overflow;
  };
  windowEscape = escape;
  windowElement.value = element;
  changed();
}

/** `element` over the whole window, without the full screen of the browser. */
export function enterFullWindow(element: HTMLElement, options: FullscreenOptions = {}) {
  lastRequest++;
  coverWindow(element, options);
}

/**
 * `element` in full screen, over the whole window where the browser has no full screen or refuses it. To be called on
 * the click itself (the browser allows it then only).
 */
export function enterFullscreen(element: HTMLElement, options: FullscreenOptions = {}): Promise<void> {
  const { fallback = true } = options;
  if (!hasNativeFullscreen(element)) {
    if (fallback) enterFullWindow(element, options);
    return Promise.resolve();
  }
  const request = ++lastRequest;
  if (!element.requestFullscreen) {
    // prefixed: no promise
    (element as WebkitElement).webkitRequestFullscreen!();
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const fallBack = () => {
      clearTimeout(timeout);
      // the same request still: the answer of the browser, if it comes late, is for this window
      if (fallback && request === lastRequest) coverWindow(element, options);
      resolve();
    };
    const timeout = setTimeout(fallBack, REQUEST_TIMEOUT);
    Promise.resolve(element.requestFullscreen()).then(
      () => {
        clearTimeout(timeout);
        // left or replaced meanwhile
        if (request !== lastRequest) {
          if (nativeFullscreenElement() === element) void exitNative();
        } else if (leaveWindow()) changed();
        resolve();
      },
      () => {
        // refused after the timeout: already over the window
        if (windowElement.value === element) resolve();
        else fallBack();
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
  doc.webkitExitFullscreen?.();
  return Promise.resolve();
}

export function exitFullscreen(): Promise<void> {
  lastRequest++;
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
