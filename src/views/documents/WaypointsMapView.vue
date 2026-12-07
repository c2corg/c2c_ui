<template>
  <!-- the waypoints on a map filling the page, with the density of the outings and of the routes further out -->
  <div
    class="waypoints-map-view fills-window"
    :class="{ 'is-mobile': $screen.isMobile }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <html-header :title="$gettext('map')" />
    <div class="waypoints-map-view-map">
      <map-view
        v-if="route.query.bbox"
        ref="map"
        :key="mapKey"
        :documents="waypoints"
        :highlighted-document="highlightedWaypoint"
        :user-tracks="userTracks"
        :highlighted-user-tracks="highlightedUserTracks"
        :tracks-filters="overlayFilters.outing"
        :routes-filters="overlayFilters.route"
        sync-url
        force-filter
        :monochrome-markers="route.query[MONOCHROME_URL_KEY] === 'true'"
        show-center-on-geolocation
        show-recenter-on
        show3d
        @highlight-document="highlightedDocument = $event"
        @highlight-user-track="highlightedUserTrack = $event"
        @user-track-clicked="selectedTracks = [$event]"
        @overlay-tracks="overlayTracks = $event"
        @zoom="zoom = $event"
      />
      <div v-if="hint" class="map-hint" role="status">{{ hint }}</div>
      <!-- a GPS file dragged over the page -->
      <div v-if="dragging" class="map-drop-zone">
        <span>{{ $gettext('Drop your GPS files here: they stay in this browser') }}</span>
      </div>
    </div>
    <map-tracks-panel
      ref="panel"
      v-model:selected="selectedTracks"
      class="waypoints-map-view-panel"
      :waypoints="waypoints"
      :overlay-tracks="overlayTracks"
      :highlighted-document="highlightedDocument"
      :highlighted-user-track="highlightedUserTrack"
      :bottom="$screen.isMobile"
      @highlight-document="highlightFromPanel"
      @highlight-user-track="highlightedUserTrack = $event"
      @fit="fitLonLat"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import MapTracksPanel from '@/components/map/MapTracksPanel.vue';
import { EUROPE_BBOX, WIDE_BBOX } from '@/components/map/default-extents';
import { type DensityTrack, searchOverlayFilters } from '@/components/map/density-overlays';
import { MONOCHROME_URL_KEY, withoutDisplaySettings } from '@/components/map/map-url-keys';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useGpsFilesStore } from '@/stores/gps-files';

// the waypoints are shown from this zoom, at most this many (those of a view of a dense area fit); further out, the
// overlays show where the routes and the outings are. In OpenLayers zooms, as the other levels of the map (the tracks of
// the overlays from 13): the one of MapLibre plus one
const WAYPOINTS_MIN_ZOOM = 11;
const WAYPOINTS_LIMIT = 500;
const ROUTE_NAME = 'waypoints-map';

const route = useRoute();
const router = useRouter();
const { $gettext, $language, $screen } = useGlobalProperties();

const zoom = ref<number | null>(null);
const waypoints = ref<C2cDocument[]>([]);
const total = ref(0);
// a waypoint, or a route or an outing of the overlays (DensityTrack), hovered on the map or in the panel
const highlightedDocument = ref<C2cDocument | DensityTrack | null>(null);
// the waypoints are those the map draws as markers
const highlightedWaypoint = computed(() =>
  highlightedDocument.value?.type === 'w' ? (highlightedDocument.value as C2cDocument) : null
);
// a new map for a link without an extent (the menu entry, clicked again): it opens on the default one
const mapKey = ref(0);

// the search filters of the link apply to the overlays too
const overlayFilters = computed(() => searchOverlayFilters('waypoint', route.query));

// the map filters the waypoints with its extent, always: a link without one opens on a large area
watch(
  () => route.query.bbox,
  (bbox) => {
    // the page left: the watchers see the query of the next one
    if (bbox || route.name !== ROUTE_NAME) return;
    mapKey.value++;
    zoom.value = null;
    router.replace({ query: { ...route.query, bbox: $screen.isMobile ? EUROPE_BBOX : WIDE_BBOX } });
  },
  { immediate: true }
);

const zoomedIn = computed(() => zoom.value !== null && Math.round(zoom.value + 1) >= WAYPOINTS_MIN_ZOOM);
const searchQuery = computed(() => withoutDisplaySettings(route.query));
// the search, once zoomed in enough
const search = computed(() =>
  route.name === ROUTE_NAME && route.query.bbox && zoomedIn.value ? JSON.stringify(searchQuery.value) : null
);

