<template>
  <div
    v-if="!embeddedPanel"
    class="ol-control ol-control-layer-switcher-button"
    :title="$gettext('Layers', 'Map controls')"
  >
    <!-- the title of the control, also the name of its button for screen readers -->
    <button ref="layerSwitcherButton" :aria-label="$gettext('Layers', 'Map controls')" @click.stop="open = !open">
      <fa-icon icon="layer-group" />
    </button>
  </div>

  <!-- without a network: said next to the layer switcher, which tells what each layer shows (offlineStatus) -->
  <div v-if="state.offlineStatus.length && !open" class="ol-control c2c-map-offline-chip" role="status">
    <button type="button" @click.stop="open = true">
      <fa-icon icon="plug" />
      {{ $gettext('Offline') }}
    </button>
  </div>

  <!-- the layer panel: a drawer in a big map, over the page for a small one (layerPanelForm); the backdrop of the
       dialog in a teleport of its own, a v-if under a teleport moved at the same time failing to patch -->
  <teleport to="body">
    <div v-if="open && layerPanelForm === 'modal'" class="ol-control-layer-switcher-backdrop" @click="open = false" />
  </teleport>
  <!-- or in the page (`target`), always shown, where the owner of the map has a place for it; defer: the target is
       in the page, which may be mounted in the same pass -->
  <teleport
    :to="embeddedPanel ? target : 'body'"
    :disabled="!embeddedPanel && (!open || layerPanelInMap || fullscreen)"
    :defer="embeddedPanel"
  >
    <div
      v-show="embeddedPanel || open"
      ref="layerSwitcher"
      class="ol-control-layer-switcher"
      :class="[
        `ol-control-layer-switcher--${embeddedPanel ? 'embedded' : layerPanelForm}`,
        { 'ol-control-layer-switcher--low': mapSize.height < 450 },
      ]"
      :style="{ '--map-right': `${mapRight}px` }"
      :role="layerPanelInMap || embeddedPanel ? undefined : 'dialog'"
      :aria-label="$gettext('Layers', 'Map controls')"
      tabindex="-1"
      @click.stop=""
    >
      <header v-if="!layerPanelInMap && !embeddedPanel" class="ol-control-layer-switcher-title">
        {{ $gettext('Layers', 'Map controls') }}
      </header>
      <div class="ol-control-layer-switcher-layers">
        <div v-if="state.offlineStatus.length" class="c2c-map-offline-status" role="status">
          <header><fa-icon icon="plug" /> {{ $gettext('Offline') }}</header>
          <p v-for="line of state.offlineStatus" :key="line.title">
            <strong>{{ $gettext(line.title, 'Map layer') }}</strong>: {{ line.status }}
          </p>
        </div>
        <!-- the sections, in the order of layerSections: those of the owner of the map (a header and a .layer-group each),
             then the common ones -->
        <template v-for="section of layerPanelSections" :key="section">
          <template v-if="section === 'owner'"><slot name="layer-sections" /></template>
          <template v-else-if="section === 'basemaps'">
            <header class="grey-map-header">
              <span v-translate>Base layer</span>
              <label class="grey-map-toggle">
                <input
                  :checked="state.greyShown"
                  type="checkbox"
                  @change="state.setGreyMap(($event.target as HTMLInputElement).checked)"
                />
                {{ $gettext('Grey map') }}
              </label>
            </header>
            <layer-row>
              <template v-for="layer of shownBases">
                <camp-topo-tile
                  v-if="layer.title === CAMPTOPO_TITLE"
                  :key="layer.title"
                  :layer="layer"
                  :selected="state.campTopoSelected"
                  :mode="state.shownCampTopoMode"
                  :outside="!appliesHere(layer)"
                  :grey="state.greyShown"
                  @click="state.chooseBase(layer.title)"
                  @choose="state.chooseCampTopo"
                />
                <layer-button
                  v-else
                  :key="layer.title"
                  :layer="layer"
                  :selected="layer.title === (state.is3d ? state.base3d : state.shownBase)"
                  :outside="!appliesHere(layer)"
                  :grey="state.greyShown"
                  title-context="Map layer"
                  @click="state.chooseBase(layer.title)"
                />
              </template>
              <hidden-layers-tile
                v-if="outsideBases.length"
                :count="outsideBases.length"
                :expanded="showOutsideBases"
                @click="showOutsideBases = !showOutsideBases"
              />
            </layer-row>
          </template>
          <!-- no tiles without a network for the other layers, nor for the overlays: not offered -->
          <template v-else-if="section === 'slopes' && state.offeredSlopes.length">
            <header v-translate>Slopes</header>
            <layer-row>
              <layer-button
                v-for="layer of rowSlopes"
                :key="layer.title"
                :layer="layer"
                :selected="state.slopes.includes(layer.title)"
                :outside="!appliesHere(layer)"
                :opacity="state.slopesOpacity[layer.title]"
                title-context="Map slopes layer"
                @click="state.toggleSlope(layer.title)"
                @update:opacity="state.slopesOpacity = { ...state.slopesOpacity, [layer.title]: $event }"
              />
              <hidden-layers-tile
                v-if="outsideSlopes.length"
                :count="outsideSlopes.length"
                :expanded="showOutsideSlopes"
                @click="showOutsideSlopes = !showOutsideSlopes"
              />
            </layer-row>
          </template>
          <!-- all that is drawn over the map, in one place -->
          <template v-else-if="section === 'overlays' && state.online">
            <header v-translate>Overlays</header>
            <!-- $gettext('Outings') $gettext('Routes') $gettext('Waypoints') $gettext('Sensitive areas') -->
            <div class="overlay-group">
              <template v-if="state.showDensityOverlays && !state.densityUnavailable">
                <overlay-chip
                  v-for="type of DENSITY_TYPES"
                  :key="type"
                  @click="state.toggleDensity(type)"
                  :selected="state.densityEnabled[type]"
                  :layer="{
                    title: DENSITY_OVERLAYS[type].title,
                    glyph: lineGlyph(DENSITY_OVERLAYS[type].trackColor),
                  }"
                  :settings-title="$slots['density-settings'] ? densitySettingsTitle : undefined"
                  :badge="densityFilterCount"
                  :panel-shown="embeddedPanel || open"
                >
                  <!-- discreet: behind the gear of the outings overlay -->
                  <!-- the filters of the page (its own, not the search of its documents): behind the gear -->
                  <template v-if="type === 'outing' || $slots['density-settings']" #settings>
                    <input-checkbox v-if="type === 'outing'" v-model="state.partnerTracksEnabled" class="mt-2">
                      <span v-translate>Include outings from the web</span>
                    </input-checkbox>
                    <slot v-if="$slots['density-settings']" name="density-settings" :type="type" />
                  </template>
                </overlay-chip>
                <!-- the filters of the page on the overlays on show, to take off, under their chips -->
                <div v-if="$slots['density-filters'] && state.densityOn" class="overlay-group-filters">
                  <slot name="density-filters" />
                </div>
              </template>
              <overlay-chip
                v-if="state.showWaypointsOverlay"
                @click="state.toggleWaypoints"
                :selected="state.waypointsEnabled"
                :layer="{ title: 'Waypoints', glyph: dotGlyph(WAYPOINTS_OVERLAY_COLOR) }"
              />
              <overlay-chip
                :layer="protectionAreasLayerButton"
                :selected="state.protectionAreasVisible"
                v-model:opacity="state.protectionAreasOpacity"
                @click="state.protectionAreasVisible = !state.protectionAreasVisible"
              />
              <!-- $gettext('Avalanche bulletins') $gettext('Data-Avalanche') $gettext('Winter hiking routes') $gettext('Weather stations') $gettext('ROMMA stations') $gettext('FlowCapt sensors') $gettext('FFVL beacons') $gettext('Airspaces') -->
              <overlay-chip
                v-for="overlay of state.overlayButtons"
                :key="overlay.name"
                :layer="overlay.layer"
                :selected="overlay.isShown()"
                @click="state.toggleOverlay(overlay.toggle)"
              >
                <template v-if="overlay.settings" #settings><component :is="overlay.settings" /></template>
              </overlay-chip>
            </div>
          </template>
          <template v-else-if="section === 'terrain' && state.is3d">
            <header v-translate>Terrain</header>
            <div class="layer-group">
              <layer-button
                :layer="shadingButton"
                :selected="state.shading"
                v-model:opacity="state.shadingStrength"
                title-context="Map layer"
                @click="state.toggleShading"
              />
            </div>
          </template>
        </template>
      </div>
      <!-- at the place of the layers button, in every form -->
      <button
        v-if="!embeddedPanel"
        type="button"
        class="ol-control-layer-switcher-close"
        :title="$gettext('Close')"
        :aria-label="$gettext('Close')"
        @click.stop="open = false"
      >
        <fa-icon :icon="layerPanelInMap ? 'chevron-left' : 'xmark'" />
      </button>
    </div>
  </teleport>
