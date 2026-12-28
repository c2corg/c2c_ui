// The sheet of the map sized by its top, as the bottom sheets of a phone: a finger drags its handle or its title, a mouse
// its handle. Up, the sheet takes the height of its content, as far as the view allows; down, it shrinks to its title,
// then closes. A click on the handle, or the keyboard, changes the size too.

import { computed, onBeforeUnmount, onMounted, type Ref, ref } from 'vue';

import { barHeight } from './sheet-scroll';

import { fullscreenElement, onFullscreenChange } from '@/js/fullscreen';

/** The size at rest: only the title, the height the style gives, or as much as the view allows */
export type SheetSize = 'title' | 'normal' | 'full';
type Heights = Record<SheetSize, number>;

// in px: less is a tap or a click
const DRAG_THRESHOLD = 6;
// in px per ms: faster is a flick, to the next size in its direction
const FLICK_SPEED = 0.4;
// in ms: a finger that stood still that long before it left does not flick
const FLICK_PAUSE = 100;
// in px: what a full sheet leaves of the view above it
const TOP_MARGIN = 8;

const SIZES: SheetSize[] = ['title', 'normal', 'full'];

/**
 * Where a sheet let go at `height` goes: `speed` is that of the finger, in px per ms, positive upwards, and `from` the
 * size it had. A size as high as the one below it (a short content) is not one.
 */
export function releasedSize(height: number, speed: number, from: SheetSize, heights: Heights): SheetSize | 'closed' {
  const sizes = SIZES.filter((size, i) => i === 0 || size === 'normal' || heights[size] > heights[SIZES[i - 1]] + 1);
  if (Math.abs(speed) >= FLICK_SPEED) {
    if (speed > 0) return sizes.find((size) => heights[size] > height) ?? sizes[sizes.length - 1];
    if (from === 'title' && height < heights.title) return 'closed';
    return [...sizes].reverse().find((size) => heights[size] < height) ?? 'closed';
  }
  if (height < heights.title / 2) return 'closed';
  const distance = (size: SheetSize) => Math.abs(heights[size] - height);
  return sizes.reduce((nearest, size) => (distance(size) < distance(nearest) ? size : nearest));
}

export function useSheetDrag(
  sheet: Ref<HTMLElement | null>,
  top: Ref<HTMLElement | null>,
  body: Ref<HTMLElement | null>,
  handle: Ref<HTMLElement | null>,
  close: () => void
) {
  const size = ref<SheetSize>('normal');
  const dragging = ref(false);
  // the height the sheet may take, in px; none: that of its style
  const limit = ref<number | null>(null);
  const style = computed(() => (limit.value === null ? undefined : { '--sheet-height': `${limit.value}px` }));

  let drag: {
    id: number;
    y: number;
    height: number;
    heights: Heights;
    lastY: number;
    time: number;
    speed: number;
  } | null = null;
  // a drag ends with a click, which is not for the link under the finger
  let dragged = false;

  // the room from the bottom of the sheet to the top of the view it is in, or the navigation bar
  function room(element: HTMLElement) {
    const navigation = fullscreenElement() ? 0 : barHeight(element, '--c2c-navbar-height');
    const view = element.offsetParent?.getBoundingClientRect().top ?? 0;
    return element.getBoundingClientRect().bottom - Math.max(navigation, view) - TOP_MARGIN;
  }

  function measure(element: HTMLElement): Heights {
    const { transition } = element.style;
    const height = element.style.getPropertyValue('--sheet-height');
    element.style.transition = 'none';
    element.style.removeProperty('--sheet-height');
    const normal = element.offsetHeight;
    const title = top.value?.offsetHeight ?? 0;
    const full = Math.max(normal, Math.min(title + (body.value?.scrollHeight ?? 0), room(element)));
    if (height) element.style.setProperty('--sheet-height', height);
    // applied before the transition is back
    void element.offsetHeight;
    element.style.transition = transition;
    return { title: Math.min(title, normal), normal, full };
  }

  function setSize(value: SheetSize, heights?: Heights) {
    const element = sheet.value;
    size.value = value;
    if (!element || value === 'normal') {
      limit.value = null;
      return;
    }
    if (value === 'title') {
      if (body.value) body.value.scrollTop = 0;
      limit.value = (heights ?? measure(element)).title;
    } else {
      // not the height of the content, which may still be loading
      limit.value = room(element);
    }
  }

  // a sheet that hangs below its map has no handle: the page scrolls
  const sizable = () => !!handle.value && getComputedStyle(handle.value).display !== 'none';

  function onPointerdown(event: PointerEvent) {
    dragged = false;
    if (drag || !event.isPrimary || event.button > 0 || !sheet.value || !sizable()) return;
    const mouse = event.pointerType === 'mouse';
    // a mouse selects the text of the title
    if (mouse && !handle.value!.contains(event.target as Node)) return;
    if (mouse) handle.value!.setPointerCapture?.(event.pointerId);
    drag = {
      id: event.pointerId,
      y: event.clientY,
      height: sheet.value.offsetHeight,
      heights: measure(sheet.value),
      lastY: event.clientY,
      time: event.timeStamp,
      speed: 0,
    };
  }

  function onPointermove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const up = drag.y - event.clientY;
    if (!dragging.value && Math.abs(up) < DRAG_THRESHOLD) return;
    dragging.value = dragged = true;
    const elapsed = event.timeStamp - drag.time;
    if (elapsed > 0) {
      drag.speed = (drag.lastY - event.clientY) / elapsed;
      drag.lastY = event.clientY;
      drag.time = event.timeStamp;
    }
    limit.value = Math.round(Math.max(0, Math.min(drag.height + up, drag.heights.full)));
  }

  function onPointerup(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const { heights, speed, time } = drag;
    drag = null;
    if (!dragging.value) return;
    dragging.value = false;
    const flick = event.type === 'pointerup' && event.timeStamp - time < FLICK_PAUSE ? speed : 0;
    const released = releasedSize(limit.value ?? heights.normal, flick, size.value, heights);
    if (released === 'closed') close();
    else setSize(released, heights);
  }

  function onClickCapture(event: MouseEvent) {
    if (!dragged) return;
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
  }

  // the click on the handle, and its keys: larger if there is more to show, or back
  function toggle() {
    if (!sheet.value) return;
    if (size.value !== 'normal') return setSize('normal');
    const heights = measure(sheet.value);
    setSize(heights.full > heights.normal + 1 ? 'full' : 'title', heights);
  }

  const reset = () => setSize('normal');
  // the room changes with the window, and with the full screen (over the window, it is not resized)
  let stopListenFullscreen: (() => void) | null = null;
  onMounted(() => {
    window.addEventListener('resize', reset);
    stopListenFullscreen = onFullscreenChange(reset);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('resize', reset);
    stopListenFullscreen?.();
  });

  return { size, dragging, style, onPointerdown, onPointermove, onPointerup, onClickCapture, toggle, reset };
}
