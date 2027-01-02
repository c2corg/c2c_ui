<template>
  <div class="box no-print map-box" :class="{ 'is-edge-to-edge': !hasProfile, 'has-footer': hasFooter }">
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
        ref="mapContainer"
        class="map-container"
        :class="{
          'with-elevation-profile': showElevationProfile && elevationProfileHasData && !elevationProfileHidden,
          pinned: pinnedMode && !fullWindow,
          'pinned-to-top': pinnedSide === 'top',
          'pinned-to-right': pinnedSide === 'right',
          'fill-parent': !pinnedMode,
        }"
      >
        <lazy-map-view
          ref="mapInstance"
          :documents="new Array(document)"
          :snow-overlays="snowOverlays"
          airspaces-overlay
          :check-protection-areas="['r', 'w', 'o', 'x', 'i'].includes(document.type!)"
          :protection-areas-by-default="['r', 'w', 'o'].includes(document.type!)"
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
          @has-protection-area="onProtectionArea"
          @protection-areas-crossed="$emit('protection-areas-crossed', $event)"
          @pin-to-top-clicked="onPinClicked"
        />
      </div>

      <elevation-profile :document="document" v-if="showElevationProfile" @has-data="elevationProfileHasData = true" />
    </div>

    <!-- the page warns about sensitive areas: a link to its notice (ProtectionAreasNotice) -->
    <p v-if="hasProtectionArea" class="has-text-centered protection-areas-link">
      <a href="#sensitive-areas" @click.prevent="scrollToProtectionAreas" v-translate>Sensitive areas</a>
    </p>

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

import type C2cMap from '@/components/map/C2cMap.vue';
import { documentOverlayFilters } from '@/components/map/density-overlays';
import { LazyMapView } from '@/components/map/lazy-map-view';
import { parseMapUrl } from '@/components/map/map-url-state';
import type { CrossedArea } from '@/components/map/protection-crossing';
import { documentOverlayScope } from '@/components/map/waypoints-overlay';
import { useEscapeLayer } from '@/js/composables/escape-layer';
import { useGlobalProperties } from '@/js/composables/global-properties';
import bus from '@/js/event-bus';
import { fullscreenElement } from '@/js/fullscreen';
import { GPX_MIME, writeGpx } from '@/js/geo/formats/gpx';
import { KML_MIME, writeKml } from '@/js/geo/formats/kml';
import type { ExportedFeature } from '@/js/geo/formats/xml';
import { documentProperty, useDocumentType } from '@/js/properties';
import { prefersReducedMotion } from '@/js/reduced-motion';
import utils from '@/js/utils';
import { hasWinterActivity } from '@/js/winter-activities';
import { TABLET_BREAKPOINT } from '@/stores/screen';

const props = defineProps({ ...documentProperty });

const emit = defineEmits<{
  'has-protection-area': [];
  'protection-areas-crossed': [areas: CrossedArea[]];
}>();

const route = useRoute();

