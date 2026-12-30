<template>
  <!-- over the page, in the body: the panel of the layers that holds the gear scrolls and clips what it holds. In the
       fullscreen element when there is one, which hides all that is outside it. Not a modal dialog: the map stays usable,
       the focus goes in and comes back to the gear on Escape -->
  <teleport :to="fullscreen ?? 'body'">
    <div
      ref="popover"
      class="map-popover"
      :class="{ 'map-popover--fullscreen': fullscreen }"
      role="dialog"
      tabindex="-1"
      :aria-labelledby="titleId"
      :style="{ '--map-popover-left': `${position.left}px`, '--map-popover-top': `${position.top}px` }"
      @click.stop
    >
      <header class="map-popover-header">
        <h2 :id="titleId" class="map-popover-title">{{ title }}</h2>
        <close-button class="map-popover-close" @click="close" />
      </header>
      <slot />
    </div>
  </teleport>
</template>

<script setup lang="ts">
// A small dialog next to the element that opened it (`anchor`: its gear), as a sheet at the bottom of the screen on a phone
// (the style says which: no test of the screen here). It asks to close (`close`) on Escape, on a click or a tap outside
// it (the anchor excepted: it toggles the popover itself) and on its close button.
import { nextTick, onBeforeUnmount, onMounted, type PropType, ref, shallowRef, useTemplateRef } from 'vue';

import CloseButton from '@/components/generics/buttons/CloseButton.vue';
import { fullscreenElement, onFullscreenChange } from '@/js/fullscreen';
import { useUid } from '@/js/uid';

const props = defineProps({
  title: { type: String, required: true },
  anchor: { type: Object as PropType<HTMLElement | null>, default: null },
  // the popover goes beside this element (the panel that holds the anchor) rather than over the neighbours of the anchor
  beside: { type: Object as PropType<HTMLElement | null>, default: null },
});
const emit = defineEmits<{ close: [] }>();

const { uid } = useUid();
const titleId = `map-popover-title-${uid}`;
const popoverEl = useTemplateRef<HTMLElement>('popover');
const position = ref({ left: 0, top: 0 });
const fullscreen = shallowRef(fullscreenElement());

const MARGIN = 8;

// beside the anchor, on its right, or on its left when there is no room; kept in the window
function place() {
  const anchor = props.anchor?.getBoundingClientRect();
  const popover = popoverEl.value;
  if (!anchor || !popover) return;
  const side = props.beside?.getBoundingClientRect() ?? anchor;
  const { offsetWidth: width, offsetHeight: height } = popover;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const right = side.right + MARGIN;
  const left = right + width <= viewportWidth - MARGIN ? right : side.left - MARGIN - width;
  position.value = {
    left: Math.max(MARGIN, Math.min(left, viewportWidth - MARGIN - width)),
    top: Math.max(MARGIN, Math.min(anchor.top - MARGIN, viewportHeight - MARGIN - height)),
  };
}

function close() {
  emit('close');
}

let stopListenFullscreen: (() => void) | null = null;
async function updateFullscreen() {
  fullscreen.value = fullscreenElement();
  await nextTick();
  place();
}

function onPointerDown(event: PointerEvent) {
  const target = event.target as Node;
  if (popoverEl.value?.contains(target) || props.anchor?.contains(target)) return;
  close();
}

// the focus comes back to the anchor; the key goes no further: the panel of the layers closes on Escape too, not at the
// same time
function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  props.anchor?.focus({ preventScroll: true });
  close();
}

// its content grows once the inputs are loaded
let resizeObserver: ResizeObserver | undefined;

onMounted(async () => {
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  stopListenFullscreen = onFullscreenChange(updateFullscreen);
  // scrolled: the gear moves with its panel
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  await nextTick();
  place();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(popoverEl.value!);
  }
  popoverEl.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  document.removeEventListener('pointerdown', onPointerDown, true);
  document.removeEventListener('keydown', onKeyDown, true);
  stopListenFullscreen?.();
  window.removeEventListener('scroll', place, true);
  window.removeEventListener('resize', place);
});
</script>

<style scoped>
@import '@/assets/css/media.css';

/* over the panel of the layers (1500) and its backdrop */
.map-popover {
  position: fixed;
  top: var(--map-popover-top);
  left: var(--map-popover-left);
  z-index: 1600;
  box-sizing: border-box;
  width: 340px;
  max-width: calc(100% - 16px);
  max-height: calc(100% - 16px);
  overflow-y: auto;
  padding: 0.75rem 0.9rem;
  color: var(--c2c-text);
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--c2c-floating-radius);
  box-shadow: var(--c2c-floating-shadow);

  &:focus {
    outline: none;
  }

  /* a sheet at the bottom of the screen, over the bottom bar of the phone layout */
  @media screen and (--c2c-mobile) {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--c2c-bottom-bar-height);
    width: auto;
    max-width: none;
    max-height: 70%;
    padding-bottom: calc(0.75rem + var(--c2c-safe-area-bottom));
    border-width: 1px 0 0;
    border-radius: var(--c2c-floating-radius) var(--c2c-floating-radius) 0 0;
  }
}

/* no bottom bar in full screen: the sheet of a phone goes down to the bottom */
.map-popover--fullscreen {
  --c2c-bottom-bar-height: 0px;
}

.map-popover-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}

/* the height of the title, the cross in line with the content */
.map-popover-close {
  margin: -0.5rem -0.6rem -0.5rem 0;
}

.map-popover-title {
  flex: 1;
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
}
</style>
