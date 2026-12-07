<template>
  <div
    :ref="(element) => (shell.root.value = element as HTMLElement)"
    class="c2c-map"
    :class="{ 'ol-touch': isTouchDevice }"
  >
    <div
      :ref="(element) => (shell.canvas.value = element as HTMLElement)"
      class="c2c-map-canvas"
      @click="shell.layerPanelOpen.value = false"
    />

    <!-- over the canvas, under the buttons -->
    <slot name="overlay" />

    <!-- the buttons of the top left corner, stacked: a hidden one leaves no gap -->
    <div class="c2c-map-controls-top-left">
      <div class="ol-zoom ol-unselectable ol-control">
        <button
          class="ol-zoom-in"
          type="button"
          :title="$gettext('Zoom in', 'Map controls')"
          @click="shell.map()?.zoomIn({}, { originalEvent: $event })"
        >
          +
        </button>
        <button
          class="ol-zoom-out"
          type="button"
          :title="$gettext('Zoom out', 'Map controls')"
          @click="shell.map()?.zoomOut({}, { originalEvent: $event })"
        >
          –
        </button>
      </div>

      <div class="ol-full-screen ol-unselectable ol-control">
        <button type="button" :title="$gettext('Toggle full-screen', 'Map Controls')" @click="shell.toggleFullscreen">
          <fa-icon :icon="shell.isFullscreen.value ? 'xmark' : 'expand'" />
        </button>
      </div>

      <slot name="controls-top-left" />
    </div>

    <div class="ol-control ol-control-layer-switcher-button" :title="$gettext('Layers', 'Map controls')">
      <!-- the title of the control, also the name of its button for screen readers -->
      <button
        ref="layerSwitcherButton"
        :aria-label="$gettext('Layers', 'Map controls')"
        @click.stop="shell.layerPanelOpen.value = !shell.layerPanelOpen.value"
      >
        <fa-icon icon="layer-group" />
      </button>
    </div>

    <!-- the toolbars (the edition of a geometry) -->
    <slot name="controls-right" />

    <!-- 3D view: the same map, tilted on the terrain -->
    <!-- the terrain and the imagery of the 3D view are not downloaded with the offline topos -->
    <div v-if="show3d && shell.online.value" class="ol-control ol-control-3d" :title="shell.is3d.value ? '2D' : '3D'">
      <button :aria-label="shell.is3d.value ? '2D' : '3D'" @click.stop="$emit('toggle-3d')">
        <span>{{ shell.is3d.value ? '2D' : '3D' }}</span>
      </button>
    </div>

    <!-- the layer panel: a drawer in a big map, over the page for a small one (layerPanelForm); the backdrop of the
         dialog in a teleport of its own, a v-if under a teleport moved at the same time failing to patch -->
    <teleport to="body">
      <div
        v-if="shell.layerPanelOpen.value && layerPanelForm === 'modal'"
        class="ol-control-layer-switcher-backdrop"
        @click="shell.layerPanelOpen.value = false"
      />
    </teleport>
    <teleport to="body" :disabled="!shell.layerPanelOpen.value || layerPanelInMap || shell.isFullscreen.value">
      <div
        v-show="shell.layerPanelOpen.value"
        ref="layerSwitcher"
        class="ol-control-layer-switcher"
        :class="[
          `ol-control-layer-switcher--${layerPanelForm}`,
          { 'ol-control-layer-switcher--low': shell.size.value.height < 450 },
        ]"
        :style="{ '--map-right': `${shell.mapRight.value}px` }"
        :role="layerPanelInMap ? undefined : 'dialog'"
        :aria-label="$gettext('Layers', 'Map controls')"
        tabindex="-1"
        @click.stop=""
      >
        <header v-if="!layerPanelInMap" class="ol-control-layer-switcher-title">
          {{ $gettext('Layers', 'Map controls') }}
        </header>
        <div class="ol-control-layer-switcher-layers">
          <!-- MapLayerPanel.vue, with the sections of the owner -->
          <slot name="layer-panel" />
        </div>
        <!-- at the place of the layers button, in every form -->
        <button
          type="button"
          class="ol-control-layer-switcher-close"
          :title="$gettext('Close')"
          :aria-label="$gettext('Close')"
          @click.stop="shell.layerPanelOpen.value = false"
        >
          <fa-icon :icon="layerPanelInMap ? 'chevron-left' : 'xmark'" />
        </button>
      </div>
    </teleport>

    <div
      v-show="shell.layers.shownBase.value === 'OpenTopoMap' && !shell.is3d.value && shell.online.value"
      class="ol-control ol-control-edit-map"
    >
      <a :href="shell.editMapLink.value ?? undefined" :title="$gettext('Edit and improve map on Openstreetmap.org')"
        ><fa-icon icon="pen"
      /></a>
    </div>

    <!-- without a network: said next to the layer panel, which tells what each layer shows (offlineStatus) -->
    <div
      v-if="shell.layers.offlineStatus.value.length && !shell.layerPanelOpen.value"
      class="ol-control c2c-map-offline-chip"
      role="status"
    >
      <button type="button" @click.stop="shell.layerPanelOpen.value = true">
        <fa-icon icon="plug" />
        {{ $gettext('Offline') }}
      </button>
    </div>

    <!-- MapLegend.vue -->
    <slot name="legend" />

    <!-- the credits of the visible layers, collapsed at first -->
    <div
      class="ol-attribution ol-unselectable ol-control"
      :class="{ 'ol-collapsed': shell.attributionCollapsed.value }"
    >
      <button
        type="button"
        :title="$gettext('Attributions', 'Map controls')"
        :aria-expanded="!shell.attributionCollapsed.value"
        @click="shell.attributionCollapsed.value = !shell.attributionCollapsed.value"
      >
        <fa-icon :icon="shell.attributionCollapsed.value ? 'info' : 'chevron-right'" />
      </button>
      <ul>
        <!-- eslint-disable-next-line vue/no-v-html: our own constants (map-layers.ts, map-3d-terrain.ts) -->
        <li v-for="attribution of shell.attributions.value" :key="attribution" v-html="attribution" />
      </ul>
    </div>

    <!-- the sheets, the popups, the other controls of the owner -->
    <slot />
  </div>