</template>

<script setup lang="ts">
// The layers button and its panel: the base layers, the slopes, the overlays, the terrain (useMapLayers: what one map
// shows). Its roots are in the map, and the panel moves over the page or into it (teleports)
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue';

import CampTopoTile from './CampTopoTile.vue';
import HiddenLayersTile from './HiddenLayersTile.vue';
import LayerButton from './LayerButton.vue';
import LayerRow from './LayerRow.vue';
import OverlayChip from './OverlayChip.vue';
import { DENSITY_OVERLAYS, DENSITY_TYPES } from './density-overlays';
import { layerPanelOrder, type LayerPanelSection } from './map-extension';
import { CAMPTOPO_TITLE, layerCovers, type MapLayer } from './map-layers';
import type { MapLayers } from './map-layers-state';
import { dotGlyph, lineGlyph } from './overlay-glyphs';
import { revealMap } from './sheet-scroll';

import { useEscapeLayer } from '@/js/composables/escape-layer';
import { PHONE_BREAKPOINT } from '@/stores/screen';

const props = defineProps<{
  layers: MapLayers;
  // the size of the map and its element, whether it is in full screen
  mapSize: { width: number; height: number };
  fullscreen: boolean;
  root: HTMLElement | null;
  // where the owner of the map shows the panel in its page (layerPanelTarget of C2cMap)
  target?: string;
  sections: LayerPanelSection[];
  densitySettingsTitle?: string;
  densityFilterCount?: number;
}>();
const open = defineModel<boolean>('open', { required: true });
// one object for the life of the map, changed in place
const state = props.layers;

