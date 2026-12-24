<template>
  <!-- a document clicked or tapped in the map, the panorama or the camera view (or ski routes, which have no page):
       what it is, a few facts, its first image; from the bottom. The title and the thumbnail are real links (long press:
       the menu of the system; Ctrl, Cmd, middle click: another tab). Its own pointers and wheel, not those of the view
       under it -->
  <section
    ref="sheetEl"
    class="document-sheet"
    :class="{ 'is-opening': opening, 'is-dragging': dragging, 'is-title-only': size === 'title' }"
    :style="style"
    :aria-label="title"
    @pointerdown.stop
    @wheel.stop
  >
    <!-- above what scrolls, and sizes the sheet (sheet-drag.ts) -->
    <div
      ref="topEl"
      class="document-sheet-top"
      @pointerdown="onPointerdown"
      @pointermove="onPointermove"
      @pointerup="onPointerup"
      @pointercancel="onPointerup"
      @click.capture="onClickCapture"
    >
      <button
        ref="handleEl"
        type="button"
        class="document-sheet-handle"
        :aria-label="$gettext('Resize the panel')"
        @click="toggle"
      />
      <div v-if="$slots.back" class="document-sheet-back"><slot name="back" /></div>
      <div class="document-sheet-head">
        <span class="document-sheet-icon" aria-hidden="true">
          <slot name="icon" />
        </span>
        <div class="document-sheet-title">
          <h2>
            <router-link v-if="to" :to="to" :target="openInNewTab ? '_blank' : undefined" @click="onLinkClick">{{
              title
            }}</router-link>
            <a v-else-if="href" :href="href" target="_blank" rel="noopener"
              >{{ title }} <fa-icon class="document-sheet-external" icon="external-link-alt"
            /></a>
            <template v-else>{{ title }}</template>
          </h2>
          <span v-if="$slots.subtitle" class="document-sheet-subtitle"><slot name="subtitle" /></span>
        </div>
        <router-link
          v-if="thumbnail && to"
          :to="to"
          :target="openInNewTab ? '_blank' : undefined"
          class="document-sheet-thumbnail"
          :aria-label="$gettext('Open the document')"
          @click="onLinkClick"
        >
          <thumbnail :img="thumbnail" size="SI" alt="" />
          <span class="document-sheet-thumbnail-open" aria-hidden="true"><fa-icon icon="external-link-alt" /></span>
        </router-link>
        <slot name="head-actions" />
        <button type="button" class="document-sheet-close" :aria-label="$gettext('Close')" @click="$emit('close')">
          <fa-icon icon="xmark" />
        </button>
      </div>
    </div>

    <div ref="bodyEl" class="document-sheet-body">
      <dl v-if="tiles?.length" class="document-sheet-facts">
        <div v-for="tile of tiles" :key="tile.key">
          <dt>{{ tile.label }}</dt>
          <dd>
            <slot name="tile-value" :tile="tile">{{ tile.value }}</slot>
          </dd>
        </div>
      </dl>

      <div v-if="$slots.meta" class="document-sheet-meta"><slot name="meta" /></div>
      <p v-if="summary" class="document-sheet-summary">{{ summary }}</p>

      <slot />

      <div v-if="$slots.actions" class="document-sheet-buttons"><slot name="actions" /></div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useTemplateRef, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import { useSheetDrag } from './sheet-drag';

import Thumbnail from '@/components/generics/Thumbnail.vue';
import type { Image } from '@/js/image-urls';
import { opensInNewTab } from '@/js/new-tab';

export type SheetTile = { key: string; label: string; value?: string };

const props = defineProps<{
  title: string;
  /** Where the document is; none for what has no page (a ski route) */
  to?: RouteLocationRaw;
  /** Its page on another site, for what has none here (a station) */
  href?: string;
  /** Up to 3 facts, shown as tiles; the `tile-value` slot draws a value that is more than text */
  tiles?: SheetTile[];
  summary?: string;
  /** The first image of the document, if it has one and it is known */
  thumbnail?: Image | null;
  /** The links open another tab (the map is told so) */
  openInNewTab?: boolean;
  /** Just opened by a tap: the click a phone sends after it must not follow a link, where the sheet now is */
  opening?: boolean;
}>();
const emit = defineEmits<{ close: []; open: [] }>();

const { size, dragging, style, onPointerdown, onPointermove, onPointerup, onClickCapture, toggle, reset } =
  useSheetDrag(
    useTemplateRef<HTMLElement>('sheetEl'),
    useTemplateRef<HTMLElement>('topEl'),
    useTemplateRef<HTMLElement>('bodyEl'),
    useTemplateRef<HTMLElement>('handleEl'),
    () => emit('close')
  );
// another summit, another area in the same sheet
watch(() => props.title, reset);

// the router follows the link itself; the parents are told when it leaves the view (the panorama closes)
function onLinkClick(event: MouseEvent) {
  if (!props.openInNewTab && !opensInNewTab(event)) emit('open');
}
</script>

