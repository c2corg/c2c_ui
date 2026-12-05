<template>
  <!-- a document tapped in the map, the panorama or the camera view: what it is, a few facts, its first image; from
       the bottom. The title and the thumbnail are real links (long press: the menu of the system; Ctrl, Cmd, middle
       click: another tab). Its own pointers and wheel, not those of the view under it -->
  <section class="document-sheet" :class="{ 'is-opening': opening }" :aria-label="title" @pointerdown.stop @wheel.stop>
    <div class="document-sheet-head">
      <span class="document-sheet-icon" aria-hidden="true">
        <slot name="icon" />
      </span>
      <div class="document-sheet-title">
        <h2>
          <router-link :to="to" :target="openInNewTab ? '_blank' : undefined" @click="onLinkClick">{{
            title
          }}</router-link>
        </h2>
        <span v-if="$slots.subtitle" class="document-sheet-subtitle"><slot name="subtitle" /></span>
      </div>
      <router-link
        v-if="thumbnail"
        :to="to"
        :target="openInNewTab ? '_blank' : undefined"
        class="document-sheet-thumbnail"
        :aria-label="$gettext('Open the document')"
        @click="onLinkClick"
      >
        <thumbnail :img="thumbnail" size="SI" alt="" />
        <span class="document-sheet-thumbnail-open" aria-hidden="true"><fa-icon icon="external-link-alt" /></span>
      </router-link>
      <button type="button" class="document-sheet-close" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>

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
  </section>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';

import Thumbnail from '@/components/generics/Thumbnail.vue';
import type { Image } from '@/js/image-urls';
import { opensInNewTab } from '@/js/new-tab';

export type SheetTile = { key: string; label: string; value?: string };

const props = defineProps<{
  title: string;
  /** Where the document is */
  to: RouteLocationRaw;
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

// the router follows the link itself; the parents are told when it leaves the view (the panorama closes)
function onLinkClick(event: MouseEvent) {
  if (!props.openInNewTab && !opensInNewTab(event)) emit('open');
}
</script>

<style scoped>
.document-sheet {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-width: 30rem;
  max-height: 80%;
  margin: 0 auto;
  padding: 1rem 1.1rem calc(env(safe-area-inset-bottom) + 1.2rem);
  overflow-y: auto;
  border-radius: 16px 16px 0 0;
  background: var(--app-surface, white);
  box-shadow: 0 -4px 18px rgba(0, 0, 0, 0.3);
  color: var(--c2c-text);
  /* over views that take the pointers and forbid selecting */
  touch-action: auto;
  user-select: text;
}

.document-sheet.is-opening {
  pointer-events: none;
}

.document-sheet-head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.document-sheet-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--c2c-white-ter);
}

.document-sheet-title {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
  }

  a {
    color: var(--c2c-link, inherit);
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
  width: 2.75rem;
  height: 2.75rem;
  margin: -0.5rem -0.6rem 0 0;
  border: 0;
  background: none;
  color: inherit;
  font-size: 1.1rem;
  cursor: pointer;
}

.document-sheet-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;

  div {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.6rem;
    border-radius: 8px;
    background: var(--c2c-white-ter);
  }

  dt {
    font-size: 0.75rem;
  }

  dd {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
  }
}

.document-sheet-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.8rem;
  font-size: 0.9rem;
}

/* two lines at most */
.document-sheet-summary {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.document-sheet-buttons {
  display: flex;
  gap: 0.6rem;

  :deep(.button) {
    flex: 1;
  }
}
</style>