// green, as the summits
const WAYPOINTS_OVERLAY_COLOR = '#008000';
// $gettext('Shading', 'Map layer')
const shadingButton = { title: 'Shading', image: 'shading.jpg' };
// the protection areas: the biodiv-sports ones (species and regulatory: nature reserves, biotope orders...) and the
// Swiss ones
const protectionAreasLayerButton = { title: 'Sensitive areas', image: 'fauna.jpg' };

// --- the tiles ---

// a national layer far from the view is greyed out in the layer switcher, still a choice (the category it sets serves the
// next documents); the layer shown never is
function appliesHere(layer: MapLayer): boolean {
  const place = state.is3d ? state.viewCenter : state.viewExtent;
  return !place || layerCovers(layer, place);
}

// the layers with no tiles where the map is leave their row for one tile (HiddenLayersTile), the one shown excepted
const showOutsideBases = ref(false);
const showOutsideSlopes = ref(false);
const outsideBases = computed(() =>
  state.rowBases.filter((layer) => {
    const selected =
      layer.title === CAMPTOPO_TITLE
        ? state.campTopoSelected
        : layer.title === (state.is3d ? state.base3d : state.shownBase);
    return !selected && !appliesHere(layer);
  })
);
const shownBases = computed(() =>
  showOutsideBases.value ? state.rowBases : state.rowBases.filter((layer) => !outsideBases.value.includes(layer))
);
const outsideSlopes = computed(() =>
  state.offeredSlopes.filter((layer) => !state.slopes.includes(layer.title) && !appliesHere(layer))
);
const rowSlopes = computed(() =>
  showOutsideSlopes.value
    ? state.offeredSlopes
    : state.offeredSlopes.filter((layer) => !outsideSlopes.value.includes(layer))
);

// --- the panel ---

// the form of the panel, from the size of the map: a drawer in a big map, on its left or at its bottom, the layers chosen
// seen on it; over the page for a small one (a document page), a dialog on the right of the map, the whole screen on a
// phone (c2corg/c2c_ui#5429)
const layerPanelForm = computed(() => {
  const { width, height } = props.mapSize;
  if (Math.min(width, height) >= 300) return width >= height ? 'drawer-left' : 'drawer-bottom';
  return window.innerWidth < PHONE_BREAKPOINT || window.innerHeight < 500 ? 'fullscreen' : 'modal';
});
const layerPanelInMap = computed(() => layerPanelForm.value.startsWith('drawer'));
// the panel in the page of the owner, outside the full screen: the fullscreen element is the map, so there the panel and
// its button are those of the map, and the embedded one comes back after
const embeddedPanel = computed(() => !!props.target && !props.fullscreen);
const layerPanelSections = computed(() => layerPanelOrder(props.sections));
// where the dialog goes, on the right of the map
const mapRight = ref(0);
watch(
  () => props.mapSize,
  () => (mapRight.value = props.root?.getBoundingClientRect().right ?? 0)
);
let stopRevealMap: (() => void) | undefined;
const layerSwitcherEl = useTemplateRef<HTMLElement>('layerSwitcher');
const layerSwitcherButtonEl = useTemplateRef<HTMLElement>('layerSwitcherButton');

