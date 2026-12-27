<template>
  <!-- the activities in one button: it unrolls them over what follows, to choose several -->
  <div ref="root" class="activity-picker no-print" @keydown.esc="closeToTrigger" @focusout="onFocusOut">
    <button
      ref="trigger"
      type="button"
      class="picker-trigger"
      :class="{ 'is-covered': isOpen }"
      :aria-expanded="isOpen"
      :aria-label="summary"
      :title="summary"
      data-test="picker-trigger"
      @click="open"
    >
      <!-- none selected is all of them: a few overlap, to tell what the button opens -->
      <span v-if="!selected.length" class="stack">
        <span
          v-for="(activity, index) of previewed"
          :key="activity"
          class="disc"
          :style="{ zIndex: previewed.length - index }"
        >
          <icon-activity :activity="activity" />
        </span>
      </span>
      <template v-else>
        <span v-for="activity of selected.slice(0, max)" :key="activity" class="disc is-on">
          <icon-activity :activity="activity" />
        </span>
        <span v-if="selected.length > max" class="more">+{{ selected.length - max }}</span>
      </template>
      <fa-icon icon="chevron-right" class="chevron" />
    </button>

    <div v-if="isOpen" ref="panel" class="picker-panel" role="group" :aria-label="$gettext('Activities')">
      <div class="items">
        <button
          v-for="activity of activities"
          :key="activity"
          type="button"
          class="item"
          :aria-pressed="selected.includes(activity)"
          :aria-label="$gettext(activity, 'activities')"
          :title="$gettext(activity, 'activities')"
          :data-activity="activity"
          @click="toggle(activity)"
        >
          <span class="disc" :class="{ 'is-on': selected.includes(activity) }">
            <icon-activity :activity="activity" />
          </span>
        </button>
        <button v-if="selected.length" type="button" class="button is-small is-text" data-test="all" @click="clear">
          {{ $gettext('All') }}
        </button>
        <close-button @click="closeToTrigger" />
      </div>
      <!-- a finger has no hover: the name of the activity it just touched -->
      <p class="touched" aria-live="polite">
        <template v-if="touched">
          <fa-icon :icon="selected.includes(touched) ? 'check' : 'minus'" />
          {{ $gettext(touched, 'activities') }}
        </template>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue';

import CloseButton from '@/components/generics/buttons/CloseButton.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    // what can be chosen, in this order
    activities?: string[];
    // what overlaps on the button when none is selected
    preview?: string[];
    // how many of the selected ones the button shows, the others are counted
    max?: number;
  }>(),
  {
    activities: () => constants.activities,
    preview: () => ['skitouring', 'rock_climbing', 'hiking', 'mountain_biking'],
    max: 2,
  }
);
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const { $gettext } = useGlobalProperties();

// in the order of the list, whatever the order they were chosen in
const selected = computed(() => props.activities.filter((activity) => props.modelValue.includes(activity)));
const previewed = computed(() => props.preview.filter((activity) => props.activities.includes(activity)));

const summary = computed(() =>
  selected.value.length
    ? selected.value.map((activity) => $gettext(activity, 'activities')).join(', ')
    : $gettext('Activities')
);

const root = useTemplateRef<HTMLElement>('root');
const trigger = useTemplateRef<HTMLButtonElement>('trigger');
const panel = useTemplateRef<HTMLElement>('panel');

const isOpen = ref(false);
const touched = ref<string | null>(null);

function toggle(activity: string) {
  touched.value = activity;
  const value = props.modelValue.includes(activity)
    ? props.modelValue.filter((a) => a !== activity)
    : [...props.modelValue, activity];
  emit('update:modelValue', value);
}

function clear() {
  touched.value = null;
  emit('update:modelValue', []);
}

// the panel starts on the button, and moves left of it when the window has no room on its right
const MARGIN = 8;
function place() {
  const element = panel.value;
  if (!element) {
    return;
  }
  const width = document.documentElement.clientWidth;
  element.style.left = '0px';
  element.style.maxWidth = `${width - 2 * MARGIN}px`;
  const box = element.getBoundingClientRect();
  const overflow = box.right - (width - MARGIN);
  if (overflow > 0) {
    element.style.left = `${-Math.min(overflow, box.left - MARGIN)}px`;
  }
}

// a scroll of the user folds the panel, not a shaky finger. The wheel and the finger, not the scroll event: the
// results that reload under the panel scroll by themselves
const SCROLL_TOLERANCE = 40;
// a wheel counts in pixels, in lines or in pages: about the pixels of each
const LINE_HEIGHT = 16;
let wheeled = 0;
let touchStart: number | null = null;

const isOutside = (target: EventTarget | null) => !root.value?.contains(target as Node);

function onClickOutside(event: Event) {
  if (isOutside(event.target)) {
    close();
  }
}

function onWheel(event: Event) {
  if (isOutside(event.target)) {
    const { deltaY, deltaMode } = event as WheelEvent;
    const unit = [1, LINE_HEIGHT, window.innerHeight][deltaMode];
    wheeled += Math.abs(deltaY) * unit;
    if (wheeled > SCROLL_TOLERANCE) {
      close();
    }
  }
}