</template>

<script setup lang="ts">
// What a map shows around its canvas (the map itself: use-map-shell.ts, called by the owner of the map, which gives its
// context here): the buttons of the map (zoom, full screen, layers, 3D), the drawer of its layer panel, its credits,
// and the slots where the owner puts the controls and the panels of its features.
import 'maplibre-gl/dist/maplibre-gl.css';
import { computed, nextTick, onBeforeUnmount, type PropType, useTemplateRef, watch } from 'vue';

import '../map-controls.css';
import type { MapShell } from './use-map-shell';

import { PHONE_BREAKPOINT } from '@/stores/screen';

const props = defineProps({
  shell: { type: Object as PropType<MapShell>, required: true },
  // the 3D button (online only): off on the fly while a feature that 3D does not have is on
  show3d: { type: Boolean, default: false },
});
defineEmits<{ 'toggle-3d': [] }>();

// the buttons are bigger on touch screens
const isTouchDevice = 'ontouchstart' in window;

// the form of the layer panel, from the size of the map: a drawer in a big map, on its left or at its bottom, the layers
// chosen seen on it; over the page for a small one (a document page), a dialog on the right of the map, the whole screen
// on a phone (c2corg/c2c_ui#5429)
const layerPanelForm = computed(() => {
  const { width, height } = props.shell.size.value;
  if (Math.min(width, height) >= 300) return width >= height ? 'drawer-left' : 'drawer-bottom';
  return window.innerWidth < PHONE_BREAKPOINT || window.innerHeight < 500 ? 'fullscreen' : 'modal';
});
const layerPanelInMap = computed(() => layerPanelForm.value.startsWith('drawer'));
const layerSwitcherEl = useTemplateRef<HTMLElement>('layerSwitcher');
const layerSwitcherButtonEl = useTemplateRef<HTMLElement>('layerSwitcherButton');

// closed by a click outside it (the button and the offline chip toggle it themselves) and by Esc
function onPointerDownOutside(event: PointerEvent) {
  const target = event.target as Element;
  if (layerSwitcherEl.value?.contains(target)) return;
  if (target.closest?.('.ol-control-layer-switcher-button, .c2c-map-offline-chip')) return;
  props.shell.layerPanelOpen.value = false;
}
function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  props.shell.layerPanelOpen.value = false;
  layerSwitcherButtonEl.value?.focus({ preventScroll: true });
}
function stopListening() {
  document.removeEventListener('pointerdown', onPointerDownOutside, true);
  document.removeEventListener('keydown', onEscape);
}
watch(
  props.shell.layerPanelOpen,
  (open) => {
    stopListening();
    if (open) {
      document.addEventListener('pointerdown', onPointerDownOutside, true);
      document.addEventListener('keydown', onEscape);
      props.shell.mapRight.value = props.shell.root.value!.getBoundingClientRect().right;
      // in the dialog and the full-screen panel, which cover the layers button
      if (!layerPanelInMap.value) void nextTick(() => layerSwitcherEl.value?.focus({ preventScroll: true }));
    } else if (layerSwitcherEl.value?.contains(document.activeElement)) {
      // before the panel is hidden: the focus back on the layers button
      layerSwitcherButtonEl.value?.focus({ preventScroll: true });
    }
  },
  { flush: 'pre' }
);
onBeforeUnmount(stopListening);
</script>