// the waypoints shown stay until those of the next search come: the map does not blink at each move
let requested: string | null = null;
function load() {
  requested = search.value;
  if (!requested) {
    waypoints.value = [];
    total.value = 0;
    return;
  }
  const asked = requested;
  (c2c.waypoint as DocumentService)
    .getAll({ ...searchQuery.value, limit: WAYPOINTS_LIMIT, pl: $language.current })
    .then(({ data }) => {
      if (asked !== requested) return;
      waypoints.value = data.documents as C2cDocument[];
      total.value = data.total;
    });
}
watch(search, load, { immediate: true });

// --- the GPS files dropped on the map, and the panel of what it shows ---

const mapEl = useTemplateRef<{
  fitLonLat(extent: number[]): void;
  highlightOverlayTrack(type: string | null, id: number | null): void;
}>('map');
const panelEl = useTemplateRef<{ importFiles(files: FileList | File[]): Promise<void> }>('panel');
const gpsFiles = useGpsFilesStore();
const highlightedUserTrack = ref<string | null>(null);
const selectedTracks = ref<string[]>([]);
// drawn thicker on the map: the track hovered (on the map or in the panel), and the ones selected
const highlightedUserTracks = computed(() =>
  highlightedUserTrack.value ? [...selectedTracks.value, highlightedUserTrack.value] : selectedTracks.value
);
const overlayTracks = ref<DensityTrack[]>([]);

// the visible tracks of the visible files, the one selected drawn thicker too
const userTracks = computed(() =>
  gpsFiles.files
    .filter((file) => file.visible)
    .flatMap((file) => file.tracks.filter((track) => track.visible))
    .map((track) => ({ id: track.id, color: track.color, geometry: track.geometry }))
);

function fitLonLat(extent: number[] | null) {
  if (extent) mapEl.value?.fitLonLat(extent);
}

// hovered in the panel: a route or an outing is drawn thicker on the map, a waypoint gets its marker highlighted
function highlightFromPanel(document: { type?: string; document_id?: number } | null) {
  highlightedDocument.value = document as C2cDocument | DensityTrack | null;
  const track = document && document.type !== 'w' ? document : null;
  mapEl.value?.highlightOverlayTrack(track?.type ?? null, track?.document_id ?? null);
}

// the files dragged over the page: the map says where to drop them
const dragging = ref(false);
let dragDepth = 0;
const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');

function onDragEnter(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  dragging.value = true;
}

function onDragOver(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'copy';
}

function onDragLeave(event: DragEvent) {
  if (!hasFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dragging.value = false;
}

function onDrop(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  dragging.value = false;
  const files = Array.from(event.dataTransfer!.files);
  if (files.length) void panelEl.value?.importFiles(files);
}

const hint = computed(() => {
  if (zoom.value === null) return null;
  if (!zoomedIn.value) return $gettext('Zoom in to see the waypoints');
  if (total.value > waypoints.value.length) {
    return `${$gettext('Zoom in to see all the waypoints')} (${waypoints.value.length} / ${total.value})`;
  }
  return null;
});
</script>

<style scoped>
/* the map takes the whole page, under the navigation (and above the bottom bar of the phone layout): .fills-window,
   App.vue. The panel of what it shows is on its right, under it on a phone */
.waypoints-map-view {
  position: relative;
  display: flex;
}

.waypoints-map-view-map {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.waypoints-map-view-panel {
  flex: none;
  width: max(30%, 320px);
  max-width: 480px;
  border-left: 1px solid var(--c2c-grey-lighter);
}

.waypoints-map-view-panel.is-collapsed {
  width: auto;
}

.waypoints-map-view.is-mobile {
  flex-direction: column;
}

.is-mobile .waypoints-map-view-panel {
  width: auto;
  max-width: none;
  height: 35%;
  border-left: 0;
  border-top: 1px solid var(--c2c-grey-lighter);
}

.is-mobile .waypoints-map-view-panel.is-collapsed {
  height: auto;
}

.map-drop-zone {
  position: absolute;
  inset: 0.5rem;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 3px dashed var(--c2c-primary);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.6);
  font-size: 1.25rem;
  font-weight: bold;
  /* the drop goes to the page */
  pointer-events: none;
}

.map-hint {
  position: absolute;
  top: 0.5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  padding: 0.25rem 0.75rem;
  border-radius: 4px;
  background: var(--c2c-white);
  color: var(--c2c-text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font-size: 0.9rem;
  white-space: nowrap;
  /* the map stays usable under it */
  pointer-events: none;
}
</style>
