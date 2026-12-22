import { onScopeDispose, readonly, ref, watch, type Ref } from 'vue';

/** The part of the window left visible by the on-screen keyboard, in px of a `position: fixed` element. */
export type VisibleArea = { top: number; height: number };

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
      area.value = { top: viewport.offsetTop, height: viewport.height };
    }
  };

  const stop = () => {
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    area.value = null;
  };

  watch(
    active,
    (isActive) => {
      stop();
      if (isActive) {
        viewport?.addEventListener('resize', update);
        viewport?.addEventListener('scroll', update);
        update();
      }
    },
    { immediate: true }
  );

  onScopeDispose(stop);

  return readonly(area);
}