<style scoped>
.c2c-map {
  position: relative;
  width: 100%;
  height: 100%;
}

.c2c-map-canvas {
  width: 100%;
  height: 100%;
  /* MapLibre sets a 12px font on its map: the page's one, so that the controls placed in em (the scale) are where
     they are with the others */
  font: inherit;
}

/* without a network: just above the layer switcher button, which it opens, where the 3D button is (not offered
   offline); the bottom row has the scale, which a narrow map widens to its left */
.c2c-map-offline-chip {
  bottom: calc(1em + var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  button {
    width: auto;
    padding: 0 0.6em;
    gap: 0.35em;
    background: var(--c2c-yellow);
    color: var(--c2c-text);
    font-size: 0.8rem;
    white-space: nowrap;
  }
}

/* the layer panel (layerPanelForm): sections of tiles wrapped in rows, as wide as --layer-columns tiles at most, as
   high as its tiles, scrolled when there is less room; teleported over the page, where the styles of the map don't
   apply */
.ol-control-layer-switcher {
  --layer-columns: 4;
  --layer-panel-width: calc(var(--layer-columns) * 86px + 12px);
  --layer-panel-background: rgb(0, 59, 136, 0.8);

  position: absolute;
  z-index: 4;
  display: flex;
  flex-direction: column;
  max-height: 100%;
  color: white;
  background-color: var(--layer-panel-background);

  &:focus {
    outline: none;
  }
}

.ol-control-layer-switcher--drawer-left {
  left: 0;
  bottom: 0;
  width: max-content;
  max-width: var(--layer-panel-width);

  /* wider rather than scrolled in a low map (a phone on its side) */
  &.ol-control-layer-switcher--low {
    max-width: 70%;
  }
}

.ol-control-layer-switcher--drawer-bottom {
  left: 0;
  right: 0;
  bottom: 0;
}

/* the page not dimmed: the layers chosen seen on the map */
.ol-control-layer-switcher-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1500;
}

/* on the right of the map, in the window: over the map when there is no room for it */
.ol-control-layer-switcher--modal {
  --layer-panel-background: rgb(0, 59, 136);

  position: fixed;
  z-index: 1500;
  top: 50%;
  left: clamp(1rem, var(--map-right) + 1rem, 100% - 1rem - var(--layer-panel-width));
  transform: translateY(-50%);
  width: var(--layer-panel-width);
  max-width: calc(100% - 2rem);
  max-height: calc(100% - 2rem);
  border-radius: 6px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.5);

  /* wider rather than scrolled in a low window */
  @media (max-height: 760px) {
    --layer-columns: 7;
  }
}

/* translucent, the map seen under it; 3 columns on a phone */
.ol-control-layer-switcher--fullscreen {
  --layer-panel-background: rgb(0, 59, 136, 0.55);

  position: fixed;
  z-index: 1500;
  inset: 0;

  .ol-control-layer-switcher-title,
  :deep(header) {
    backdrop-filter: blur(6px);
  }

  .ol-control-layer-switcher-layers :deep(.layer-group) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    justify-items: center;
  }
}

.ol-control-layer-switcher-title {
  padding: 0.6em 10px;
  font-size: 1.1em;
  font-weight: bold;
  border-bottom: 1px solid rgba(255, 255, 255, 0.3);
}

.ol-control-layer-switcher-layers {
  min-height: 0;
  overflow-y: auto;
  /* room under the tiles for the close button */
  padding: 0 10px 60px;
}

/* the headings in sight while scrolling */
.ol-control-layer-switcher--modal :deep(header),
.ol-control-layer-switcher--fullscreen :deep(header) {
  position: sticky;
  top: 0;
  z-index: 1;
  background-color: var(--layer-panel-background);
}

/* at the place of the layers button, big enough for a finger */
button.ol-control-layer-switcher-close {
  position: absolute;
  left: 0.5em;
  bottom: calc(0.5em + var(--map-inset-bottom, 0px));
  z-index: 2;
  width: 44px;
  height: 44px;
  padding: 0;
  font-size: 1.2em;
  color: white;
  background-color: rgb(0, 59, 136);
  border: 2px solid white;
  border-radius: 50%;
  cursor: pointer;
}

.ol-control-layer-switcher-button {
  bottom: calc(0.5em + var(--map-inset-bottom));
  left: 0.5em;
}

.ol-control-3d {
  bottom: calc(1em + var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  /* a button of the same size as the others, with a smaller text so that two letters fit */
  span {
    font-size: 0.7em;
    font-weight: bold;
  }
}

.ol-control-edit-map {
  bottom: calc(1em + var(--map-button-size) + var(--map-inset-bottom));
  right: 0.5em;

  /* the pen in the middle of its button */
  a {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  svg {
    height: 0.7em;
  }
}
</style>