// the map found sensitive areas, which the page warns about: a link under the map to its notice
const hasProtectionArea = ref(false);
function onProtectionArea() {
  hasProtectionArea.value = true;
  emit('has-protection-area');
}
const scrollToProtectionAreas = () =>
  document.getElementById('sensitive-areas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

// "Show on the map" of the notice: the page scrolls to the map, which shows the area
const mapContainer = useTemplateRef<HTMLElement>('mapContainer');
function showProtectionAreas(ids: number[]) {
  mapContainer.value?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  mapInstance.value?.showProtectionAreas(ids);
}
defineExpose({ showProtectionAreas });

// the 3D view for routes, outings and waypoints: around their waypoints (an outing: those of its routes) or their point
// when they have no track
const show3d = computed(() => ['r', 'o', 'w'].includes(props.document.type!));
const { $documentUtils } = useGlobalProperties();
const { documentType } = useDocumentType(props);
// the avalanches, the bulletins and the ski routes: for a route or an outing of winter
const snowOverlays = computed(
  () => ['r', 'o'].includes(props.document.type!) && hasWinterActivity(props.document.activities)
);
// the "Tracks" and "Routes" overlays of the map show what is linked to the document
const overlayFilters = computed(() => documentOverlayFilters(props.document));

// named apart from the map-view tag
const mapInstance = useTemplateRef<InstanceType<typeof C2cMap>>('mapInstance');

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

// the profile under the map (with its statistics button): the box keeps its frame on phones then
const hasProfile = computed(() => showElevationProfile.value && elevationProfileHasData.value);

const showStatisticsLink = computed(() => documentType.value === 'outing' && !!props.document.geometry?.geom_detail);

const showDownloadTraceButtons = computed(
  () => props.document.geometry && (props.document.geometry.geom_detail || documentType.value === 'waypoint')
);

const hasMapLinks = computed(
  () => (props.document.maps && props.document.maps.length !== 0) || props.document.maps_info
);

// something under the map in the box (profile, links, buttons): the map then does not reach the bottom of the card
const hasFooter = computed(
  () =>
    hasProfile.value ||
    hasProtectionArea.value ||
    showStatisticsLink.value ||
    Boolean(showDownloadTraceButtons.value) ||
    Boolean(hasMapLinks.value)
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

function onPinClicked() {
  togglePinToSide(true);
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
useEscapeLayer(fullWindow, () => {
  if (!fullscreenElement()) setPinnedMode(0);
});

function resizePin() {
  togglePinToSide(false);
}

function downloadKml() {
  downloadFeature(writeKml, '.kml', KML_MIME);
}

function downloadGpx() {
  downloadFeature(writeGpx, '.gpx', GPX_MIME);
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

// pins the map on the side (or the whole window) asked for by the link of the page (?pin=top); a side that is not
// available here (the right one on a phone) gives the first one
function pinAtStart() {
  const pin = parseMapUrl(route.query).pin;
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
});

onBeforeUnmount(() => {
  bus.off('elevation_profile', onElevationProfile);
  window.removeEventListener('resize', resizePin);
  if (pinnedMode.value) setPinnedMode(0);
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.protection-areas-link {
  margin: 0.5rem 0;
}

.protection-areas-link a {
  text-decoration: underline;
}

.buttons .button span + span,
.buttons .button .fa-icon + span {
  margin-left: 0.4rem;
}

.map-container {
  scroll-margin-top: calc(var(--c2c-header-height) + 0.5rem);
  margin-top: 1rem;
  margin-bottom: 1rem;
  background: beige;

  /* follows the width of the map column: a percentage padding is one of the width of the box, where the map (absolute,
     filling it) is sized. Not aspect-ratio, whose min/max-height Safari does not pass on to the map */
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

/* a page with joined cards (helpers.css): the map up to the sides of its card, and to its bottom when nothing follows,
   then inside the padding as the window widens. Not a pinned or full screen map, out of the card */
@media screen and (--c2c-min-tablet) {
  .is-joined-cards :not(:fullscreen) > .map-container.fill-parent {
    margin-inline: calc(var(--joined-map-inset) - var(--joined-padding));
  }

  .is-joined-cards .map-box:not(.has-footer) {
    /* the empty row of buttons under the map pulls the bottom of the card up by 0.5rem: none under the map while the
       cards are joined, and the usual 1.4 times the inset of the sides (the margin of 1rem) once spaced */
    :not(:fullscreen) > .map-container.fill-parent {
      margin-bottom: calc(var(--joined-map-inset) * 1.4 + 0.5rem - var(--joined-padding));
    }
  }
}

/* phones, without an elevation profile: the map from edge to edge, out of the box, a little higher */
@media screen and (--c2c-mobile) {
  .map-box.is-edge-to-edge {
    margin-inline: -0.75rem; /* the padding of the column (.columns cancels that of the section) */
    padding: 0.5rem 0 0;
    box-shadow: none;
    background: none;

    .map-container.fill-parent {
      margin-top: 0.5rem;
      padding-top: clamp(275px, 80vw, 60vh);
    }
  }
}

:not([data-fullscreen]) > .map-container {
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
.full-window:not([data-fullscreen]) {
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
  :not([data-fullscreen]) > .map-container.pinned-to-top,
  .full-window:not([data-fullscreen]) {
    left: var(--c2c-sidemenu-width);
  }
}

/**
 * Fullscreen mode *with* elevation profile
 * Without the elevation profile it's the map-view
 * element that goes into fullscreen mode, so the
 * rule doesn't apply
 */
:is([data-fullscreen], .full-window) .map-container {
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
@media screen {
  html[data-theme='dark'] :is(.map-container, .full-window) {
    background: var(--app-dark-surface);
  }
}
</style>
