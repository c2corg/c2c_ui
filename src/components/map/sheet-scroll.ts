// The page scrolled so that the map stays in sight beside what was opened on it.
// The sheet of a document hangs below a low map, or is at the bottom of a larger one: either may be under the window, or
// under the tab bar of a phone. The page scrolls to show it whole,
// but never so far that the map leaves the top of the window: the map is what the sheet is about.
// The layer panel of a low map on a phone covers the bottom of the window: the page scrolls to show the map above it.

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

/**
 * How far the page scrolls so that the map shows above a panel at the bottom of the window: down until the bottom of
 * the map is above the panel, as far as its top reaching `topOffset` (the navigation); up (negative) when its top is
 * above.
 */
export function panelScrollDelta(mapTop: number, mapBottom: number, panelTop: number, topOffset: number) {
  return Math.min(Math.max(0, mapBottom - panelTop), mapTop - topOffset);
}

// a CSS variable of the app that is a length (the fixed bars of the navigation), in px
export function barHeight(reference: HTMLElement, variable: string) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:var(${variable}, 0px)`;
  reference.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

// scrolls the page by what `delta` says, again each time `element` changes size, until the user scrolls or touches the
// page. Returns the function that stops it
function followScroll(element: HTMLElement, delta: () => number) {
  const smooth = !prefersReducedMotion();
  const scroll = () => {
    const top = delta();
    if (top) window.scrollBy?.({ top, behavior: smooth ? 'smooth' : 'auto' });
  };

  const observer = new ResizeObserver(scroll);
  const timer = setTimeout(stop, FOLLOW_DURATION);
  function stop() {
    clearTimeout(timer);
    observer.disconnect();
    USER_EVENTS.forEach((type) => window.removeEventListener(type, stop, true));
  }

  observer.observe(element);
  USER_EVENTS.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }));
  scroll();
  return stop;
}

/**
 * Scrolls the page to the whole sheet, again each time the sheet grows, until the user scrolls or touches the page.
 * Returns the function that stops it.
 */
export function followSheet(sheet: HTMLElement, map: HTMLElement) {
  const topOffset = barHeight(map, '--c2c-navbar-height');
  // the tab bar of a phone covers the bottom of the window
  const bottomOffset = barHeight(map, '--c2c-bottom-bar-height');
  return followScroll(sheet, () =>
    sheetScrollDelta(
      sheet.getBoundingClientRect().bottom,
      map.getBoundingClientRect().top,
      window.innerHeight - bottomOffset,
      topOffset
    )
  );
}

/** Scrolls the page to show the map above a panel fixed at the bottom of the window, as followSheet does for a sheet. */
export function revealMap(panel: HTMLElement, map: HTMLElement) {
  const topOffset = barHeight(map, '--c2c-navbar-height');
  return followScroll(panel, () => {
    const { top, bottom } = map.getBoundingClientRect();
    return panelScrollDelta(top, bottom, panel.getBoundingClientRect().top, topOffset);
  });
}
