import { onScopeDispose, readonly, ref, watch, type Ref } from 'vue';

/** The part of the window left visible by the on-screen keyboard, in px of a `position: fixed` element. */
export type VisibleArea = { top: number; height: number };

// an on-screen keyboard is higher than that, the address bar of a browser is not
const KEYBOARD_MIN_HEIGHT = 100;

// the height of the page without a keyboard, for this width of the window (another one: the phone was turned)
let atRest = { width: 0, height: 0 };

/**
 * The part of the window left visible by the on-screen keyboard, now; null if the browser does not tell it.
 *
 * Chrome on Android (seen in 159) gives a wrong height when the keyboard opens while its address bar is hidden: the bar
 * comes back, but its height (56px) stays counted as visible, until the keyboard closes. The height of the page
 * (clientHeight), which a keyboard over the page never changes, is then too large by as much: this tells the error. To
 * be called without a keyboard first, to know that height.
 */
export function readVisibleArea(): VisibleArea | null {
  const viewport = window.visualViewport;
  if (!viewport) {
    return null;
  }
  const { offsetTop: top, height } = viewport;
  const page = { width: window.innerWidth, height: document.documentElement.clientHeight };
  const keyboard = window.innerHeight - top - height * (viewport.scale ?? 1) > KEYBOARD_MIN_HEIGHT;
  if (!keyboard) {
    atRest = page;
    return { top, height };
  }
  const excess = page.width === atRest.width ? page.height - atRest.height : 0;
  return { top, height: excess > 0 && excess < KEYBOARD_MIN_HEIGHT ? height - excess : height };
}

// the sizes may still change after the last event, while the address bar slides in
const SETTLED_MS = 300;

/**
 * The visible part of the window while `active`, null otherwise (or if the browser does not tell it).
 *
 * The on-screen keyboard does not resize the window, so not a fixed element of 100% height either: it only shrinks the
 * visual viewport, which the browser then moves over the page, the top of the element going out of the screen.
 */
export function useVisibleArea(active: Ref<boolean>) {
  const area = ref<VisibleArea | null>(null);
  const viewport = window.visualViewport;

  const update = () => {
    // zoomed with the fingers: the reader moves over the page, nothing has to follow
    if (viewport && viewport.scale <= 1.01) {
      area.value = readVisibleArea();
    }
  };

  let settled: ReturnType<typeof setTimeout> | undefined;
  const onChange = () => {
    update();
    clearTimeout(settled);
    settled = setTimeout(update, SETTLED_MS);
  };

  const stop = () => {
    clearTimeout(settled);
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
    area.value = null;
  };

  watch(
    active,
    (isActive) => {
      stop();
      if (isActive) {
        viewport?.addEventListener('resize', onChange);
        viewport?.addEventListener('scroll', onChange);
        update();
      }
    },
    { immediate: true }
  );

  onScopeDispose(stop);

  return readonly(area);
}