function onTouchStart(event: Event) {
  touchStart = isOutside(event.target) ? (event as TouchEvent).touches[0].clientY : null;
}

function onTouchMove(event: Event) {
  if (touchStart !== null && Math.abs((event as TouchEvent).touches[0].clientY - touchStart) > SCROLL_TOLERANCE) {
    close();
  }
}

// capture: what stops its own events (the map) still folds the panel
const listeners = [
  ['click', onClickOutside],
  ['wheel', onWheel],
  ['touchstart', onTouchStart],
  ['touchmove', onTouchMove],
] as [string, (event: Event) => void][];

function listen(on: boolean) {
  for (const [type, listener] of listeners) {
    const options = { capture: true, passive: true };
    if (on) {
      document.addEventListener(type, listener, options);
    } else {
      document.removeEventListener(type, listener, options);
    }
  }
  if (on) {
    window.addEventListener('resize', place);
  } else {
    window.removeEventListener('resize', place);
  }
}

async function open() {
  touched.value = null;
  wheeled = 0;
  touchStart = null;
  isOpen.value = true;
  listen(true);
  await nextTick();
  place();
  // the keyboard goes on from the first activity
  panel.value?.querySelector<HTMLElement>('.item')?.focus({ preventScroll: true });
}

function close() {
  isOpen.value = false;
  listen(false);
}

async function closeToTrigger() {
  if (!isOpen.value) {
    return;
  }
  close();
  await nextTick();
  trigger.value?.focus({ preventScroll: true });
}

// tabbing out folds; a click that gives no focus has no relatedTarget, and is the business of onClickOutside
function onFocusOut(event: FocusEvent) {
  if (event.relatedTarget && isOutside(event.relatedTarget)) {
    close();
  }
}

onBeforeUnmount(() => listen(false));
</script>

<style scoped>
.activity-picker {
  position: relative;
  display: inline-flex;
}

.picker-trigger,
.item {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  user-select: none;
}

.picker-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  /* a page with smaller controls sets the --picker-* variables on the component */
  min-height: var(--picker-height, 2.75rem);
  padding: var(--picker-padding, 0.25rem) 0.75rem var(--picker-padding, 0.25rem) 0.25rem;
  border: 1px solid var(--app-border);
  border-radius: var(--picker-radius, 999px);
  background: var(--app-surface);

  &:hover {
    background: linear-gradient(var(--app-hover), var(--app-hover)), var(--app-surface);
  }

  &.is-covered {
    visibility: hidden;
  }
}

/* as in InputActivity: the icon is a disc with the pictogram cut out, the white behind it is the pictogram */
.disc {
  display: block;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background: white;
  box-shadow: 1px 1px 4px grey;
  color: #888;
  font-size: 2.25rem;
  line-height: 1;

  /* the disc of the icon is 56 of its 64 units */
  svg {
    display: block;
    width: 1em;
    height: 1em;
    transform: scale(1.143);
  }

  &.is-on {
    color: var(--c2c-primary);
  }
}

/* the discs of the closed button */
.picker-trigger .disc {
  width: var(--picker-disc, 2.25rem);
  height: var(--picker-disc, 2.25rem);
  font-size: var(--picker-disc, 2.25rem);
}

.stack {
  display: flex;
  /* the z-index of the discs stays in the stack */
  isolation: isolate;

  .disc {
    position: relative;
    box-shadow:
      0 0 0 2px var(--app-surface),
      2px 0 4px 2px rgba(0, 0, 0, 0.3);
  }

  .disc + .disc {
    margin-left: calc(-1 * var(--picker-overlap, 0.875rem));
  }
}

.more {
  color: var(--c2c-link-text);
  font-weight: 600;
}

.chevron {
  color: var(--app-text-muted);
}

.picker-panel {
  position: absolute;
  top: 0;
  left: 0;
  /* over the page and the controls of its map, under the navigation */
  z-index: 10;
  width: max-content;
  padding: 0 0.25rem;
  background: var(--app-surface);
  color: var(--c2c-text);
  border-radius: 1.5rem;
  box-shadow: var(--c2c-floating-shadow);
}

.items {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

/* a finger needs 44px */
.item {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  animation: unroll 200ms backwards;
}

.item:hover .disc {
  box-shadow: 2px 2px 6px grey;
}

/* a transform, not a margin: place() measures the panel as the animation starts, it must have its full width */
@keyframes unroll {
  from {
    transform: translateX(-2rem);
    opacity: 0.3;
  }
}

@media (prefers-reduced-motion: reduce) {
  .item {
    animation: none;
  }
}

.touched {
  padding: 0 0.75rem 0.375rem;
  font-size: 0.75rem;
  color: var(--app-text-muted);
}

.touched:empty {
  display: none;
}

/* a glow is wrong on a dark surface: a thin outline instead */
@media screen {
  html[data-theme='dark'] .item .disc {
    box-shadow: 0 0 0 1px var(--app-dark-border);
  }

  html[data-theme='dark'] .item:hover .disc {
    box-shadow: 0 0 0 2px var(--c2c-grey);
  }
}
</style>
