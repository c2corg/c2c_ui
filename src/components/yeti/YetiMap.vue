<template>
  <div class="column map-container">
    <div :id="fullscreenId" class="yeti-map" @dragover.prevent @drop.prevent="onDrop">
      <!-- the shared map: its layer panel is the one of the Layers tab (YetiView), the 3D view, the place search and the
           geolocation are its own. What Yeti draws on it: the overlays, added when it is loaded (#5648) -->
      <c2c-map
        ref="map"
        show3d
        show-recenter-on
        show-center-on-geolocation
        remember-settings
        remember-display
        snow-overlays
        ski-routes-selectable
        owner-draws-bulletins-and-routes
        overlay-scope="yeti"
        sync-view
        :settings-key="YETI_SETTINGS_KEY"
        :full-screen-element-id="fullscreenId"
        :layer-sections="['overlays', 'owner', 'slopes', 'basemaps']"
        :layer-panel-target="`#${YETI_LAYER_PANEL_ID}`"
        :extra-attributions="credits"
        :edit="edit"
        edit-closable
        @loaded="onLoaded"
        @zoom="onZoom"
        @edit="onEdit"
        @edit-end="Yetix.setEditMode(false)"
      >
        <template #layer-sections><yeti-layer-sections /></template>
        <!-- in the list of the tracks under a click: into "My outing" at once, without opening the sheet -->
        <template #track-actions="{ document, close }">
          <button
            type="button"
            class="sheet-outing-button is-in-list"
            :disabled="addingTrack !== null"
            :title="$gettext('Add to my outing')"
            :aria-label="$gettext('Add to my outing')"
            @click="addTrackToOuting(document, close)"
          >
            <fa-icon icon="plus" />
          </button>
        </template>
        <!-- in the sheet of a route or an outing: its track into "My outing" -->
        <template #sheet-actions="{ document }">
          <button
            type="button"
            class="sheet-outing-button"
            :disabled="!hasGpsTrack(document) || addingTrack !== null"
            :title="$gettext('Add to my outing')"
            :aria-label="$gettext('Add to my outing')"
            @click="addSheetToOuting(document!)"
          >
            <fa-icon icon="plus" />
          </button>
        </template>
        <!-- in the sheet of the ski routes selected: into "My outing" -->
        <template #route-actions="{ routes }">
          <button
            type="button"
            class="sheet-outing-button"
            :title="$gettext('Add to my outing')"
            :aria-label="$gettext('Add to my outing')"
            @click="addToOuting(routes)"
          >
            <fa-icon icon="plus" />
          </button>
        </template>
      </c2c-map>
      <!-- what the layers on show tell: the risk, the winter routes -->
      <yeti-map-legend />
      <!-- the message shown once the routes are added: the sheet is gone by then -->
      <div>
        <toast ref="toastLayer">
          <template #title>{{ addedTitle }}</template>
          <span>
            {{ $ngettext('%{n} route added to your outing', '%{n} routes added to your outing', addedRoutes) }}
          </span>
        </toast>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, toRaw, useId, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import C2cMap, { type MapEdit } from '@/components/map/C2cMap.vue';
import type { DensityTrack } from '@/components/map/density-overlays';
import type { MapLoaded, MapPointerHandler } from '@/components/map/map-extension';
import { winterRouteTitle } from '@/components/map/winter-route';
import Toast from '@/components/yeti/Toast.vue';
import YetiMapLegend from '@/components/yeti/YetiMapLegend.vue';
import YetiLayerSections from '@/components/yeti/maplibre/YetiLayerSections.vue';
import { fetchRouteDocument, frameRouteDocument } from '@/components/yeti/maplibre/route-document';
import { editGeometryToRoute, routeToEditGeometry } from '@/components/yeti/maplibre/route-edit';
import { yetiOverlays } from '@/components/yeti/maplibre/yeti-overlays';
import { importRouteFile } from '@/components/yeti/route-import';
import { migrateStoredLayers, YETI_LAYER_PANEL_ID, YETI_SETTINGS_KEY } from '@/components/yeti/yeti-map-settings';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import type { RouteLine, SelectedBulletin, WinterRoute } from '@/components/yeti/yetix-types';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { cancelFullscreen, exitFullscreen, fullscreenElement } from '@/js/fullscreen';
import { hasGpsTrack } from '@/js/geo/document-gps-file';
import { fromLonLat, geometryToLonLat, toLonLat } from '@/js/geo/projection';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import { toast as showToast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { getPreferences } from '@/js/vue-plugins/local-storage';

const Yetix = useYetixStore();

// the position is stored under the name the component had, as that of the OpenLayers map: in EPSG:3857, and its zoom
const preferences = getPreferences('Yeti');
const ROUTE_DOCUMENT_KEY = 'yeti-map-features-document-id';
const route = useRoute();
const router = useRouter();

const DEFAULT_CENTER = [6.25, 45.15];
const DEFAULT_ZOOM = 6;

// the zoom of OpenLayers, whose tiles are 256 pixels wide: Yeti's limits and its stored position are in it, MapLibre's
// are one less
const TILE_SIZE_ZOOM_OFFSET = 1;
const yetiZoom = (zoom: number) => Math.round((zoom + TILE_SIZE_ZOOM_OFFSET) * 10) / 10;

// the choices of the OpenLayers map, before the shared one reads its settings
migrateStoredLayers();

const mapElement = useTemplateRef<InstanceType<typeof C2cMap>>('map');
const fullscreenId = useId();

// the view of the last visit, unless the link says where to look (?bbox, which the map shows itself). Read now: the map
// writes its own view there as soon as it is made, before it is loaded
const linkedView = !!route.query.bbox;
const { $documentUtils, $gettext, $language } = useGlobalProperties();
const overlays = yetiOverlays($gettext);
onBeforeUnmount(() => overlays.forEach((overlay) => overlay.remove()));

// a GPS file dropped on the map is the route
function onDrop(event: DragEvent) {
  const file = event.dataTransfer?.files[0];
  if (file) void importRouteFile(file, $gettext);
}

// --- the ski routes selected, or the document whose sheet is open, added to the route ---

const toastLayer = useTemplateRef<InstanceType<typeof Toast>>('toastLayer');
const addedRoutes = ref(0);
const addedTitle = ref('');

function addToOuting(routes: WinterRoute[]) {
  routes.forEach((winterRoute) => yetixEvents.emit('addFeature', winterRoute));
  if (routes.length === 1) Yetix.setFeaturesTitle(winterRouteTitle(routes[0], $gettext, $language.current));
  Yetix.setWinterRoutes([]);
  Yetix.setShowWinterRoute(false);
  void showAdded(routes.length, $gettext('Winter routes'));
}

// the track of a route or an outing of Camptocamp (the full document, in EPSG:3857 as the API keeps it)
function addDocumentToOuting(document: C2cDocument) {
  const title = $documentUtils.getDocumentTitle(document, $language.current ?? undefined);
  yetixEvents.emit('addFeature', { geometry: geometryToLonLat(JSON.parse(document.geometry!.geom_detail!)) });
  Yetix.setFeaturesTitle(title);
  void showAdded(1, title);
}

function addSheetToOuting(document: C2cDocument) {
  addDocumentToOuting(document);
  mapElement.value!.closeSheet();
}

// a track of the map: the map has it simplified and without its elevations, the document has it whole
const addingTrack = ref<number | null>(null);
let unmounted = false;
onBeforeUnmount(() => (unmounted = true));

async function addTrackToOuting(track: DensityTrack, close: () => void) {
  addingTrack.value = track.document_id;
  try {
    const service = (track.type === 'r' ? c2c.route : c2c.outing) as DocumentService;
    const document = (await service.get(track.document_id, $language.current)).data as C2cDocument;
    if (unmounted) return;
    if (!hasGpsTrack(document)) throw new Error('The document has no track');
    close();
    addDocumentToOuting(document);
  } catch {
    if (!unmounted) showToast({ message: $gettext('Error while loading data'), type: 'is-danger' });
  } finally {
    addingTrack.value = null;
  }
}

async function showAdded(count: number, title: string) {
  addedRoutes.value = count;
  addedTitle.value = title;
  // "My outing"
  Yetix.setActiveTab(2);
  // the message with its count
  await nextTick();
  toastLayer.value!.toast({ duration: 2000 });
}

// --- the route: drawn by routeOverlay, edited by the editor of the shared map (the `edit` prop) ---

// the geometry the editor has, and the lines it gave the store last: another array in the store comes from a panel
// (the elevations, a GPS file, a winter route), a step of the history of the edition
const editGeometry = shallowRef<EditGeometry>({ point: null, lines: [] });
let lastGiven: RouteLine[] | null = null;
// each edition, its own history
const editSession = ref(0);

const edit = computed<MapEdit | null>(() =>
  Yetix.editMode
    ? {
        geometry: editGeometry.value,
        pointEditable: false,
        linesEditable: true,
        // a route has several segments: the button is not to be looked for
        newLineShown: true,
        color: 'hsl(60, 100%, 50%)',
        key: editSession.value,
      }
    : null
);

function onEdit(geometry: EditGeometry) {
  editGeometry.value = geometry;
  lastGiven = editGeometryToRoute(geometry);
  Yetix.setFeatures(lastGiven);
}

watch(
  () => Yetix.editMode,
  (editing) => {
    if (!editing) return;
    editSession.value++;
    editGeometry.value = routeToEditGeometry(Yetix.features);
  },
  { immediate: true }
);

const defaultTitle = $gettext(Yetix.featuresTitle);
Yetix.setFeaturesTitle(defaultTitle);

watch(
  () => Yetix.features,
  (lines, previous) => {
    // Restoring a saved route does not associate it with the page that opened it.
    if (previous) {
      const documentId = lines.length ? (route.params.document_id ?? null) : null;
      if (preferences.get(ROUTE_DOCUMENT_KEY) !== documentId) preferences.set(ROUTE_DOCUMENT_KEY, documentId);
    }
    Yetix.setFeaturesLength(lines.reduce((total, line) => total + line.length, 0));
    if (Yetix.editMode && toRaw(lines) !== lastGiven) editGeometry.value = routeToEditGeometry(lines);
  },
  { immediate: true }
);

// a route of Camptocamp, emptied: its address goes, and the title is the default again
function forgetEmptyRoute() {
  if (route.params.document_id) void router.replace({ path: '/' + String(route.name) });
  Yetix.setFeaturesTitle(defaultTitle);
}
watch(
  () => Yetix.features.length,
  (length) => {
    if (!length) forgetEmptyRoute();
  }
);

// the credits of what the overlays show, by overlay: in the attributions of the map
const creditsByOwner = ref<Record<string, string[]>>({});
const credits = computed(() => Object.values(creditsByOwner.value).flat());

// in the Bulletin tab of the panel (YetiView), which the map in fullscreen would hide: left first, for the tab to be
// scrolled to in the page
async function openBulletin(bulletin: SelectedBulletin) {
  const wrapper = document.getElementById(fullscreenId);
  if (wrapper) {
    // one asked and not answered yet would cover the tab later
    cancelFullscreen(wrapper);
    if (wrapper.contains(fullscreenElement())) await exitFullscreen();
  }
  Yetix.setSelectedBulletin(bulletin);
}

function onLoaded({ map, anchors, sheet, context }: MapLoaded) {
  const host = {
    ...context,
    addPointerHandler: (handler: MapPointerHandler) => mapElement.value!.addPointerHandler(handler),
    sheet,
    openBulletin,
    directBulletin: true,
    setAttributions(owner: string, list: string[]) {
      const others = Object.entries(creditsByOwner.value).filter(([name]) => name !== owner);
      creditsByOwner.value = Object.fromEntries(list.length ? [...others, [owner, list]] : others);
    },
  };
  overlays.forEach((overlay) => overlay.add(map, anchors, host));
  if (!linkedView) {
    const stored = preferences.get<{ center: number[]; zoom: number } | undefined>('yeti-map-position');
    map.jumpTo({
      center: (stored ? toLonLat(stored.center) : DEFAULT_CENTER) as [number, number],
      zoom: (stored?.zoom ?? DEFAULT_ZOOM) - TILE_SIZE_ZOOM_OFFSET,
    });
  }
  map.on('moveend', () => storePosition(map));

  // a route of Camptocamp (/yeti/1234)
  const documentId = route.params.document_id;
  if (documentId && !(Yetix.hasFeatures && preferences.get(ROUTE_DOCUMENT_KEY) === documentId)) {
    // the route it replaces: if the user imports or edits one while it is asked, that one stays
    const started = toRaw(Yetix.features);
    fetchRouteDocument(Number(documentId), $language.current!, (document) => $documentUtils.getDocumentTitle(document))
      .then((loaded) => {
        if (toRaw(Yetix.features) !== started) return;
        // the zoom of Yeti, one more than MapLibre's
        // the link shows its route: the view of the user is kept for the next visit, until they move the map
        framingRoute = true;
        frameRouteDocument(map, loaded, Yetix.VALID_MINIMUM_MAP_ZOOM - TILE_SIZE_ZOOM_OFFSET);
        framingRoute = false;
        Yetix.setFeatures(loaded.lines);
        // a route without detail: its place is shown, and it is no route of Yeti
        if (loaded.lines.length) Yetix.setFeaturesTitle(loaded.title);
        else forgetEmptyRoute();
      })
      .catch((error) => console.warn(error));
  }
}

// the moves of a frame are made at once (no animation)
let framingRoute = false;

function storePosition(map: MapLibreMap) {
  if (framingRoute) return;
  const { lng, lat } = map.getCenter();
  preferences.set('yeti-map-position', { center: fromLonLat([lng, lat]), zoom: yetiZoom(map.getZoom()) });
}

// emitted at each move, only a change is told to the store
function onZoom(zoom: number) {
  if (Yetix.mapZoom !== yetiZoom(zoom)) Yetix.setMapZoom(yetiZoom(zoom));
}

// YetiView checks the extent of the risk
defineExpose({ getExtent: (projection?: string) => mapElement.value!.getExtent(projection) });
</script>

<style scoped>
@import '@/assets/css/media.css';

.yeti-map {
  /* the map is what the legend is placed in, not the padded column around it */
  position: relative;
  width: 100%;
  height: 100%;
}

.map-container {
  position: relative;
  padding-left: 0;
}

@media screen and (--c2c-max-tablet) {
  .map-container {
    /* under the form, the page scrolls: most of the window, which leaves room for the bars of the phone layout. svh, not
       dvh: the address bar of the phones shows and hides while scrolling, and a dvh height would resize the map then,
       moving its content (the map keeps its center) */
    height: 75svh;
    padding: 0;
  }
}

@media screen and (--c2c-min-tablet) {
  .map-container {
    min-height: 100%;
  }
}

/* "Add to my outing", a round icon button of the header of the sheets (a route, an outing, the ski routes) */
.sheet-outing-button {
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

  &.is-in-list {
    align-self: center;
  }

  /* no track, or not known yet */
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}
</style>
