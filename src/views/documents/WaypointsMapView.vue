<template>
  <!-- the waypoints on a map filling the page, with the density of the outings and of the routes further out -->
  <div class="waypoints-map-view fills-window" :class="{ 'is-mobile': $screen.isMobile }" v-on="dropListeners">
    <html-header :title="$gettext('map')" />
    <div class="waypoints-map-view-map">
      <c2c-map
        v-if="route.query.bbox"
        ref="map"
        :key="mapKey"
        :documents="shownWaypoints"
        :near-track="near"
        :highlighted-document="highlightedWaypoint"
        :user-tracks="userTracks"
        :highlighted-user-tracks="highlightedUserTracks"
        :tracks-filters="overlayFilters.outing"
        :routes-filters="overlayFilters.route"
        :density-settings-title="$gettext('Activities')"
        :density-filter-count="overlayActivityList.length"
        overlay-scope="map"
        snow-overlays
        airspaces-overlay
        ski-routes-selectable
        sync-url
        force-filter
        :monochrome-markers="route.query[MONOCHROME_URL_KEY] === 'true'"
        show-center-on-geolocation
        show-recenter-on
        show3d
        :edit="edit"
        edit-closable
        @edit="onEdit"
        @edit-end="endEdit"
        @highlight-document="highlightedDocument = $event"
        @highlight-user-track="highlightedUserTrack = $event"
        @user-track-clicked="selectedTracks = [$event]"
        @overlay-tracks="overlayTracks = $event"
        @zoom="zoom = $event"
        @waypoints-overlay="waypointsShown = $event"
        @protection-areas="protectionAreasShown = $event"
        protection-areas-by-default
      >
        <!-- the activities the Outings and Routes overlays show: behind the gear of each, and the ones chosen under them -->
        <template #density-settings><overlay-activity-filter /></template>
        <template #density-filters><overlay-activity-tags /></template>
        <!-- a route or an outing: its track goes to the tracks of the panel -->
        <template #sheet-actions="{ document }">
          <!-- an icon in the header of the sheet: a button of text took a row of its own -->
          <button
            type="button"
            class="sheet-track-button"
            :class="{ 'is-added': inMyTracks(document) }"
            :disabled="!document || (!inMyTracks(document) && !hasGpsTrack(document))"
            :title="inMyTracks(document) ? $gettext('In my tracks') : $gettext('Add to my tracks')"
            :aria-label="inMyTracks(document) ? $gettext('In my tracks') : $gettext('Add to my tracks')"
            @click="addToMyTracks(document!)"
          >
            <fa-icon :icon="inMyTracks(document) ? 'check' : 'plus'" />
          </button>
        </template>
        <!-- the ski routes selected: their lines go to the tracks of the panel too -->
        <template #route-actions="{ routes }">
          <button
            type="button"
            class="sheet-track-button"
            :class="{ 'is-added': routesInMyTracks(routes) }"
            :title="routesInMyTracks(routes) ? $gettext('In my tracks') : $gettext('Add to my tracks')"
            :aria-label="routesInMyTracks(routes) ? $gettext('In my tracks') : $gettext('Add to my tracks')"
            @click="addRoutesToMyTracks(routes)"
          >
            <fa-icon :icon="routesInMyTracks(routes) ? 'check' : 'plus'" />
          </button>
        </template>
      </c2c-map>
      <div v-if="hint" class="map-hint" :class="{ 'is-bottom': editing }" role="status">{{ hint }}</div>
      <!-- a GPS file dragged over the page -->
      <div v-if="dragging" class="map-drop-zone">
        <span>{{ $gettext('Drop your GPS files here: they stay in this browser') }}</span>
      </div>
    </div>
    <map-tracks-panel
      ref="panel"
      v-model:selected="selectedTracks"
      v-model:along="along"
      v-model:reach="reach"
      class="waypoints-map-view-panel"
      :waypoints="shownWaypoints"
      :waypoints-missing="!!near && waypointsAlongMissing"
      :near="near"
      :show-waypoints="waypointsShown"
      :overlay-tracks="overlayTracks"
      :highlighted-document="highlightedDocument"
      :highlighted-user-track="highlightedUserTrack"
      :bottom="$screen.isMobile"
      :edited-track="editedTrackId"
      :drawing="editing && !editedTrackId"
      @edit-track="editTrack"
      @draw-track="drawTrack"
      @highlight-document="highlightFromPanel"
      @highlight-user-track="highlightedUserTrack = $event"
      @fit="fitLonLat"
      @open-document="mapEl?.openSheet($event)"
    />
    <!-- the help of the editor, over the panel -->
    <div class="waypoints-map-view-help" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import C2cMap, { type MapEdit } from '@/components/map/C2cMap.vue';