// closed by a click outside it (the button and the offline chip toggle it themselves) and by Esc
function onPointerDownOutside(event: PointerEvent) {
  const target = event.target as Element;
  if (layerSwitcherEl.value?.contains(target)) return;
  // the popover of the settings of an overlay (MapPopover.vue) is in the body, but it is the panel's
  if (target.closest?.('.ol-control-layer-switcher-button, .c2c-map-offline-chip, .map-popover')) return;
  open.value = false;
}
function stopListening() {
  document.removeEventListener('pointerdown', onPointerDownOutside, true);
  stopRevealMap?.();
  stopRevealMap = undefined;
}
onBeforeUnmount(stopListening);
useEscapeLayer(
  () => open.value,
  () => {
    open.value = false;
    layerSwitcherButtonEl.value?.focus({ preventScroll: true });
  }
);
watch(
  open,
  (isOpen) => {
    stopListening();
    if (isOpen) {
      document.addEventListener('pointerdown', onPointerDownOutside, true);
      mapRight.value = props.root!.getBoundingClientRect().right;
      void nextTick(showLayerPanel);
    } else if (layerSwitcherEl.value?.contains(document.activeElement)) {
      // before the panel is hidden: the focus back on the layers button
      layerSwitcherButtonEl.value?.focus({ preventScroll: true });
    }
  },
  { flush: 'pre' }
);

// once the panel opened is shown
function showLayerPanel() {
  const panel = layerSwitcherEl.value;
  if (!panel || layerPanelInMap.value) return;
  // the dialog and the full-screen panel cover the layers button
  panel.focus({ preventScroll: true });
  // on a phone, a panel at the bottom of the window: the page scrolls to show the map above it
  if (layerPanelForm.value === 'fullscreen' && window.innerWidth < PHONE_BREAKPOINT) {
    stopRevealMap = revealMap(panel, props.root!);
  }
}
</script>

<style scoped>
@import '@/assets/css/media.css';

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
    color: var(--c2c-black);
    font-size: 0.8rem;
    white-space: nowrap;
  }
}

/* at the top of the layer switcher: what each base layer shows without a network */
.c2c-map-offline-status {
  margin-bottom: 0.5em;
  padding: 0.4em 0.5em;
  border-radius: 4px;
  background: var(--c2c-yellow);
  color: var(--c2c-black);
  font-size: 0.8rem;

  /* its bold names too, in the dark theme */
  strong {
    color: inherit;
  }

  p {
    margin: 0;
  }
}

/* the layer panel (layerPanelForm): sections of tiles wrapped in rows, as wide as --layer-columns tiles at most, as
   high as its tiles, scrolled when there is less room. Room for a scrollbar is added with some to spare, so that it
   takes no column: at the exact width, Safari wraps and unwraps the last tile of each row as the pointer moves (less
   than a tile to spare never adds a column); teleported over the page, where the styles of the map don't apply */
.ol-control-layer-switcher {
  --layer-columns: 4;
  /* n tiles of 78px, n - 1 gaps of 8px, 2 paddings of 10px, and 17px for the scrollbar (the widest of the desktops) */
  --layer-panel-width: calc(var(--layer-columns) * 86px - 8px + 20px + 17px);
  --layer-panel-background: rgb(0, 59, 136, 0.8);
  /* the fills of the chips (OverlayChip) and of the tiles (CampTopoTile, HiddenLayersTile): white veils on the blue of
     the panel, the same on both themes; the embedded panel sets its own */
  --overlay-chip-background: rgba(255, 255, 255, 0.1);
  --overlay-chip-background-hover: rgba(255, 255, 255, 0.2);
  --overlay-chip-background-selected: rgba(255, 255, 255, 0.22);
  --layer-tile-background: rgba(255, 255, 255, 0.18);
  --layer-tile-background-hover: rgba(255, 255, 255, 0.3);

  position: absolute;
  z-index: 5;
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

  /* on a phone, part of the map left in sight above it */
  @media (--c2c-phone) {
    max-height: 75%;
  }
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
  border-radius: var(--c2c-floating-radius);
  box-shadow: var(--c2c-floating-shadow);

  /* wider rather than scrolled in a low window */
  @media (max-height: 760px) {
    --layer-columns: 7;
  }
}

