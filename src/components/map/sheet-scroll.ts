// The sheet of a document hangs below a low map, where it may be under the window. The page scrolls to show it whole,
// but never so far that the map leaves the top of the window: the map is what the sheet is about.

import { prefersReducedMotion } from '@/js/reduced-motion';

// the room kept under the sheet
const BOTTOM_MARGIN = 12;
// the sheet grows as the full document comes: the page follows it for this long, unless the user takes over
const FOLLOW_DURATION = 2500;
const USER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * How far the page scrolls down (0 if it need not): until the bottom of the sheet shows, or until the top of the map
 * reaches `topOffset` (the navigation), whichever comes first.
 */
export function sheetScrollDelta(sheetBottom: number, mapTop: number, viewportHeight: number, topOffset: number) {
  const sheetOverflow = sheetBottom + BOTTOM_MARGIN - viewportHeight;
  const mapRoom = mapTop - topOffset;
  return Math.max(0, Math.min(sheetOverflow, mapRoom));
}

// a CSS variable of the app that is a length (the fixed bars of the navigation), in px
function barHeight(reference: HTMLElement, variable: string) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:var(${variable}, 0px)`;
  reference.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

/**
 * Scrolls the page to the whole sheet, again each time the sheet grows, until the user scrolls or touches the page.
 * Returns the function that stops it.
 */
export function followSheet(sheet: HTMLElement, map: HTMLElement) {
  const smooth = !prefersReducedMotion();
  const topOffset = barHeight(map, '--c2c-navbar-height');
  // the tab bar of a phone covers the bottom of the window
  const bottomOffset = barHeight(map, '--c2c-bottom-bar-height');

  const scroll = () => {
    const delta = sheetScrollDelta(
      sheet.getBoundingClientRect().bottom,
      map.getBoundingClientRect().top,
      window.innerHeight - bottomOffset,
      topOffset
    );
    if (delta > 0) window.scrollBy?.({ top: delta, behavior: smooth ? 'smooth' : 'auto' });
  };

  const observer = new ResizeObserver(scroll);
  const timer = setTimeout(stop, FOLLOW_DURATION);
  function stop() {
    clearTimeout(timer);
    observer.disconnect();
    USER_EVENTS.forEach((type) => window.removeEventListener(type, stop, true));
  }

  observer.observe(sheet);
  USER_EVENTS.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }));
  scroll();
  return stop;
}
