<template>
  <div class="box no-print map-box">
    <div v-if="document.areas && document.areas.length" class="has-text-centered">
      <icon-area />
      <span>&nbsp;</span>
      <span v-for="area of document.areas" :key="area.document_id" class="area-link">
        <!-- the space as an expression: Vue 3 drops a whitespace-only text at the end of an element, &#0032; included -->
        <document-link :document="area" />{{ ' ' }}
      </span>
    </div>

    <!-- The fullscreen map container is used to display both the map
         and the elevation profile in fullscreen (if the elevation profile exists) -->
    <div id="fullscreen-map-container" :class="{ 'full-window': fullWindow }">
      <div
        class="map-container"
        :class="{
          'with-elevation-profile': showElevationProfile && elevationProfileHasData && !elevationProfileHidden,
          pinned: pinnedMode && !fullWindow,
          'pinned-to-top': pinnedSide === 'top',
          'pinned-to-right': pinnedSide === 'right',
          'fill-parent': !pinnedMode,
        }"
      >
        <map-view
          ref="mapInstance"
          :documents="new Array(document)"
          :show-protection-areas="['r', 'w'].includes(document.type!)"
          :tracks-filters="overlayFilters.outing"
          :routes-filters="overlayFilters.route"
          :overlay-scope="documentOverlayScope(document.type)"
          :biodiv-sports-activities="document.activities"
          :full-screen-element-id="
            !$screen.isMobile && showElevationProfile && elevationProfileHasData ? 'fullscreen-map-container' : null
          "
          :show-pin-to-top-button="true"
          :show-center-on-geolocation="onTouchScreen"
          follow-position
          remember-settings
          :pinned-side="pinnedSide"
          :show3d="show3d"
          :show-panorama="document.type === 'w'"
          @has-protection-area="$emit('has-protection-area')"
          @pin-to-top-clicked="onPinClicked"
        />
      </div>

      <elevation-profile :document="document" v-if="showElevationProfile" @has-data="elevationProfileHasData = true" />
    </div>

    <div class="buttons is-centered">
      <button v-if="showDownloadTraceButtons" class="button is-primary is-small" @click="downloadGpx">GPX</button>
      <button v-if="showDownloadTraceButtons" class="button is-primary is-small" @click="downloadKml">KML</button>
      <!-- the statistics of the track of an outing, on their page (OutingStatisticsView), with the settings of the map -->
      <router-link
        v-if="showStatisticsLink"
        :to="{ name: 'outing-statistics', params: { id: document.document_id }, query: route.query }"
        class="button is-small"
      >
        <fa-icon icon="chart-bar" />
        <span v-translate>Statistics</span>
      </router-link>
      <button
        v-if="hasMapLinks"
        class="button is-small"
        :aria-label="$gettext('maps')"
        :aria-expanded="mapLinksAreVisible"
        @click="mapLinksAreVisible = !mapLinksAreVisible"
        :class="{ 'is-success': mapLinksAreVisible }"
      >
        <icon-map />
      </button>
    </div>
    <map-links v-if="mapLinksAreVisible" :document="document" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { useRoute } from 'vue-router';

import ElevationProfile from './ElevationProfile.vue';
import MapLinks from './MapLinks.vue';

import { documentOverlayFilters } from '@/components/map/density-overlays';
import { parseMapUrl, storedPin, storePin } from '@/components/map/map-url-state';
import { documentOverlayScope } from '@/components/map/waypoints-overlay';
import { useGlobalProperties } from '@/js/composables/global-properties';
import bus from '@/js/event-bus';
import { writeGpx, writeKml, type ExportedFeature } from '@/js/geo/formats';
import { documentProperty, useDocumentType } from '@/js/properties';
import utils from '@/js/utils';
import { TABLET_BREAKPOINT } from '@/stores/screen';

const props = defineProps({ ...documentProperty });

defineEmits(['has-protection-area']);

const route = useRoute();

// the 3D view for routes, outings and waypoints: around their waypoints (an outing: those of its routes) or their point
// when they have no track
const show3d = computed(() => ['r', 'o', 'w'].includes(props.document.type!));
const { $documentUtils } = useGlobalProperties();
const { documentType } = useDocumentType(props);
// the "Tracks" and "Routes" overlays of the map show what is linked to the document
const overlayFilters = computed(() => documentOverlayFilters(props.document));