/* translucent, the map seen under it; on a phone a panel at the bottom of the window, the map above it (revealMap) */
.ol-control-layer-switcher--fullscreen {
  --layer-panel-background: rgb(0, 59, 136, 0.55);

  position: fixed;
  z-index: 1500;
  inset: 0;

  @media (--c2c-phone) {
    top: auto;
    max-height: 75%;
  }

  .ol-control-layer-switcher-title,
  header {
    backdrop-filter: blur(6px);
  }

  .ol-control-layer-switcher-layers :deep(.layer-group) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    justify-items: center;
  }

  /* the tile of CampTopo is as wide as two */
  .ol-control-layer-switcher-layers .camptopo-tile {
    grid-column: span 2;
  }
}

/* in the page of its owner (layerPanelTarget): its colours and its width, no drawer; the page scrolls it */
.ol-control-layer-switcher--embedded {
  --layer-panel-background: transparent;
  --layer-button-selected-color: var(--c2c-primary);
  /* darkened as over the map, a tile would stand out on the page instead of receding */
  --layer-button-outside-filter: grayscale(100%) contrast(45%) brightness(115%);
  --overlay-chip-background: var(--c2c-hover-background);
  --overlay-chip-background-hover: var(--c2c-grey-lighter);
  --overlay-chip-background-selected: var(--c2c-primary-light);
  --layer-tile-background: var(--c2c-hover-background);
  --layer-tile-background-hover: var(--c2c-grey-lighter);

  position: static;
  max-height: none;
  color: var(--c2c-text);

  .ol-control-layer-switcher-layers {
    overflow-y: visible;
    padding: 0;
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
  scrollbar-gutter: stable;
  /* room under the tiles for the close button */
  padding: 0 10px 60px;

  /* :deep: the sections of the owner of the map (the layer-sections slot) look like the map's own */
  :deep(header) {
    padding: 0.5em 0 0.3em;
    font-weight: bold;
  }

  :deep(.layer-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :deep(.layer-button) {
    margin: 0;
  }
}

.overlay-group {
  /* as many chips per row as fit, sharing the width: two in the narrow panel, one when it is narrower than two chips,
     three or more in the wide one (the drawer over the width of a small window). The columns are counted from their
     smallest width: with a largest width in the range, auto-fill counts those and leaves a single column */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 120px), 1fr));
  gap: 8px;
  /* room for the check badges */
  padding: 4px 4px 0 0;

  /* the legend of the ski routes, a text: across the panel, once opened behind the gear of its chip */
  :deep(.overlay-chip:has(.winter-route-legend)) {
    grid-column: 1 / -1;
  }
}

.overlay-group-filters {
  grid-column: 1 / -1;
}

/* in one column (a phone), the base maps and the slopes each in a row scrolled sideways: less height, more map. Not in
   a drawer on the left, which is as narrow as its tiles */
@media (--c2c-phone) {
  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row) {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    /* the arrows of LayerRow tell there is more */
    scrollbar-width: none;
  }

  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row::-webkit-scrollbar) {
    display: none;
  }

  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row > *) {
    flex: none;
    scroll-snap-align: start;
  }
}

/* the headings in sight while scrolling */
.ol-control-layer-switcher--modal header,
.ol-control-layer-switcher--fullscreen header {
  position: sticky;
  top: 0;
  z-index: 1;
  background-color: var(--layer-panel-background);
}

/* but that of the offline status: on its yellow, not on the blue of the panel */
.c2c-map-offline-status header {
  position: static;
  background: none;
  font-weight: bold;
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

/* the grey map toggle at the right of the Base layer heading */
.grey-map-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.3em;

  .grey-map-toggle {
    font-weight: normal;
    font-size: 0.85em;
    white-space: nowrap;
    cursor: pointer;
  }
}

/* the layer thumbnails are cropped to the button */
:deep(.layer-button) {
  background-size: cover;
}

.ol-control-layer-switcher-button {
  bottom: calc(0.5em + var(--map-inset-bottom));
  left: 0.5em;
}
</style>