import MapTracksPanel from '@/components/map/MapTracksPanel.vue';
import OverlayActivityFilter from '@/components/map/OverlayActivityFilter.vue';
import OverlayActivityTags from '@/components/map/OverlayActivityTags.vue';
import { EUROPE_BBOX, WIDE_BBOX } from '@/components/map/default-extents';
import type { DensityTrack } from '@/components/map/density-overlays';
import { PROTECTION_AREAS_MIN_ZOOM } from '@/components/map/map-layers';
import { BBOX_URL_KEY, MONOCHROME_URL_KEY, withoutDisplaySettings } from '@/components/map/map-url-keys';
import { DEFAULT_REACH, fetchAlong, nearTrack, waypointPosition } from '@/components/map/near-track';
import { overlayActivities, overlayActivityFilters } from '@/components/map/overlay-activities';
import { WAYPOINTS_LIMIT, waypointsZoomedIn } from '@/components/map/waypoints-overlay';
import { winterRouteTitle } from '@/components/map/winter-route';
import type { WinterRoute } from '@/components/yeti/yetix-types';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useFileDrop } from '@/js/composables/file-drop';
import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  documentGpsFile,
  documentSource,
  hasGpsTrack,
  winterRouteGpsFile,
  winterRouteSource,
} from '@/js/geo/document-gps-file';
import { type GpsFile, type GpsTrack, newId, nextColor, trackGeometry3857 } from '@/js/geo/gps-file';
import { gpsTrackEditGeometry, gpsTrackGeometry } from '@/js/geo/track-edit/document-geometry';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useGpsFilesStore } from '@/stores/gps-files';
import { useOfflineStore } from '@/stores/offline';

// the waypoints are shown from a zoom, at most a number of them (waypoints-overlay.ts, shared with the "Waypoints" overlay
// of the other maps); further out, the overlays show where the routes and the outings are
const ROUTE_NAME = 'waypoints-map';

const route = useRoute();
const router = useRouter();
const { $gettext, $language, $screen, $documentUtils } = useGlobalProperties();

const zoom = ref<number | null>(null);
// the "Waypoints" button of the map: off, no waypoint is fetched nor shown
const waypointsShown = ref(true);
// the "Sensitive areas" button of the map (it says at once whether they are shown)
const protectionAreasShown = ref(false);
// offline, the map neither loads nor shows the sensitive areas: zooming in would not bring them
const offline = useOfflineStore();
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

// the overlays have a filter of their own, which is not the search of the waypoints: the activities of the gear of the
// Outings and Routes chips (?oact=, kept out of that search by withoutDisplaySettings), the same for both
const overlayActivityList = computed(() => overlayActivities(route.query));
const overlayFilters = computed(() => overlayActivityFilters(overlayActivityList.value));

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

