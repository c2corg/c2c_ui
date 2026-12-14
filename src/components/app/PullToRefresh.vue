<template>
  <!-- the arrow that follows the finger pulling the top of the page, then turns while the page refreshes -->
  <div class="pull-to-refresh" :class="{ 'is-pulling': pulling }" :style="indicatorStyle" aria-hidden="true">
    <fa-icon
      :icon="refreshing ? 'rotate' : 'arrow-down'"
      :spin="refreshing && !reducedMotion"
      :class="{ 'is-ready': ready }"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import { pullRefresh } from '@/js/composables/pull-refresh';

// how far to pull to refresh, and how far the arrow follows
const THRESHOLD = 70;
const MAX_PULL = 110;
// the arrow turns until the page is refreshed, as the browser's does; a refresh stuck longer than that leaves it
const MAX_SPIN_MS = 30000;

const pulling = ref(false);
const refreshing = ref(false);
const pullY = ref(0);
let startY = 0;

const ready = computed(() => pullY.value >= THRESHOLD);
const indicatorStyle = computed(() => {
  if (refreshing.value) {
    return { transform: `translate(-50%, ${THRESHOLD * 0.6}px)`, opacity: 1 };
  }
  if (pulling.value) {
    const y = Math.min(pullY.value, MAX_PULL);
    return { transform: `translate(-50%, ${y * 0.6}px)`, opacity: Math.min(1, y / THRESHOLD) };
  }
  return { transform: 'translate(-50%, -40px)', opacity: 0 };
});

// a finger dragging a map pans it, even down from the top of the page
// the image viewer covers the page: a finger there swipes or pans a zoomed image, the arrow would be hidden under it
// a finger dragged on the chart of the statistics of an outing moves its cursor
// a finger on the slope of the ski game (src/views/SchussView.vue) steers the skier
const NO_PULL_SELECTOR = '.c2c-map, .image-viewer, .statistics-chart-graph, .schuss';

const atTop = () => (document.scrollingElement?.scrollTop ?? window.scrollY) <= 0;

// the top bar of the phone (src/components/app/MobileTopBar.vue), and its search with the results under it
const TOP_BAR_SELECTOR = '.mobile-top-bar';
const SEARCH_SELECTOR = '.search-wrap';

// a finger in a box of its own pulls that box, not the page: a list that scrolls in the page (the tracker
// activities), or a layer over the page (a modal, the quick search results filling the screen, the bottom bar)
function inOwnBox(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false;
  }
  if (target.closest(NO_PULL_SELECTOR)) {
    return true;
  }
  for (let element: Element | null = target; element && element !== document.body; element = element.parentElement) {
    const { overflowY, position } = getComputedStyle(element);
    if (position === 'fixed') {
      // the top bar is the top of the page, as long as the quick search does not fill the screen from it
      return !(element.matches(TOP_BAR_SELECTOR) && !element.querySelector(SEARCH_SELECTOR));
    }
    if (/auto|scroll|overlay/.test(overflowY) && element.scrollHeight > element.clientHeight) {
      return true;
    }
  }
  return false;
}

function onTouchStart(event: TouchEvent) {
  if (refreshing.value || !atTop() || event.touches.length !== 1 || inOwnBox(event.target)) {
    return;
  }
  startY = event.touches[0].clientY;
  pulling.value = true;
  pullY.value = 0;
}

function onTouchMove(event: TouchEvent) {
  if (!pulling.value) {
    return;
  }
  const dy = event.touches[0].clientY - startY;
  if (dy < 0 || !atTop()) {
    // the page scrolls down: not a pull
    pulling.value = false;
    return;
  }
  pullY.value = dy;
}

async function onTouchEnd() {
  if (!pulling.value) {
    return;
  }
  pulling.value = false;
  if (!ready.value) {
    return;
  }
  pullY.value = 0;
  refreshing.value = true;
  await Promise.race([pullRefresh(), new Promise((resolve) => setTimeout(resolve, MAX_SPIN_MS))]);
  refreshing.value = false;
}

// the only way to refresh the installed app: kept, without its arrow turning
// a touch the system took back (a scroll, a call): no refresh
function onTouchCancel() {
  pulling.value = false;
  pullY.value = 0;
}

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

onMounted(() => {
  // the top of the page pulled down shows the arrow, it does not stretch the page
  document.documentElement.style.overscrollBehaviorY = 'contain';
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  window.addEventListener('touchend', onTouchEnd);
  window.addEventListener('touchcancel', onTouchCancel);
});

onBeforeUnmount(() => {
  document.documentElement.style.overscrollBehaviorY = '';
  window.removeEventListener('touchstart', onTouchStart);
  window.removeEventListener('touchmove', onTouchMove);
  window.removeEventListener('touchend', onTouchEnd);
  window.removeEventListener('touchcancel', onTouchCancel);
});
</script>

<style scoped>
.pull-to-refresh {
  position: fixed;
  top: calc(52px + env(safe-area-inset-top));
  left: 50%;
  /* above the top bar (MobileTopBar.vue, 28) and its search results, which can leave some page below them to pull */
  z-index: 29;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--app-surface);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  color: var(--c2c-primary-text);
  pointer-events: none;
  transition:
    transform 0.18s ease,
    opacity 0.18s ease;

  /* follows the finger as it is, no smoothing */
  &.is-pulling {
    transition: none;
  }

  .is-ready {
    transform: rotate(180deg);
    transition: transform 0.15s;
  }
}
</style>