<style scoped>
/* from the bottom of the view, as high as its content up to most of the view: what is under its title scrolls */
.document-sheet {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  max-width: 30rem;
  /* the size the user gave it, or the one of the map (placeSheet) */
  max-height: var(--sheet-height, var(--sheet-max-height, min(75vh, calc(100% - 1.5rem))));
  margin: 0 auto;
  overflow: hidden;
  border-radius: 16px 16px 0 0;
  background: var(--app-surface, white);
  box-shadow: 0 -2px 20px rgba(0, 0, 0, 0.25);
  color: var(--c2c-text);
  /* over views that take the pointers and forbid selecting */
  touch-action: auto;
  user-select: text;
  container-type: inline-size;
  transition: max-height 0.2s ease-out;

  /* follows the finger as it is */
  &.is-dragging {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

/* no light track over a dark sheet */
.document-sheet-body::-webkit-scrollbar-track {
  background: transparent;
}

.document-sheet-top {
  position: relative;
  flex: none;
  padding: 1.1rem 1rem 0.4rem;
  /* a finger sizes the sheet with it */
  touch-action: none;
}

/* the handle of a bottom sheet: the bar, and the room around it */
.document-sheet-handle {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  width: 100%;
  height: 1.1rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: ns-resize;

  &::before {
    content: '';
    position: absolute;
    top: 0.4rem;
    left: 50%;
    width: 2.5rem;
    height: 4px;
    transform: translateX(-50%);
    border-radius: 2px;
    background: var(--c2c-grey-lighter);
  }

  &:hover::before {
    background: var(--c2c-grey);
  }
}

.document-sheet-body {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 0;
  padding: 0.35rem 1rem var(--sheet-padding-bottom, calc(env(safe-area-inset-bottom) + 0.9rem));
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* it scrolls: its parts keep their height */
.document-sheet-body > * {
  flex-shrink: 0;
}

/* nothing of it shows, for the keyboard either; but below a low map (C2cMap.vue), where the sheet is always whole */
.document-sheet.is-title-only:not(.is-dragging, .is-below) > .document-sheet-body {
  visibility: hidden;
}

/* a narrow sheet (a phone): smaller icon and thumbnail leave their room to the title */
@container (max-width: 22rem) {
  /* the 4th fact needs room: three are enough for a phone */
  .document-sheet-facts > :nth-child(n + 4) {
    display: none;
  }

  .document-sheet-head {
    gap: 0.5rem;
  }

  .document-sheet-icon {
    width: 2rem;
    height: 2rem;
    font-size: 1rem;
  }

  .document-sheet-thumbnail {
    width: 2.75rem;
    height: 2.75rem;
  }
}

/* the way back to the list the sheet was opened from */
.document-sheet-back {
  margin-bottom: 0.25rem;
  font-size: 0.85rem;
}

.document-sheet-back :deep(button) {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-primary-text);
  font: inherit;
  cursor: pointer;
}

.document-sheet-back :deep(button:hover) {
  text-decoration: underline;
}

.document-sheet.is-opening {
  pointer-events: none;
}

.document-sheet-head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.document-sheet-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: rgba(255, 153, 51, 0.14);
  color: var(--c2c-secondary);
  font-size: 1.15rem;
}

.document-sheet-title {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;

  /* two lines at most */
  h2 {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    font-size: 1.1rem;
    font-weight: 700;
    line-height: 1.3;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  a {
    color: var(--c2c-link-text, inherit);
  }
}

/* the title leads to another site */
.document-sheet-external {
  font-size: 0.7em;
}

/* the type, the range or the date, and small facts after it: one line if it fits */
.document-sheet-subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.1rem 0.7rem;
  color: var(--c2c-grey-dark);
  font-size: 0.85rem;
  white-space: nowrap;

  > :first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.document-sheet-thumbnail {
  position: relative;
  flex: none;
  width: 3.5rem;
  height: 3.5rem;
  overflow: hidden;
  border-radius: 8px;
  background: var(--c2c-white-ter);

  :deep(img) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.document-sheet-thumbnail-open {
  position: absolute;
  right: 0.2rem;
  bottom: 0.2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.2rem;
  height: 1.2rem;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  color: white;
  font-size: 0.6rem;
}

.document-sheet-close {
  flex: none;
  align-self: flex-start;
  width: 2.5rem;
  height: 2.5rem;
  margin: -0.4rem -0.5rem 0 -0.3rem;
  border: 0;
  background: none;
  color: var(--c2c-grey);
  font-size: 1.1rem;
  cursor: pointer;
}

/* the facts, side by side: the value first, what it is under it */
.document-sheet-facts {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  margin: 0;
  border-radius: 10px;
  background: var(--c2c-white-ter);

  div {
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-end;
    gap: 0.1rem;
    padding: 0.5rem 0.7rem;
    min-width: 0;
  }

  div + div {
    border-left: 1px solid var(--app-surface, white);
  }

  dt {
    color: var(--c2c-grey-dark);
    font-size: 0.72rem;
    line-height: 1.2;
  }

  dd {
    margin: 0;
    overflow: hidden;
    font-size: 1rem;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.document-sheet-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.9rem;
  color: var(--c2c-grey-darker);
  font-size: 0.9rem;
}

/* three lines at most */
.document-sheet-summary {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--c2c-grey-darker);
  font-size: 0.9rem;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

.document-sheet-buttons {
  display: flex;
  gap: 0.6rem;

  :deep(.button) {
    flex: 1;
  }
}
</style>