const zoomedIn = computed(() => waypointsZoomedIn(zoom.value));
const searchQuery = computed(() => withoutDisplaySettings(route.query));
// the search, once zoomed in enough
const search = computed(() =>
  route.name === ROUTE_NAME && route.query.bbox && zoomedIn.value && waypointsShown.value
    ? JSON.stringify(searchQuery.value)
    : null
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

const mapEl = useTemplateRef<InstanceType<typeof C2cMap>>('map');
const panelEl = useTemplateRef<{
  importFiles(files: FileList | File[]): Promise<void>;
  addGpsFile(file: GpsFile): Promise<void>;
}>('panel');
const gpsFiles = useGpsFilesStore();
const highlightedUserTrack = ref<string | null>(null);
const selectedTracks = ref<string[]>([]);
// drawn thicker on the map: the track hovered (on the map or in the panel), and the ones selected
const highlightedUserTracks = computed(() =>
  highlightedUserTrack.value ? [...selectedTracks.value, highlightedUserTrack.value] : selectedTracks.value
);
const overlayTracks = ref<DensityTrack[]>([]);

// the visible tracks of the visible files, the one selected drawn thicker too; not the one edited, the editor draws it
const userTracks = computed(() =>
  gpsFiles.files
    .filter((file) => file.visible)
    .flatMap((file) => file.tracks.filter((track) => track.visible && track.id !== editedTrackId.value))
    .map((track) => ({ id: track.id, color: track.color, geometry: track.geometry }))
);

// "Add to my tracks", in the sheet of a route or an outing: the track of its full document (the one of the lists is
// simplified, without elevations), once; the next click shows the track already there
const inMyTracks = (document: C2cDocument | null) =>
  !!document && gpsFiles.files.some((file) => file.source === documentSource(document));

function addToMyTracks(document: C2cDocument) {
  // the file already there first: the document may have lost its track since
  const existing = gpsFiles.files.find((file) => file.source === documentSource(document));
  const file =
    existing ?? documentGpsFile(document, $documentUtils.getDocumentTitle(document, $language.current ?? undefined));
  if (file) void panelEl.value?.addGpsFile(file);
}

// "Add to my tracks", in the sheet of the ski routes: each in a file of its own (without elevations: the WMS has none)
const routesInMyTracks = (routes: WinterRoute[]) =>
  routes.every((winterRoute) => gpsFiles.files.some((file) => file.source === winterRouteSource(winterRoute)));

async function addRoutesToMyTracks(routes: WinterRoute[]) {
  for (const winterRoute of routes) {
    const file =
      gpsFiles.files.find((other) => other.source === winterRouteSource(winterRoute)) ??
      winterRouteGpsFile(winterRoute, winterRouteTitle(winterRoute, $gettext, $language.current));
    // one after the other: the panel reads its files before it adds one
    if (file) await panelEl.value?.addGpsFile(file);
  }
}

// --- a track edited on the map, or a new one drawn (track-editor.ts) ---

const editing = ref(false);
// the track edited; null while a new one has no track yet (fewer than 2 points)
const editedTrackId = ref<string | null>(null);
const editGeometry = shallowRef<EditGeometry>({ point: null, lines: [] });
// each edition, its own history
const editSession = ref(0);
const editColor = ref<string | undefined>(undefined);

const findTrack = (id: string | null) =>
  id ? gpsFiles.files.flatMap((file) => file.tracks).find((track) => track.id === id) : undefined;

const edit = computed<MapEdit | null>(() =>
  editing.value
    ? {
        geometry: editGeometry.value,
        pointEditable: false,
        linesEditable: true,
        // the track's own colour, which the panel may change
        color: findTrack(editedTrackId.value)?.color ?? editColor.value,
        key: editSession.value,
        helpTarget: '.waypoints-map-view-help',
      }
    : null
);

// --- along my track: the lists and the map keep to what is along the track selected, wherever the view is ---

const along = ref(false);
// how far from the track the waypoints are shown, in metres
const reach = ref(DEFAULT_REACH);
// the geometry of the track is replaced when it is edited: its index follows
const nearGeometry = computed(() =>
  along.value ? findTrack(selectedTracks.value.at(-1) ?? null)?.geometry : undefined
);
const near = computed(() =>
  nearGeometry.value ? nearTrack(trackGeometry3857({ geometry: nearGeometry.value })) : null
);
const waypointsAlong = shallowRef<C2cDocument[]>([]);
// there are too many of them around the track, the API did not give them all
const waypointsAlongMissing = ref(false);

let alongRequest: AbortController | undefined;
async function loadAlong() {
  alongRequest?.abort();
  const track = near.value;
  if (!track || !waypointsShown.value) {
    waypointsAlong.value = [];
    waypointsAlongMissing.value = false;
    return;
  }
  const { signal } = (alongRequest = new AbortController());
  const distance = reach.value;
  const filters = { ...searchQuery.value, limit: WAYPOINTS_LIMIT, pl: $language.current };
  try {
    const { items, truncated } = await fetchAlong(
      track,
      distance,
      async (bbox) => {
        const { data } = await (c2c.waypoint as DocumentService).getAll({ ...filters, [BBOX_URL_KEY]: bbox }, signal);
        const documents = data.documents as C2cDocument[];
        return { items: documents, truncated: data.total > documents.length };
      },
      (waypoint) => waypoint.document_id
    );
    if (signal.aborted) return;
    waypointsAlong.value = items
      .map((waypoint) => ({ waypoint, place: track.nearest(waypointPosition(waypoint), distance) }))
      .filter(({ place }) => place)
      .sort((a, b) => a.place!.along - b.place!.along)
      .map(({ waypoint }) => waypoint);
    waypointsAlongMissing.value = truncated;
  } catch {
    // given up for a newer one, or no network: the waypoints shown stay
  }
}
// the filters of the page: the extent, which moves with the map, is not one of them here
const alongFilters = computed(() => JSON.stringify({ ...searchQuery.value, [BBOX_URL_KEY]: undefined }));
let alongTimeout: ReturnType<typeof setTimeout> | undefined;
function cancelAlong() {
  clearTimeout(alongTimeout);
  alongRequest?.abort();
}
watch([near, reach, waypointsShown, alongFilters], () => {
  // the answer to what was asked before is not the one to show
  cancelAlong();
  // a track being drawn changes at each click
  alongTimeout = setTimeout(loadAlong, 400);
});
onBeforeUnmount(cancelAlong);

const shownWaypoints = computed(() => (near.value ? waypointsAlong.value : waypoints.value));

function editTrack(id: string | null) {
  const track = findTrack(id);
  if (!track) {
    endEdit();
    return;
  }
  editing.value = true;
  editedTrackId.value = track.id;
  editColor.value = track.color;
  editGeometry.value = gpsTrackEditGeometry(track.geometry);
  editSession.value++;
  selectedTracks.value = [track.id];
}

function drawTrack() {
  if (editing.value && !editedTrackId.value) {
    endEdit();
    return;
  }
  editing.value = true;
  editedTrackId.value = null;
  editColor.value = nextColor();
  editGeometry.value = { point: null, lines: [] };
  editSession.value++;
}

function onEdit(geometry: EditGeometry) {
  editGeometry.value = geometry;
  // the store keeps [lon, lat, elevation, time], 0 where unknown
  const trackGeometry = gpsTrackGeometry(geometry);
  if (!trackGeometry) return;
  if (editedTrackId.value) {
    gpsFiles.setTrackGeometry(editedTrackId.value, trackGeometry);
    return;
  }
  // a new track, once it has a line: in a file of its own
  const name = `${$gettext('Drawn track')} ${new Date().toLocaleString($language.current ?? undefined)}`;
  const track: GpsTrack = { id: newId(), name, geometry: trackGeometry, color: editColor.value!, visible: true };
  gpsFiles.add({ id: newId(), name, tracks: [track], waypoints: [], visible: true, added: Date.now() });
  editedTrackId.value = track.id;
  selectedTracks.value = [track.id];
}

// the track hidden, or its file: it is no longer on the map to edit
watch(
  () => {
    const track = findTrack(editedTrackId.value);
    const file = gpsFiles.files.find((other) => track && other.tracks.includes(track));
    return !!track && (!track.visible || !file?.visible);
  },
  (hidden) => hidden && endEdit()
);

function endEdit() {
  editing.value = false;
  editedTrackId.value = null;
}

// the track edited deleted from the panel
watch(
  () => editedTrackId.value && !findTrack(editedTrackId.value),
  (gone) => gone && endEdit()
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
const { dragging, listeners: dropListeners } = useFileDrop((files) => void panelEl.value?.importFiles(files));

const hint = computed(() => {
  // along a track, the zoom does not matter
  if (zoom.value === null || near.value) return null;
  // one hint for all that needs a closer view
  if (
    (waypointsShown.value && !zoomedIn.value) ||
    (protectionAreasShown.value && offline.online && zoom.value < PROTECTION_AREAS_MIN_ZOOM)
  ) {
    return $gettext('Zoom in to show more data');
  }
  if (waypointsShown.value && total.value > waypoints.value.length) {
    return `${$gettext('Zoom in to see all the waypoints')} (${waypoints.value.length} / ${total.value})`;
  }
  return null;
});
</script>

<style scoped>
/* "Add to my tracks", a round icon button of the header of the sheet of a route, an outing or ski routes */
.sheet-track-button {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  align-self: flex-start;
  width: 2.1rem;
  height: 2.1rem;
  border: 0;
  border-radius: 50%;
  background: var(--c2c-primary);
  color: white;
  font-size: 0.95rem;
  cursor: pointer;

  &.is-added {
    background: var(--c2c-white-ter);
    color: var(--c2c-primary-text);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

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

/* folded, on the side: a header floating over the map, which takes the whole width (the buttons stay at hand) */
.waypoints-map-view:not(.is-mobile) .waypoints-map-view-panel.is-collapsed {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  z-index: 3;
  width: auto;
  max-width: calc(100% - 1rem);
  border: 0;
  border-radius: 8px;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
}

.waypoints-map-view:not(.is-mobile) .waypoints-map-view-panel.is-collapsed :deep(.panel-header) {
  border-bottom: 0;
}

.waypoints-map-view-help {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: max(30%, 320px);
  max-width: 480px;
  pointer-events: none;
}

.is-mobile .waypoints-map-view-help {
  top: auto;
  left: 0;
  width: auto;
  max-width: none;
  height: 50%;
}

.waypoints-map-view.is-mobile {
  flex-direction: column;
}

.is-mobile .waypoints-map-view-panel {
  width: auto;
  max-width: none;
  height: 50%;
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
  /* under the search of a place (MapPlaceSearch.vue), which is too wide on a narrow map for both to fit on one row */
  top: 2.75rem;
  /* between the buttons of the map, on several lines if needed */
  right: 3rem;
  left: 3rem;
  width: fit-content;
  margin-inline: auto;
  z-index: 2;
  padding: 0.25rem 0.75rem;
  border-radius: 4px;
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font-size: 0.9rem;
  text-align: center;
  /* the map stays usable under it */
  pointer-events: none;

  /* the selection of the editor is at the top */
  &.is-bottom {
    top: auto;
    bottom: 0.5rem;
  }
}

/* the places found are listed under the search, where the hint is */
.waypoints-map-view-map:has(:deep(.ol-control-recenter-on input:focus)) .map-hint {
  visibility: hidden;
}
</style>