// named apart from the map-view tag
const mapInstance = useTemplateRef<{ fitMapToDocuments(): void; isMovedByUser(): boolean }>('mapInstance');

const mapLinksAreVisible = ref(false);
const elevationProfileHasData = ref(false);
const elevationProfileHidden = ref(false);
// 0: unpinned / 1: pinned side1 / 2: pinned side2 (not on a phone) / 3: the whole window below the navbar
const pinnedMode = ref(0);
const FULL_WINDOW = 3;
// '', 'top', 'right' or 'window'
const pinnedSide = ref('');
const fullWindow = computed(() => pinnedSide.value === 'window');

const showElevationProfile = computed(() => documentType.value === 'outing');

const showStatisticsLink = computed(() => documentType.value === 'outing' && !!props.document.geometry?.geom_detail);

const showDownloadTraceButtons = computed(
  () => props.document.geometry && (props.document.geometry.geom_detail || documentType.value === 'waypoint')
);

const hasMapLinks = computed(
  () => (props.document.maps && props.document.maps.length !== 0) || props.document.maps_info
);

function onElevationProfile(event: unknown) {
  const { action, hide } = event as { action: string; hide: boolean };
  if (action === 'toggle_fullscreen') {
    elevationProfileHidden.value = hide;
  }
}

// following the position on the map: on touch screens only (phones, tablets), the devices carried on the route; not on
// a computer, whose position is that of its network
const onTouchScreen = Boolean(window.matchMedia?.('(pointer: coarse)').matches);

function togglePinToSide(toggle: boolean) {
  // no second side (pinned to the right) where the window is narrower than a tablet, either way up
  const isPhone = Math.min(window.innerWidth, window.innerHeight) < TABLET_BREAKPOINT;

  let mode = toggle ? (pinnedMode.value + 1) % (FULL_WINDOW + 1) : pinnedMode.value;
  if (isPhone && mode === 2) mode = toggle ? FULL_WINDOW : 0;
  setPinnedMode(mode);
}

// a click on the pin button: the side is kept on this device, for the next document pages (storePin)
function onPinClicked() {
  togglePinToSide(true);
  storePin(pinnedSide.value);
}

function setPinnedMode(mode: number) {
  pinnedMode.value = mode;

  // side1 is the preferred side for comfort, ie the larger dimension
  const [side1, side2] = window.innerWidth < window.innerHeight * 1.5 ? ['top', 'right'] : ['right', 'top'];
  pinnedSide.value = ['', side1, side2, 'window'][mode];

  // the document prop shadows the global document
  const body = window.document.body;
  body.style.paddingRight = pinnedSide.value === 'right' ? '30%' : '';
  body.style.paddingTop = pinnedSide.value === 'top' ? '45vh' : ''; // as % is relative to width
  // the page under the full window map does not scroll
  window.document.documentElement.style.overflow = fullWindow.value ? 'hidden' : '';

  setTimeout(() => {
    // deferred so that map.getSize() gets updated; a map the user moved (resize of the window, pin) keeps its view
    if (mapInstance.value && !mapInstance.value.isMovedByUser()) {
      mapInstance.value.fitMapToDocuments();
    }
  });
}

// Esc leaves the full window map (in the OS full screen, the browser takes it to leave the full screen first)
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && fullWindow.value && !window.document.fullscreenElement) {
    setPinnedMode(0);
    storePin('');
  }
}

function resizePin() {
  togglePinToSide(false);
}

function downloadKml() {
  downloadFeature(writeKml, '.kml', 'application/vnd.google-earth.kml+xml');
}

function downloadGpx() {
  downloadFeature(writeGpx, '.gpx', 'application/gpx+xml');
}

// only the geometry of the document, not the associated documents
function downloadFeature(write: (features: ExportedFeature[]) => string, extension: string, mimetype: string) {
  const { geom_detail: geomDetail, geom } = props.document.geometry!;
  if (!geomDetail && !geom) {
    return;
  }
  const name = $documentUtils.getDocumentTitle(props.document, route.params.lang as string);
  const content = write([{ name, geometry: JSON.parse((geomDetail ?? geom)!) }]);
  utils.download(content, getDownloadedFileName(name, extension), mimetype + ';charset=utf-8');
}

