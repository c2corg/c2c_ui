<template>
  <!-- shown once the page is scrolled a screen down: back to the top of the page. It moves up over a button marked
  data-scroll-top-avoid (the More of a list) when that button comes under it.
  In the middle of the page, or of the element given as `over` -->
  <transition name="scroll-top-fade">
    <button
      v-if="visible"
      ref="button"
      type="button"
      class="scroll-top-button"
      :style="{ '--scroll-top-lift': `${lift}px`, left: center === null ? undefined : `${center}px` }"
      :title="$gettext('Back to the top')"
      :aria-label="$gettext('Back to the top')"
      @click="toTop"
    >
      <fa-icon icon="arrow-up" />
    </button>
  </transition>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';

const props = defineProps<{
  // the element to be in the middle of (a list beside a column), instead of the page
  over?: HTMLElement | null;
}>();

const visible = ref(false);
const lift = ref(0);
// the middle of the `over` element in the window, in pixels
const center = ref<number | null>(null);
const button = useTemplateRef<HTMLButtonElement>('button');
let frame = 0;
let observer: ResizeObserver | null = null;

// the space kept between the button and the one it moves up over
const GAP = 8;

// further down than a screen: the top is out of sight
function update() {
  frame = 0;
  visible.value = window.scrollY > window.innerHeight;
  if (visible.value) {
    // measured once shown
    void nextTick(place);
  }
}

// in the middle of its element, and up over the marked buttons under it: its place without the lift, compared to theirs
function place() {
  if (!button.value) {
    return;
  }
  const own = button.value.getBoundingClientRect();
  let left = own.left;
  if (props.over) {
    const over = props.over.getBoundingClientRect();
    center.value = over.left + over.width / 2;
    left = center.value - own.width / 2;
  } else {
    center.value = null;
  }
  const bottom = own.bottom + lift.value;
  const top = bottom - own.height;
  let needed = 0;
  for (const other of document.querySelectorAll('[data-scroll-top-avoid]')) {
    const rect = other.getBoundingClientRect();
    const across = rect.left < left + own.width && rect.right > left;
    if (across && rect.height && rect.top < bottom + GAP && rect.bottom > top - GAP) {
      needed = Math.max(needed, bottom - rect.top + GAP);
    }
  }
  lift.value = needed;
}

function onScroll() {
  if (!frame) {
    frame = window.requestAnimationFrame(update);
  }
}

function toTop() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  // a list longer or shorter (More, a filter) moves its button without a scroll
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(onScroll);
    observer.observe(document.body);
    if (props.over) {
      observer.observe(props.over);
    }
  }
  update();
});

// a template ref of the parent: set once the parent is mounted, after this button. Observed too: the side menu pinned
// open changes its width
watch(
  () => props.over,
  (over, former) => {
    if (former) {
      observer?.unobserve(former);
    }
    if (over) {
      observer?.observe(over);
    }
    onScroll();
  }
);

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  observer?.disconnect();
  if (frame) {
    window.cancelAnimationFrame(frame);
  }
});
</script>

<style scoped>
.scroll-top-button {
  position: fixed;
  left: 50%;
  bottom: calc(var(--c2c-bottom-bar-height) + 1rem);
  /* under the bottom bar (28) and the dialogs */
  z-index: 27;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 1px solid var(--app-border);
  border-radius: 50%;
  background: var(--app-surface);
  color: var(--c2c-text);
  font-size: 1.1rem;
  box-shadow: 0 2px 8px hsla(0, 0%, 0%, 0.15);
  cursor: pointer;
  transform: translate(-50%, calc(-1 * var(--scroll-top-lift, 0px)));
}

/* in the middle of the page beside the side menu (App.vue), as the More of the lists: over it when it comes under */
html[data-shell='desktop'] .scroll-top-button {
  left: calc(50% + var(--c2c-sidemenu-width) / 2);
}

.scroll-top-button:hover {
  background: var(--c2c-hover-background);
}

.scroll-top-button:focus-visible {
  outline: 2px solid var(--c2c-link);
  outline-offset: 2px;
}

.scroll-top-fade-enter-active,
.scroll-top-fade-leave-active {
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.scroll-top-fade-enter-from,
.scroll-top-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, calc(0.5rem - var(--scroll-top-lift, 0px)));
}

@media (prefers-reduced-motion: reduce) {
  .scroll-top-fade-enter-active,
  .scroll-top-fade-leave-active {
    transition: none;
  }
}
</style>