function getDownloadedFileName(name: string, extension: string) {
  let filename = props.document.document_id + '_' + name.substring(0, 100);
  if (documentType.value === 'outing') {
    filename = filename + '_' + props.document.date_start;
  }
  // Remove forbidden characters/spaces, and replace them with '_'
  return filename.replace(/[/\\?%*:|"<>]/g, ' ').replace(/\s+/g, '_') + extension;
}

// pins the map on the side (or the whole window) asked for by the link of the page (?pin=top), else on the side kept on this
// device; a side that is not available here (the right one on a phone) gives the first one
function pinAtStart() {
  const pin = parseMapUrl(route.query).pin ?? storedPin();
  if (!pin) return;
  // 0: unpinned, then the sides, in the order of this screen, then the whole window
  for (let i = 0; i < FULL_WINDOW; i++) {
    togglePinToSide(true);
    if (pinnedSide.value === pin) return;
  }
  // the second side does not exist here (a phone): the first one this screen offers
  setPinnedMode(1);
}

onMounted(() => {
  pinAtStart();
  bus.on('elevation_profile', onElevationProfile);
  window.addEventListener('resize', resizePin);
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  bus.off('elevation_profile', onElevationProfile);
  window.removeEventListener('resize', resizePin);
  window.removeEventListener('keydown', onKeydown);
  if (pinnedMode.value) setPinnedMode(0);
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.buttons .button span + span,
.buttons .button .fa-icon + span {
  margin-left: 0.4rem;
}

.map-container {
  margin-top: 1rem;
  margin-bottom: 1rem;
  background: beige;

  /* about 3:2 with the width of the map column: the padding, whose percentage is that of the width of the box, where the
     map (absolute, filling it) is sized; not a height, which a percentage of the width is not (and no container, which a
     pinned map, fixed in the page, would be held by: helpers.css, #5450). No aspect-ratio, whose min/max-height Safari
     does not pass on to the map (blank band under it, or the map over the elevation profile) */
  &.fill-parent {
    position: relative; /* the map (absolute) fills the box, not the window */
    height: auto;
    padding-top: 275px;
    padding-top: clamp(275px, 62%, 50vh);

    > * {
      position: absolute;
      inset: 0;
    }
  }
}

/* phones: the map from edge to edge, out of the box, a little higher */
@media screen and (--c2c-mobile) {
  .map-box {
    margin-inline: -0.75rem; /* the padding of the column (.columns cancels that of the section) */
    padding: 0.5rem 0 0;
    box-shadow: none;
    background: none;
  }

  .map-container.fill-parent {
    margin-top: 0.5rem;
    padding-top: clamp(275px, 80vw, 60vh);
  }
}

:not(:fullscreen) > .map-container {
  &.pinned {
    position: fixed;
    top: var(--c2c-header-height);
    margin: 0; /*avoid space between nav and map, where body text can be seen while scrolling*/
    z-index: 10; /* on top of body but below navbar (z=25) and side-menu (z=30) */
    box-shadow: 1px 1px 4px 0 rgba(0, 0, 0, 0.4); /* <o-x> <o-y> <radius> */
  }
  &.pinned-to-top {
    right: 0px;
    height: 45vh;
    width: 100%;
  }
  &.pinned-to-right {
    right: 0px;
    bottom: var(--c2c-bottom-bar-height);
    width: 30vw;
  }
}

/* the whole window below the navbar, with the elevation profile of an outing as in full screen */
.full-window:not(:fullscreen) {
  position: fixed;
  top: var(--c2c-header-height);
  right: 0;
  bottom: var(--c2c-bottom-bar-height);
  left: 0;
  z-index: 10; /* as a pinned map */
  background: white;
}

/* beside the side menu, where it is shown (data-shell, as App.vue) */
html[data-shell='desktop'] {
  :not(:fullscreen) > .map-container.pinned-to-top,
  .full-window:not(:fullscreen) {
    left: var(--c2c-sidemenu-width);
  }
}

/**
 * Fullscreen mode *with* elevation profile
 * Without the elevation profile it's the map-view
 * element that goes into fullscreen mode, so the
 * rule doesn't apply
 */
:is(:fullscreen, .full-window) .map-container {
  height: 100%;
  max-height: 100%;
  margin: 0;
  padding-top: 0;

  &.with-elevation-profile {
    height: 70%;
    max-height: calc(100% - 200px);
    min-height: calc(100% - 350px);
  }
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): the box around the tiles while they load */
html[data-theme='dark'] :is(.map-container, .full-window) {
  background: var(--app-dark-surface);
}
</style>
