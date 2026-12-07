<template>
  <map-shell
    :shell="shell"
    :show3d="show3d"
    :class="{
      'c2c-map--flyover': flyover,
      'c2c-map--track-times': bigEnoughForTrackTimes || isFullscreen,
      [`c2c-map--cursor-${pointerCursor}`]: !!pointerCursor,
      'c2c-map--flyover-window': flyoverWindow || panoramaWindow,
    }"
    @toggle-3d="is3d ? close3d() : open3d()"
  >
    <template #overlay>
      <map-position-line v-if="positionLine" :line="positionLine" />
    </template>

    <template #controls-top-left>
      <div
        v-show="showPinToTopButton && !isFullscreen"
        class="ol-control ol-control-pin-to-top"
        :title="$gettext('Pin the map to a side of the screen')"
      >
        <button :aria-label="$gettext('Pin the map to a side of the screen')" @click.stop="$emit('pin-to-top-clicked')">
          <fa-icon icon="fa-regular fa-window-maximize" />
        </button>
      </div>

      <map-compass :shell="shell" />

      <map-locate-button
        v-show="showCenterOnGeolocation && !is3d"
        :following="followingPosition"
        :blocked="positionBlocked"
        @click="centerOnGeolocation"
      />

      <!-- the summits seen from the position followed, named over the camera (CameraView.vue, its code fetched once
           following): online, on a device with a camera -->
      <div v-if="cameraOffered" class="c2c-map-camera">
        <div class="ol-control ol-control-camera" :title="$gettext('See the surroundings with the camera')">
          <button :aria-label="$gettext('See the surroundings with the camera')" @click.stop="openCamera">
            <fa-icon icon="camera" />
          </button>
        </div>
      </div>
    </template>

    <!-- the edition of a geometry (the edit prop): its buttons -->
    <template #controls-right>
      <map-edit-toolbar
        v-if="edit && editorState && !is3d"
        :state="editorState"
        :lines-editable="edit.linesEditable"
        :point-editable="edit.pointEditable"
        :closable="editClosable"
        :resettable="!!initialEditGeometry"
        @action="onEditAction"
      />
    </template>

    <template #layer-panel>
      <map-layer-panel :layers="shell.layers" :sections="layerSections">
        <template #protection>
          <header v-translate>Protection areas</header>
          <!-- $gettext('Fauna protection areas') -->
          <div class="layer-group">
            <layer-button
              :layer="protectionAreasLayerButton"
              :selected="protectionAreasVisible"
              v-model:opacity="protectionAreasOpacity"
              @click="protectionAreasVisible = !protectionAreasVisible"
            />
          </div>
        </template>
        <template #overlays>
          <header v-translate>Overlays</header>
          <!-- $gettext('Outings') $gettext('Routes') -->
          <div class="layer-group">
            <layer-button
              v-for="type of DENSITY_TYPES"
              :key="type"
              @click="toggleDensityOverlay(type)"
              :selected="densityEnabled[type]"
              :layer="{ title: DENSITY_OVERLAYS[type].title, color: DENSITY_OVERLAYS[type].trackColor }"
            ></layer-button>
          </div>
        </template>
      </map-layer-panel>
    </template>

    <template #legend>
      <map-legend :entries="shell.legend.value" />
    </template>

    <!-- the panorama seen from the point of the document, or from the centre of the map (MapPanorama.vue, loaded when
         opened): on the map of a waypoint only (showPanorama); the terrain tiles are not downloaded with the offline
         topos -->
    <div
      v-if="showPanorama && show3d && online && !flyover"
      class="c2c-map-panorama"
      :class="{ 'c2c-map-panorama--above-play': canPlay }"
    >
      <div class="ol-control ol-control-panorama" :title="$gettext('Panorama', 'Map controls')">
        <button :aria-label="$gettext('Panorama', 'Map controls')" @click.stop="openPanorama">
          <fa-icon icon="mountain" />
        </button>
      </div>
    </div>
    <map-panorama
      v-if="panoramaFrom"
      :lon="panoramaFrom[0]"
      :lat="panoramaFrom[1]"
      :layer="panoramaLayer"
      :snap="panoramaSnap"
      @close="closePanorama"
      @show="showFromPanorama"
    />

    <camera-view
      v-if="cameraPosition"
      :position="cameraPosition"
      :lines="cameraLines"
      :waypoints="cameraWaypoints"
      @close="closeCamera"
      @show="showFromCamera"
      @open="openFromCamera"
    />

    <!-- the flyover of the track of an outing: in 3D, in full screen (MapFlyover.vue, loaded on the first play) -->
    <div v-if="canPlay" class="ol-control ol-control-play" :title="$gettext('Play the track', 'Map controls')">
      <button
        :aria-label="$gettext('Play the track', 'Map controls')"
        :disabled="flyoverLoading"
        @click.stop="startFlyover"
        @pointerenter="loadFlyover"
        @focus="loadFlyover"
      >
        <fa-icon :icon="flyoverLoading ? 'circle-notch' : 'play'" :spin="flyoverLoading" />
      </button>
    </div>

    <map-flyover
      v-if="flyover"
      :get-map="() => map!"
      :get-flight-layers="() => flightLayers"
      :parts="flyoverParts"
      :exaggeration="EXAGGERATION"
      :color="DOCUMENT_COLOR"
      @close="stopFlyover"
    />

    <div v-show="filterControlShown && online" class="ol-control ol-control-use-map-as-filter">
      <input
        id="filter-documents-with-map"
        class="switch is-rtl is-rounded is-info is-small"
        type="checkbox"
        v-model="filterDocumentsWithMap"
        @change="automaticBbox = false"
      />
      <label
        for="filter-documents-with-map"
        v-translate
        :title="filterDocumentsWithMap ? $gettext('Map filter on') : $gettext('Map filter off')"
      >
        Filter on map extent
      </label>
    </div>

    <map-place-search v-show="showRecenterOn && !is3d && online" :search="placeSearch" :on-top="!filterControlShown" />

    <div v-if="showDensityOverlays" ref="trackTooltip" class="ol-track-tooltip" v-show="trackTooltip">
      <template v-if="trackTooltip">
        <strong>{{ trackTooltip.document.title }}</strong>
        <span v-if="trackTooltip.document.date_end" class="track-meta">
          {{ $dateUtils.toLocalizedString(trackTooltip.document.date_end, 'll') }}
        </span>
        <document-rating :document="trackTooltip.document" class="track-meta" />
        <span v-if="trackTooltip.others" class="track-meta"
          >{{ $gettext('Others here:') }} {{ trackTooltip.others }}</span
        >
      </template>
    </div>

    <!-- the tracks under a click or a tap, in the map: the most recent outings first -->
    <div
      v-if="showDensityOverlays"
      v-show="trackPanelEntries.length"
      class="ol-track-panel"
      :class="{ 'is-opening': !trackPanelReady }"
    >
      <header>
        <strong>{{ $gettext('Tracks here') }}</strong>
        <button type="button" class="delete" :aria-label="$gettext('Close')" @click="closeTrackPanel" />
      </header>
      <p v-if="trackPanelTruncated" class="track-panel-note">
        {{ $gettext('Only the most recent ones are listed') }}
        <template v-if="trackPanelCount">({{ trackPanelCount.count }}{{ trackPanelCount.capped ? '+' : '' }})</template>
      </p>
      <ul>
        <li
          v-for="entry of trackPanelEntries"
          :key="`${entry.document.type}-${entry.document.document_id}`"
          @mouseenter="highlightTrack(entry)"
          @mouseleave="highlightTrack(null)"
        >
          <span class="track-swatch" :style="trackSwatchStyle(entry.document)" />
          <div class="track-description">
            <router-link
              :to="{
                name: $documentUtils.getDocumentType(entry.document.type),
                params: { id: entry.document.document_id },
              }"
              :target="openInNewTab ? '_blank' : undefined"
              @click="closeTrackPanel"
              >{{ entry.document.title }}</router-link
            >
            <div class="track-meta">
              <span v-if="entry.document.date_end">
                {{ $dateUtils.toLocalizedString(entry.document.date_end, 'll') }}
              </span>
              <document-rating :document="entry.document" />
              <activities :activities="entry.document.activities" class="is-size-5" />
            </div>
          </div>
        </li>
      </ul>
    </div>

    <!-- the document clicked or tapped: what it is, its first image, links to its page -->
    <map-document-sheet
      v-if="sheetDocument"
      :key="`${sheetDocument.type}-${sheetDocument.document_id}`"
      :document="sheetDocument"
      :class="{ 'is-below': sheetBelow }"
      :open-in-new-tab="openInNewTab"
      :opening="!sheetReady"
      @close="closeSheet"
      @open="closeSheet"
    />

    <biodiv-information v-if="protectionAreasVisible" ref="biodivWindow" :data="biodivData" />

    <swiss-protection-area-information
      v-if="protectionAreasVisible"
      ref="swissWindow"
      :data="swissProtectionAreaData"
    />
  </map-shell>
</template>

<script setup lang="ts">
// THE map of the site, on MapLibre: the documents of a page, the layers of the catalogue (map-layers.ts), and a 3D view
// on the same map (terrain, tilted camera, the paragliding flights in the air).
import type { Feature, FeatureCollection, Geometry, Point, Position } from 'geojson';
import {
  type CameraOptions,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  Marker,
  type SourceSpecification,
} from 'maplibre-gl';
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  type PropType,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute, useRouter, type LocationQueryRaw, type RouteLocationRaw } from 'vue-router';

import BiodivInformation from './BiodivInformation.vue';
import LayerButton from './LayerButton.vue';
import MapDocumentSheet from './MapDocumentSheet.vue';
import SwissProtectionAreaInformation from './SwissProtectionAreaInformation.vue';
import {
  DENSITY_FETCH_DEBOUNCE,
  DENSITY_OVERLAYS,
  DENSITY_TRACKS_MIN_ZOOM,
  DENSITY_TYPES,
  type DensityFilters,
  type DensityTrack,
  type DensityType,
  densityLayers,
  heatmapWeight,
  snapExtent,
  sortTracks,
  trackHighlightLayers,
} from './density-overlays';
import {
  addFlightLayers,
  type FlightLayers,
  findFlights,
  hasParaglidingTrack,
  loadFlightLayers,
  withoutParaglidingTracks,
} from './map-3d-flight-layers';
import { orthoLayerAt, orthoLayerOf } from './map-3d-layers';
import { type Marker3d, markerElement } from './map-3d-markers';
import {
  type Diff,
  type DocumentFeature,
  documentFeatures,
  documentLayers,
  featureKey,
  featureStyle,
  getDocumentIcon,
  type Label,
  LINE_CASING_COLOR,
  LINE_CASING_WIDTH,
  LINE_HIGHLIGHTED_CASING_WIDTH,
  LINE_HIGHLIGHTED_WIDTH,
  LINE_WIDTH,
  labelAnchor,
  loadIcons,
  toGeoJson,
} from './map-documents';
import {
  baseLayerOf,
  baseLayers,
  countryOfAreas,
  OFFLINE_BASE_LAYER,
  nationalOrthoLayers,
  rasterSource,
  swissExtent,
  swissProtectionLayers,
  worldLayer,
} from './map-layers';
import { MAP_URL_KEYS, withoutDisplaySettings } from './map-url-keys';
import { parseMapUrl, storedLayerCategory, storedMapSettings, storeMapSettings, withMapUrl } from './map-url-state';
import type { Waypoint as CameraWaypoint } from './panorama-peaks';
import { scrollPassthrough } from './scroll-passthrough';
import MapCompass from './shell/MapCompass.vue';
import MapLayerPanel from './shell/MapLayerPanel.vue';
import MapLegend from './shell/MapLegend.vue';
import MapLocateButton from './shell/MapLocateButton.vue';
import MapPlaceSearch from './shell/MapPlaceSearch.vue';
import MapPositionLine from './shell/MapPositionLine.vue';
import MapShell from './shell/MapShell.vue';
import { useFollowPosition } from './shell/use-follow-position';
import { type MapEdit, useMapEditor } from './shell/use-map-editor';
import { baseLayers3d } from './shell/use-map-layers';
import {
  anchorLayer,
  baseStyle,
  EXAGGERATION,
  MAX_ZOOM,
  MIN_ZOOM_LEVEL,
  rasterLayer,
  useMapShell,
} from './shell/use-map-shell';
import { usePlaceSearch } from './shell/use-place-search';
import { trackTimeElement, trackTimePoints } from './track-times';

import biodivSportsService from '@/js/apis/biodivsports-service';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import respecterCestProtegerService from '@/js/apis/respectercestproteger-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { emitMapTrackCursor } from '@/js/composables/map-track-cursor';
import { viewMode } from '@/js/composables/view-mode';
import debounce from '@/js/debounce';
import bus from '@/js/event-bus';
import { lineCoordinates } from '@/js/geo/geometry';
import {
  type Extent,
  extentFromLonLat,
  extentToLonLat,
  fromLonLat,
  geometryToLonLat,
  toLonLat,
} from '@/js/geo/projection';
import { opensInNewTab } from '@/js/new-tab';
import { replaceRoute } from '@/js/replace-route';
import { dayIn, formatTimeOfDay, timeZoneOf } from '@/js/time-zone';
import { toast } from '@/js/toast';
import { tracksOverlayEnabled } from '@/js/tracks-overlay';
import { documentLocation, type C2cDocument } from '@/js/vue-plugins/document-utils';
import { useOfflineStore } from '@/stores/offline';

// in EPSG:3857, as the extents given by and to the pages
const DEFAULT_EXTENT: Extent = [-400000, 5200000, 1200000, 6000000];
// the lines of the 3D view as on the 2D map: yellow on a dark casing, a little wider for the tilted view
const DOCUMENT_COLOR = '#ffff00';

// how far from a line or an icon a pointer still hits it, in pixels: the tracks are thin, a finger is not
const HIT_TOLERANCE = 6;
const TOUCH_HIT_TOLERANCE = 14;

// a track of a GPS file dropped on the map, in degrees
export type UserTrack = { id: string; color: string; geometry: Geometry };

export type { MapEdit } from './shell/use-map-editor';

// an area of BiodivSports
type BiodivResult = {
  id: number;
  name: string;
  description: string;
  info_url: string;
  kml_url: string;
  period: boolean[];
  geometry: Geometry;
};

const props = defineProps({
  documents: {
    type: Array as PropType<C2cDocument[]>,
    default: null,
  },
  // on: the waypoints all in the colour of the site, not in the one of their category
  monochromeMarkers: {
    type: Boolean,
    default: false,
  },
  showFilterControl: {
    type: Boolean,
    default: false,
  },
  // the results are not shown, only the map: it always filters them, until they are shown again
  forceFilter: {
    type: Boolean,
    default: false,
  },
  showRecenterOn: {
    type: Boolean,
    default: false,
  },
  showCenterOnGeolocation: {
    type: Boolean,
    default: false,
  },
  // the geolocation button follows the position (the document page) instead of centring the map on it once
  followPosition: {
    type: Boolean,
    default: false,
  },
  showProtectionAreas: {
    type: Boolean,
    default: false,
  },
  // the layers of the map are kept on this device, from a document page to the next one (not the overlays), and what the
  // map shows is written in the query of the page (?layer=ign&slopes=ign…), to share it or bookmark it; a link with them
  // shows them on its page. Only for the page of a document, whose query is not used for anything else (a listing's query
  // is its search filters)
  rememberSettings: {
    type: Boolean,
    default: false,
  },
  // the layers and overlays of the map are in the query of the page, next to its other parameters (those of a list of
  // documents: its search filters), to share a list with its map
  syncUrl: {
    type: Boolean,
    default: false,
  },
  // the side the page pinned the map on ('top', 'right', 'window'), written in the URL with the settings of the map
  pinnedSide: {
    type: String,
    default: '',
  },
  // search filters (the parameters of the documents listing) of the "Tracks" (outings) and "Routes" overlays, which
  // follow what the map shows. `null` means no filter.
  tracksFilters: {
    type: Object as PropType<DensityFilters>,
    default: null,
  },
  routesFilters: {
    type: Object as PropType<DensityFilters>,
    default: null,
  },
  biodivSportsActivities: {
    type: Array as PropType<string[] | null>,
    default: null,
  },
  // the two versions of a document in the diff view
  oldDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  newDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  highlightedDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  // in EPSG:3857
  initialExtent: {
    type: Array as PropType<number[] | null>,
    default: null,
  },
  // the element that goes full screen: the map and the elevation profile; else the map alone
  fullScreenElementId: {
    type: String as PropType<string | null>,
    default: null,
  },
  showPinToTopButton: {
    type: Boolean,
    default: false,
  },
  openInNewTab: {
    type: Boolean,
    default: false,
  },
  // the 3D button
  show3d: {
    type: Boolean,
    default: false,
  },
  // the button of the panorama (with the 3D view): the map of a waypoint, seen from it
  showPanorama: {
    type: Boolean,
    default: false,
  },
  // the tracks of the GPS files dropped on the map (/map): lines in degrees, each in its colour
  userTracks: {
    type: Array as PropType<UserTrack[] | null>,
    default: null,
  },
  // the ids of those drawn thicker: the one hovered, the ones selected
  highlightedUserTracks: {
    type: Array as PropType<string[]>,
    default: () => [],
  },
  // a geometry to edit on the map: the clicks edit it, they no longer open the documents
  edit: {
    type: Object as PropType<MapEdit | null>,
    default: null,
  },
  // the edition has a Done button (edit-end)
  editClosable: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  // the geometry edited, changed (EditGeometry)
  'edit',
  // the Done button of the edition (editClosable)
  'edit-end',
  'has-protection-area',
  'highlight-document',
  // the id of the GPS file track under the pointer, or null
  'highlight-user-track',
  'move',
  // the routes and outings drawn by the overlays (from DENSITY_TRACKS_MIN_ZOOM), sorted, or none
  'overlay-tracks',
  'pin-to-top-clicked',
  'stop-clicked',
  'user-track-clicked',
  'waypoint-clicked',
  // the zoom of the map, when it is loaded and after each move
  'zoom',
]);

const route = useRoute();
const router = useRouter();
// the settings of the document maps on this device, and what the link of the page says (it wins, for this page only)
const initialSettings = props.rememberSettings
  ? { ...storedMapSettings(), ...parseMapUrl(route.query) }
  : props.syncUrl
    ? parseMapUrl(route.query)
    : {};
const { $documentUtils, $gettext, $language } = useGlobalProperties();
const trackTooltipEl = useTemplateRef<HTMLElement>('trackTooltip');
const biodivWindowEl = useTemplateRef<{ show(): void }>('biodivWindow');
const swissWindowEl = useTemplateRef<{ show(): void }>('swissWindow');

// the buttons are bigger on touch screens
const isTouchDevice = 'ontouchstart' in window;

// the layers downloaded on this device with the documents of the map (their offline topos): offered without a network
const offline = useOfflineStore();
const downloadedLayers = computed(() => {
  const titles = new Set<string>();
  for (const document of props.documents ?? []) {
    const type = $documentUtils.getDocumentType(document.type);
    const assets = type && document.document_id ? offline.find(type, document.document_id)?.assets : undefined;
    if (!assets) continue;
    titles.add(OFFLINE_BASE_LAYER);
    Object.keys(assets.layers ?? {}).forEach((title) => titles.add(title));
  }
  return titles;
});

// the layers of this map over those of the shell: the protection areas, the overlays (below), the shading in 3D
const protectionAreasVisible = ref(props.showProtectionAreas && initialSettings.protection !== false);
const protectionAreasOpacity = ref(swissProtectionLayers[0].opacity ?? 1);
// the flyover of a track (MapFlyover.vue): over the orthophoto alone
const flyover = ref(false);

// The map (use-map-shell.ts): its base layers, slopes and 3D view, the rest of its style and the handlers of this
// component. A document map shows the layer of the category chosen on this device, in the country of the document (the
// layer of an old shared link, on its page, also chosen); a list shows the layer of its URL, else OpenTopoMap
const shell = useMapShell({
  settings: 'DocumentMap',
  base:
    initialSettings.base ??
    (props.rememberSettings ? baseLayerOf(storedLayerCategory() ?? 'topo', documentsCountry()) : baseLayers[0].title),
  slopes: initialSettings.slopes ?? [],
  downloaded: () => downloadedLayers.value,
  country: documentsCountry,
  // a click on a base layer: its category is kept (storeSetting)
  onChooseBase: (category) => storeSetting({ category }),
  style,
  fullScreenElement: () => (props.fullScreenElementId && document.getElementById(props.fullScreenElementId)) || null,
  showLayers: showOverlayLayers,
  // the flyover over the orthophoto alone: no shading, slopes, protection areas nor names over it
  hideOverlays: () => flyover.value,
  attributionLayers: () => (protectionShown() ? swissProtectionLayers : []),
  onClick,
  onResize,
  onFullscreenChange,
});
const { is3d, online, isFullscreen } = shell;
const { base, base3d, slopes, shownBase } = shell.layers;
// the map of the shell, once created: not reactive, as the map itself
let map: MapLibreMap | null = null;
const loaded = shell.loaded();
const { getExtent, showLayers, fit } = shell;

// the sections of the layer panel: no tiles without a network for the protection areas, nor for the overlays
const layerSections = computed(() => [
  'base',
  'slopes',
  ...(props.showProtectionAreas && online.value ? ['protection'] : []),
  ...(showDensityOverlays.value && !densityUnavailable.value && online.value ? ['overlays'] : []),
  'terrain',
]);

const filterDocumentsWithMap = ref(Boolean(route.query.bbox) || props.forceFilter);
// until the user moves the map or turns the filter on or off, the extent it writes replaces the page: it is not one more
// step of the history (back would come to the page without it, which would write it again)
let automaticBbox = true;
// when the map last wrote its extent, and how long after it a move is a new step of the history (ms)
let lastBboxWrite = 0;
const BBOX_HISTORY_PAUSE = 30_000;
// not in full screen, where the results are not shown
const filterControlShown = computed(() => props.showFilterControl && !isFullscreen.value);
const biodivData = ref<Record<string, unknown>>({});
const swissProtectionAreaData = ref<Record<string, unknown>>({ properties: {} });

// the button of the protection areas
const protectionAreasLayerButton = { title: 'Fauna protection areas', image: 'fauna.jpg' };

const intersects = (a: Extent, b: Extent) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

const visibility = (visible: boolean) => (visible ? 'visible' : 'none');

// --- the documents ---

// the features of the documents, of their waypoints and images, of the diff
let features: DocumentFeature[] = [];
const featuresByKey = new Map<string, DocumentFeature>();
// the feature under the pointer (or of the list item hovered), and the stop highlighted by the page
const hoveredKey = ref<string | null>(null);
// the feature whose sheet is open (a tap): highlighted until the sheet closes, whatever the hover
const sheetKey = ref<string | null>(null);
const stopKey = ref<string | null>(null);
let labelMarkers: Marker[] = [];

const title = (document: C2cDocument) => $documentUtils.getDocumentTitle(document);
const isNotVirtual = (waypoint: C2cDocument) => waypoint.waypoint_type !== 'virtual';

function collectFeatures() {
  const diff = (document: C2cDocument | null, version: Diff) => documentFeatures(document, 'documents', version);
  features = [...diff(props.oldDocument, 'old'), ...diff(props.newDocument, 'new')];
  for (const document of props.documents ?? []) {
    features.push(...documentFeatures(document, 'documents'));
    // an outing has no waypoint of its own: those of its routes (access, hut, summit)
    const waypoints = [
      ...(document.associations?.waypoints ?? []),
      ...(document.associations?.waypoint_children ?? []),
      ...(document.associations?.route_waypoints ?? []),
    ].filter(isNotVirtual);
    waypoints.forEach((waypoint) => features.push(...documentFeatures(waypoint, 'waypoints')));
    // the images of an outing, where they are not at the place of the outing
    if (document.type === 'o') {
      (document.associations?.images ?? [])
        .filter((image) => !$documentUtils.hasSameGeolocation(image, document))
        .forEach((image) => features.push(...documentFeatures(image, 'images')));
    }
  }
  featuresByKey.clear();
  features.forEach((feature) => featuresByKey.set(feature.key, feature));
}

function labelElement({ text, publicTransport }: Label) {
  const element = document.createElement('div');
  element.className = 'c2c-map-label' + (publicTransport ? ' c2c-map-label-large' : '');
  element.textContent = text;
  return element;
}

// draws the documents again: after a change of the documents or of the highlighted one
let renderId = 0;
async function renderDocuments() {
  if (!map) return;
  const id = ++renderId;
  const created = map;
  const labels: { label: Label; at: [number, number] }[] = [];
  const geoJson: Feature[] = [];
  for (const feature of features) {
    const highlight =
      feature.key === hoveredKey.value || feature.key === sheetKey.value || feature.key === stopKey.value;
    // a stop is named after its stop area
    const name = feature.key === stopKey.value ? (feature.document.stoparea_name as string) : title(feature.document);
    const { style, label } = featureStyle(feature, name, highlight, {
      monochrome: props.monochromeMarkers,
    });
    if (style) geoJson.push(toGeoJson(feature, style, highlight));
    if (label) labels.push({ label, at: labelAnchor(feature.geometry) });
  }
  await loaded;
  await loadIcons(created, geoJson);
  if (id !== renderId || map !== created) return;
  (created.getSource('documents') as GeoJSONSource).setData({ type: 'FeatureCollection', features: geoJson });
  labelMarkers.forEach((marker) => marker.remove());
  labelMarkers = labels.map(({ label, at }) =>
    new Marker({ element: labelElement(label), anchor: 'left', offset: [20, 0] }).setLngLat(at).addTo(created)
  );
}

function drawDocumentMarkers() {
  collectFeatures();
  renderDocuments();
  void drawTrackTimes();
}

// --- the times of the track of an outing at its main points (track-times.ts) ---

// the labels are shown on a map big enough: on a phone in full screen, not on the small map of a document page
const TRACK_TIMES_MIN_SIZE = 500;
const bigEnoughForTrackTimes = computed(
  () => Math.max(shell.size.value.width, shell.size.value.height) >= TRACK_TIMES_MIN_SIZE
);
let trackTimeMarkers: Marker[] = [];
// the track and language of the labels drawn: drawn again only when they change
let trackTimesKey = '';

// the outing the map is about, alone on it: its track goes with the elevation profile under the map
function pageOuting(): C2cDocument | null {
  const documents = props.documents ?? [];
  return documents.length === 1 && documents[0].type === 'o' && documents[0].geometry?.geom_detail
    ? documents[0]
    : null;
}

function removeTrackTimes() {
  trackTimeMarkers.forEach((marker) => marker.remove());
  trackTimeMarkers = [];
}

async function drawTrackTimes() {
  const outing = pageOuting();
  const key = outing ? `${outing.geometry!.geom_detail}|${$language.current}` : '';
  if (!map || key === trackTimesKey) return;
  trackTimesKey = key;
  removeTrackTimes();
  if (!outing) return;
  const created = map;
  let lines: number[][][];
  try {
    lines = lineCoordinates(JSON.parse(outing.geometry!.geom_detail!) as Geometry);
  } catch {
    return;
  }
  const points = trackTimePoints(lines);
  if (!points.length) return;
  // the times of day of the place, as the elevation profile
  const timeZone = await timeZoneOf(outing.geometry!.geom);
  if (map !== created || key !== trackTimesKey) return;
  const language = $language.current ?? 'en';
  const start = points[0].visits[0].arrival;
  const startDay = Date.parse(dayIn(new Date(start * 1000), timeZone));
  const texts = {
    // after the first day, the day of the track: +1
    time: (seconds: number) => {
      const date = new Date(seconds * 1000);
      const days = Math.round((Date.parse(dayIn(date, timeZone)) - startDay) / 86400000);
      return formatTimeOfDay(date, language, timeZone) + (days > 0 ? ` +${days}` : '');
    },
    departure: $gettext('Departure').trim(),
    arrival: $gettext('Arrival').trim(),
    high: $gettext('High point', 'Track times'),
    low: $gettext('Low point', 'Track times'),
    elevation: $gettext('Elevation'),
    duration: $gettext('Duration'),
  };
  trackTimeMarkers = points.map((point) => {
    const element = trackTimeElement(point, start, texts);
    const visit = point.visits[0];
    // hovered: the profile shows the point (by its time: a place passed twice has another one)
    element.addEventListener('mouseenter', () =>
      emitMapTrackCursor({ coord: point.coordinate, time: visit.departure })
    );
    element.addEventListener('mouseleave', () => emitMapTrackCursor(null));
    // clicked: its callout stays open, until another click
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = !element.classList.contains('is-open');
      closeTrackTimeCallouts();
      element.classList.toggle('is-open', open);
    });
    // the dot on the point, as the circle of a waypoint
    return new Marker({ element, anchor: 'bottom', offset: [0, 4], subpixelPositioning: true })
      .setLngLat(toLonLat(point.coordinate) as [number, number])
      .addTo(created);
  });
}

function closeTrackTimeCallouts() {
  trackTimeMarkers.forEach((marker) => marker.getElement().classList.remove('is-open'));
}

// the pointer on the track of the outing: the profiles follow it (they show the point under their own cursor)
let trackCursorShown = false;
function moveTrackCursor(lngLat: { lng: number; lat: number } | null) {
  if (lngLat) {
    trackCursorShown = true;
    emitMapTrackCursor({ coord: fromLonLat([lngLat.lng, lngLat.lat]) });
  } else if (trackCursorShown) {
    trackCursorShown = false;
    emitMapTrackCursor(null);
  }
}

// The cursor of the map over what is under it: a crosshair on the track of the outing, whose point under it the map
// shows (a small yellow dot, that the hand of MapLibre would hide); a hand with a finger over what a click opens;
// else the hand of MapLibre, to drag the map
const pointerCursor = ref<'crosshair' | 'pointer' | null>(null);

function setHoveredKey(key: string | null) {
  if (key === hoveredKey.value) return;
  hoveredKey.value = key;
  renderDocuments();
}

// the feature of a document in the list: its point, or its line when it has one
const documentKey = (document: C2cDocument) =>
  [featureKey('documents', document, 'point'), featureKey('documents', document, 'detail')].find(
    (key) => featuresByKey.get(key)?.document.type !== 'a' && featuresByKey.has(key)
  ) ?? null;

// --- the view ---

const rounded = (extent: number[]) => extent.map(Math.round);
const isFiniteExtent = (extent: number[] | null | undefined): extent is Extent =>
  !!extent && extent.filter(Number.isFinite).length === 4;

// the extent of a geometry in longitude, latitude
function geometryExtent(geometry: Geometry): Extent {
  const extent: Extent = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (positions: unknown): void => {
    if (Array.isArray(positions) && typeof positions[0] === 'number') {
      const [x, y] = positions as number[];
      extent[0] = Math.min(extent[0], x);
      extent[1] = Math.min(extent[1], y);
      extent[2] = Math.max(extent[2], x);
      extent[3] = Math.max(extent[3], y);
    } else if (Array.isArray(positions)) positions.forEach(visit);
  };
  visit((geometry as { coordinates?: unknown }).coordinates);
  return extent;
}

const extend = (a: Extent, b: Extent): Extent => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];
const EMPTY: Extent = [Infinity, Infinity, -Infinity, -Infinity];

// the geometry edited, in longitude, latitude: the map fits it with the documents
function editExtent(): Extent {
  const geometry = props.edit?.geometry;
  if (!geometry) return EMPTY;
  const positions = [...(geometry.point ? [geometry.point] : []), ...geometry.lines.flat()];
  return positions.reduce<Extent>((acc, [x, y]) => extend(acc, [x, y, x, y]), EMPTY);
}

// the map was shown before the documents of a search: it fits them when they come, if the search is still the same
let fitOnFirstDocuments = false;
// a peak of the panorama shown on the map (showFromPanorama)
let shownPeak: [number, number] | null = null;

const queryIds = (value: unknown) =>
  (Array.isArray(value) ? value.map(String) : String(value).split(',')).map(Number).filter(Boolean);

// the user panned, zoomed or rotated the map since it was last fitted
let userMoved = false;

// the one rule of the fit, in 2D and in 3D. Forced: the documents came or changed, or the 3D view opened. Otherwise, after
// a resize, a pin or a full screen change, the map keeps its view when the user moved it, and when it is the filter of
// the search (its extent is then the results). Otherwise it fits its documents, the tilt and the bearing kept
async function fitMapToDocuments(force?: boolean) {
  if (!force && (userMoved || filterDocumentsWithMap.value)) {
    return rounded(getExtent());
  }
  // a peak of the panorama shown on the map: there, not back on the documents (the full screen left, the window of a
  // phone resized by it, the side the map is pinned to...)
  if (shownPeak && !force) {
    centreOnPeak(shownPeak);
    return rounded(getExtent());
  }
  userMoved = false;
  // the 3D view fits the documents it was opened on (the view of a list)
  if (is3d.value) {
    if (bounds3d) fit(extentFromLonLat(bounds3d));
    return rounded(getExtent());
  }
  drawDocumentMarkers();

  // the documents and their waypoints, not their images
  let extent = features
    .filter((feature) => feature.group !== 'images')
    .map((feature) => geometryExtent(feature.geometry))
    .reduce(extend, editExtent());
  extent = isFiniteExtent(extent) ? extentFromLonLat(extent) : EMPTY;

  if (!isFiniteExtent(extent)) {
    // the areas and the waypoints of the search
    if (route.query.a) {
      const areas = await Promise.all(queryIds(route.query.a).map((id) => (c2c.area as DocumentService).get(id)));
      extent = areas
        .map((response) => response.data.geometry?.geom_detail)
        .filter((geom): geom is string => !!geom)
        .map((geom) => geometryExtent(JSON.parse(geom)))
        .reduce(extend, EMPTY);
    }
    if (route.query.w) {
      const waypoints = await Promise.all(
        queryIds(route.query.w).map((id) => (c2c.waypoint as DocumentService).get(id))
      );
      extent = waypoints
        .map((response) => response.data.geometry?.geom)
        .filter((geom): geom is string => !!geom)
        .map((geom) => {
          const [x, y] = JSON.parse(geom).coordinates as number[];
          return [x - 10000, y - 10000, x + 10000, y + 10000] as Extent;
        })
        .reduce(extend, extent);
    }
    if (!isFiniteExtent(extent)) {
      extent = DEFAULT_EXTENT;
    }
  }
  return fit(extent);
}

/** Center and zoom the map on the lines of the documents */
function recenterOnDocuments() {
  if (!map || !props.documents?.length) {
    return;
  }
  const lines = props.documents
    .map((document) => document.geometry?.geom_detail)
    .filter((geom): geom is string => !!geom)
    .map((geom) => JSON.parse(geom) as Geometry)
    .filter((geometry) => geometry.type === 'LineString');
  // the coordinates may be in longitude, latitude
  const toMercator = ([x, y]: number[]) => (Math.abs(x) <= 180 && Math.abs(y) <= 90 ? fromLonLat([x, y]) : [x, y]);
  const extent = lines
    .flatMap((line) => (line as { coordinates: Position[] }).coordinates.map(toMercator))
    .reduce<Extent>((acc, [x, y]) => extend(acc, [x, y, x, y]), EMPTY);
  if (!isFiniteExtent(extent)) {
    map.fitBounds(extentToLonLat(DEFAULT_EXTENT), { duration: 0 });
    return;
  }
  const canvas = map.getContainer();
  const ratio = 50 / Math.min(canvas.clientWidth, canvas.clientHeight);
  const [width, height] = [extent[2] - extent[0], extent[3] - extent[1]];
  const padded = [
    extent[0] - width * ratio,
    extent[1] - height * ratio,
    extent[2] + width * ratio,
    extent[3] + height * ratio,
  ];
  map.fitBounds(extentToLonLat(padded), { duration: 1000, maxZoom: MAX_ZOOM - 1, padding: 0 });
}

function emitMoveEvent() {
  emit('move', rounded(getExtent()));
}

// in 3D, the top of the box lowered with the tilt: from the top of the screen at the first, to its middle at the second
const FILTER_TILTS_3D = [45, 85];
// and always under the horizon, by this many degrees
const FILTER_DEPRESSION_3D = 5;

// how far from the origin, along the direction, the segment a-b is crossed: Infinity when it is not
function rayToSegment([ox, oy]: number[], [dx, dy]: number[], [ax, ay]: number[], [bx, by]: number[]) {
  const [ex, ey] = [bx - ax, by - ay];
  const det = dx * ey - dy * ex;
  const t = ((ax - ox) * ey - (ay - oy) * ex) / det;
  const u = ((ax - ox) * dy - (ay - oy) * dx) / det;
  return det && t > 0 && u >= 0 && u <= 1 ? t : Infinity;
}

// the extent the documents are filtered with. The ground seen in 3D is a trapezoid, rotated with the map: its box holds
// much that is not seen. In 3D, the box within it: of the middles of its sides, and of how far it goes north, south,
// east and west of its center. Measured on outings, 90 to 100 % of the results are seen, instead of 30 to 90 %.
function filterExtent(): Extent {
  if (!is3d.value) return getExtent();
  const { clientWidth: w, clientHeight: h } = map!.getContainer();
  const focal = h / 2 / Math.tan((map!.getVerticalFieldOfView() * Math.PI) / 360);
  const pitch = map!.getPitch();
  const angle = Math.max(0, 90 - pitch - FILTER_DEPRESSION_3D);
  const [from, to] = FILTER_TILTS_3D;
  const lowered = ((h / 2) * (pitch - from)) / (to - from);
  // the top of the screen, lowered with the tilt and under the horizon, at most to the middle
  const top = Math.min(h / 2, Math.max(0, lowered, h / 2 - focal * Math.tan((angle * Math.PI) / 180)));
  const ground = (x: number, y: number) => {
    const { lng, lat } = map!.unproject([x, y]);
    return fromLonLat([lng, lat]);
  };
  const center = ground(w / 2, (top + h) / 2);
  const middles = [ground(w / 2, h), ground(w / 2, top), ground(0, (top + h) / 2), ground(w, (top + h) / 2)];
  const corners = [ground(0, h), ground(w, h), ground(w, top), ground(0, top)];
  const reach = (direction: number[]) =>
    Math.min(...corners.map((corner, i) => rayToSegment(center, direction, corner, corners[(i + 1) % 4])));
  const xs = middles.map(([x]) => x);
  const ys = middles.map(([, y]) => y);
  return [
    Math.max(Math.min(...xs), center[0] - reach([-1, 0])),
    Math.max(Math.min(...ys), center[1] - reach([0, -1])),
    Math.min(Math.max(...xs), center[0] + reach([1, 0])),
    Math.min(Math.max(...ys), center[1] + reach([0, 1])),
  ];
}

// in 3D, the outline of the extent the documents are filtered with
function showFilterOutline(extent: number[] | null) {
  const source = map?.getSource('filter-outline') as GeoJSONSource | undefined;
  if (!extent) return source?.setData(EMPTY_COLLECTION);
  const [west, south, east, north] = extentToLonLat(extent) as Extent;
  const ring = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
  source?.setData({ type: 'Polygon', coordinates: [ring] });
}

// the extent in the URL when the map filters the documents
function sendBoundsToUrl() {
  const query: LocationQueryRaw = { ...route.query };
  const extent = filterDocumentsWithMap.value ? rounded(filterExtent()) : null;
  showFilterOutline(is3d.value ? extent : null);
  // on without a bbox in the link: the map is placed on the first results before it filters them
  if (extent && fitOnFirstDocuments) return;
  query.bbox = extent?.join(',');
  if (query.bbox !== route.query.bbox && !String(route.name).endsWith('-print')) {
    // moves close to each other are one step of the history: back goes to where the map was before them
    const now = Date.now();
    if (automaticBbox || now - lastBboxWrite < BBOX_HISTORY_PAUSE) router.replace({ query });
    else router.push({ query });
    lastBboxWrite = now;
  }
}

// --- the layers ---

// the layers of this map: the protection areas, the documents and their 3D view (the base ones: useMapShell)
const protectionShown = () =>
  !flyover.value && props.showProtectionAreas && protectionAreasVisible.value && online.value;
function showOverlayLayers() {
  if (!map) return;
  const set = (id: string, visible: boolean) => map!.setLayoutProperty(id, 'visibility', visibility(visible));
  // the protection areas: lighter in 3D, multiplied onto the ground, which keeps its texture under their colours
  const protection = protectionShown();
  const opacity = protectionAreasOpacity.value;
  for (const layer of swissProtectionLayers) {
    set(layer.title, protection);
    map.setPaintProperty(layer.title, 'raster-opacity', is3d.value ? 0.7 : opacity);
    map.setPaintProperty(layer.title, 'raster-layer-blend', is3d.value ? 'multiply' : 'normal');
  }
  set('protection-fill', protection);
  set('protection-line', protection);
  map.setPaintProperty('protection-fill', 'fill-opacity', is3d.value ? 0.4 : opacity * 0.5);
  map.setPaintProperty('protection-fill', 'fill-layer-blend', is3d.value ? 'multiply' : 'normal');
  map.setPaintProperty('protection-line', 'line-color', is3d.value ? 'rgb(120, 95, 0)' : 'rgb(100, 100, 100)');
  map.setPaintProperty('protection-line', 'line-opacity', is3d.value ? 0.6 : opacity * 0.5);
  // the documents: in 3D, the lines of the 3D view and its markers
  for (const id of documentLayerIds) set(id, !is3d.value);
  // the flyover draws the track itself, as it is played
  set('documents-3d', is3d.value && !flyover.value);
  set('documents-3d-casing', is3d.value && !flyover.value);
  set('flight-shadows', is3d.value && !flyover.value);
}

const { documents: documentsLayers, waypoints: waypointsLayers } = documentLayers('documents');
const documentLayerIds = [...documentsLayers, ...waypointsLayers, { id: 'profile' }].map((layer) => layer.id);
// the tracks of the GPS files dropped: in their colour on a dark casing, thicker when highlighted
const userTrackWidth = (normal: number, highlighted: number): ExpressionSpecification => [
  'case',
  ['boolean', ['get', 'highlighted'], false],
  highlighted,
  normal,
];
const userTracksLayers: LayerSpecification[] = [
  {
    id: 'user-tracks-casing',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: {
      'line-color': LINE_CASING_COLOR,
      'line-width': userTrackWidth(LINE_CASING_WIDTH, LINE_HIGHLIGHTED_CASING_WIDTH),
    },
  },
  {
    id: 'user-tracks-line',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: { 'line-color': ['get', 'color'], 'line-width': userTrackWidth(LINE_WIDTH, LINE_HIGHLIGHTED_WIDTH) },
  },
];
const userTrackLayerIds = userTracksLayers.map((layer) => layer.id);

const hoverableLayerIds = [...documentsLayers, ...waypointsLayers].map((layer) => layer.id);
const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] };

// the style of the map: the base layers of the shell, then the layers of this map
function style() {
  const base = baseStyle();
  const sources: Record<string, SourceSpecification> = {
    ...base.sources,
    ...Object.fromEntries(swissProtectionLayers.map((layer) => [layer.title, rasterSource(layer)])),
    protection: { type: 'geojson', data: EMPTY_COLLECTION },
    documents: { type: 'geojson', data: EMPTY_COLLECTION },
    profile: { type: 'geojson', data: EMPTY_COLLECTION },
    'documents-3d': { type: 'geojson', data: EMPTY_COLLECTION },
    'flight-shadows': { type: 'geojson', data: EMPTY_COLLECTION },
    'track-highlight': { type: 'geojson', data: EMPTY_COLLECTION },
    'user-tracks': { type: 'geojson', data: EMPTY_COLLECTION },
    'filter-outline': { type: 'geojson', data: EMPTY_COLLECTION },
    ...Object.fromEntries(
      DENSITY_TYPES.flatMap((type) => [
        [`heatmap-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
        [`tracks-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
      ])
    ),
  };
  const layers: LayerSpecification[] = [
    ...base.layers,
    ...swissProtectionLayers.map((layer) => rasterLayer(layer)),
    {
      id: 'protection-fill',
      type: 'fill',
      source: 'protection',
      layout: { visibility: 'none' },
      paint: { 'fill-color': 'rgb(251, 201, 0)' },
    },
    {
      id: 'protection-line',
      type: 'line',
      source: 'protection',
      layout: { visibility: 'none' },
      paint: { 'line-width': 1.5 },
    },
    {
      id: 'filter-outline',
      type: 'line',
      source: 'filter-outline',
      paint: { 'line-color': '#3e8ed0', 'line-width': 2.5, 'line-dasharray': [3, 2] },
    },
    anchorLayer('overlays'),
    ...DENSITY_TYPES.flatMap(densityLayers),
    ...documentsLayers,
    ...userTracksLayers,
    // over the lines, under the waypoints
    ...trackHighlightLayers(),
    anchorLayer('lines'),
    ...waypointsLayers,
    anchorLayer('points'),
    // the point of the elevation profile under its cursor
    {
      id: 'profile',
      type: 'circle',
      source: 'profile',
      paint: {
        'circle-radius': 4.75,
        'circle-color': 'yellow',
        'circle-stroke-color': LINE_CASING_COLOR,
        'circle-stroke-width': 0.5,
      },
    },
    // the 3D view: the lines of the documents, and the shadow of the flights drawn in the air (paragliding)
    {
      id: 'documents-3d-casing',
      type: 'line',
      source: 'documents-3d',
      filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': LINE_CASING_COLOR, 'line-width': 7 },
    },
    {
      id: 'documents-3d',
      type: 'line',
      source: 'documents-3d',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': DOCUMENT_COLOR, 'line-width': 4 },
    },
    {
      id: 'flight-shadows',
      type: 'line',
      source: 'flight-shadows',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#222', 'line-opacity': 0.6, 'line-width': 2.5, 'line-dasharray': [2, 2] },
    },
    anchorLayer('top'),
  ];
  return { version: 8 as const, sources, layers };
}

// --- pointer ---

// What is under a point, the topmost first, by feature: in the documents (markers, lines, images) to hover; in all
// that is drawn (the protection areas too) to click
function hitsAt(point: { x: number; y: number }, tolerance: number, layers: string[]) {
  const hits = map!.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layers.filter((id) => map!.getLayer(id)) }
  );
  const seen = new Set<string>();
  return hits.filter((hit) => {
    const key = (hit.properties?.key ?? `${hit.layer.id}:${hit.id ?? JSON.stringify(hit.properties)}`) as string;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// the tracks of the overlays among the hits, the most recent outings first, except the document the map is about
function tracksIn(hits: { layer: { id: string }; properties: Record<string, unknown> }[]): TrackEntry[] {
  if (!showDensityOverlays.value) return [];
  const displayed = props.documents?.length === 1 ? props.documents[0] : null;
  const entries = hits
    .map((hit) => tracks.get(hit.properties?.key as string))
    .filter((entry): entry is TrackEntry => !!entry)
    .filter(
      ({ document }) =>
        !(displayed && document.type === displayed.type && document.document_id === displayed.document_id)
    );
  const byDocument = new Map(entries.map((entry) => [entry.document, entry]));
  return sortTracks([...byDocument.keys()]).map((document) => byDocument.get(document)!);
}

const trackLayerIds = DENSITY_TYPES.flatMap((type) => [`tracks-${type}-casing`, `tracks-${type}-line`]);

function onPointerMove(event: MapLayerMouseEvent) {
  // no hit detection while panning, nor in 3D (its markers are HTML)
  if ((event.originalEvent as MouseEvent).buttons || is3d.value) return;
  // over a time label of the track, which tells the profile itself
  if ((event.originalEvent.target as Element | null)?.closest?.('.track-time')) return;
  const userTrack = userTrackAt(event.point, HIT_TOLERANCE);
  if (userTrack !== hoveredUserTrack) {
    hoveredUserTrack = userTrack;
    emit('highlight-user-track', userTrack);
  }
  const hits = hitsAt(event.point, HIT_TOLERANCE, [...hoverableLayerIds, ...trackLayerIds]);
  // the topmost feature of the documents: the markers come before the tracks
  const documentHit = hits.find((hit) => !trackLayerIds.includes(hit.layer.id));
  const hoveredTracks = documentHit?.geometry.type === 'Point' ? [] : tracksIn(hits);
  const track = hoveredTracks[0] ?? null;
  const key = track ? null : ((documentHit?.properties?.key as string | undefined) ?? null);
  // the pages react to each event (the nearby stops reset all their styles): only tell them about changes
  if (key !== hoveredKey.value || track !== highlightedTrack) {
    setHoveredKey(key);
    highlightTrack(track);
    emit('highlight-document', track?.document ?? (key ? featuresByKey.get(key)!.document : null));
  }
  const outing = pageOuting();
  const onOutingTrack =
    !!key && !!outing && featuresByKey.get(key)?.document === outing && documentHit?.geometry.type !== 'Point';
  moveTrackCursor(onOutingTrack ? event.lngLat : null);
  // a click opens a document, but the one of the page; the tracks of the overlays
  const opens =
    !!track || (!!key && !(props.documents?.length === 1 && featuresByKey.get(key)?.document === props.documents[0]));
  pointerCursor.value = onOutingTrack ? 'crosshair' : opens || userTrack ? 'pointer' : null;
  // not over the panel of the tracks, which tells it all
  if (track && !trackPanelEntries.value.length) {
    trackTooltip.value = { document: track.document, others: hoveredTracks.length - 1 };
    trackTooltipMarker?.setLngLat(event.lngLat).addTo(map!);
  } else {
    hideTrackTooltip();
  }
}

function onPointerOut() {
  setHoveredKey(null);
  if (hoveredUserTrack) {
    hoveredUserTrack = null;
    emit('highlight-user-track', null);
  }
  moveTrackCursor(null);
  pointerCursor.value = null;
  hideTrackTooltip();
}

function openTab(location: RouteLocationRaw) {
  window.open(window.location.origin + router.resolve(location).href, '_blank');
}

function openDocument(document: C2cDocument, newTab: boolean) {
  const location = documentLocation(document);
  if (newTab || props.openInNewTab) {
    openTab(location);
  } else {
    router.push(location);
  }
}

// --- the sheet of a document clicked or tapped ---

const sheetDocument = shallowRef<C2cDocument | null>(null);
// a map too low for the sheet (the box of a document page): it hangs below it, over what follows (the elevation
// profile), and the map stays in sight
const SHEET_BELOW_MAX_HEIGHT = 450;
const sheetBelow = computed(
  () => !isFullscreen.value && shell.size.value.height > 0 && shell.size.value.height < SHEET_BELOW_MAX_HEIGHT
);
// false just after a tap opened the sheet: the click that follows it would land on its links
const sheetReady = ref(true);
let sheetTimeout: ReturnType<typeof setTimeout> | undefined;

function openSheet(document: C2cDocument, key: string | null, touch: boolean) {
  hideTrackTooltip();
  sheetDocument.value = document;
  sheetKey.value = key;
  renderDocuments();
  clearTimeout(sheetTimeout);
  sheetReady.value = !touch;
  if (touch) sheetTimeout = setTimeout(() => (sheetReady.value = true), 500);
  // below the map, it may be under the window
  if (sheetBelow.value) {
    nextTick(() =>
      shell.root.value?.querySelector('.map-document-sheet')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    );
  }
}

// Escape closes it, as a dialog; below the map, a click anywhere else in the page too (on the map, onClick does)
function onSheetKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && sheetDocument.value) closeSheet();
}
function onSheetPointerdown(event: PointerEvent) {
  if (sheetBelow.value && sheetDocument.value && !shell.root.value?.contains(event.target as Node)) closeSheet();
}

function closeSheet() {
  clearTimeout(sheetTimeout);
  sheetReady.value = true;
  if (!sheetDocument.value) return;
  sheetDocument.value = null;
  sheetKey.value = null;
  renderDocuments();
}

// whether a click on this document goes to its page (not a lookup in the page, a stop, the document shown)
function isNavigable(document: C2cDocument) {
  const properties = document.properties as { nonInteractive?: boolean } | undefined;
  return (
    !properties?.nonInteractive &&
    (document.type as string) !== 'z' &&
    document.type !== 's' &&
    !(props.documents?.length === 1 && document.document_id === props.documents[0].document_id)
  );
}

// what is at a point: a marker, else the tracks there (a track is thin: next to it counts), else another layer
function pickAt(point: { x: number; y: number }, tolerance: number, otherLayerIds: string[] = []) {
  const hits = hitsAt(point, tolerance, [...hoverableLayerIds, ...trackLayerIds, ...otherLayerIds]);
  const documentHit = hits.find((hit) => hoverableLayerIds.includes(hit.layer.id));
  const clickedTracks = documentHit?.geometry.type === 'Point' ? [] : tracksIn(hits);
  const hit = clickedTracks.length ? null : hits.find((h) => !trackLayerIds.includes(h.layer.id));
  // the most recent track, else the marker
  const document =
    clickedTracks[0]?.document ?? (hit ? featuresByKey.get(hit.properties?.key as string)?.document : undefined);
  return { clickedTracks, hit, document };
}

// the middle button does not click: it opens the document under it in another tab, as a link
function onMiddleMouseDown(event: MouseEvent) {
  // no scrolling cursor
  if (event.button === 1 && event.target instanceof HTMLCanvasElement) event.preventDefault();
}

function onAuxClick(event: MouseEvent) {
  if (event.button !== 1 || is3d.value || editing() || !map || !(event.target instanceof HTMLCanvasElement)) return;
  const rect = event.target.getBoundingClientRect();
  const { document } = pickAt({ x: event.clientX - rect.left, y: event.clientY - rect.top }, HIT_TOLERANCE);
  if (document && isNavigable(document as C2cDocument)) {
    event.preventDefault();
    openDocument(document as C2cDocument, true);
  }
}

// a click or a tap on the map, in 2D (useMapShell)
function onClick(event: MapMouseEvent, { touch }: { touch: boolean }) {
  // the editor has the clicks
  if (editing()) return;
  // a lookup of the most recent documents, still running, is for an older click
  recentRequest?.abort();
  closeSheet();
  const { clickedTracks, hit, document } = pickAt(event.point, touch ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE, [
    'protection-fill',
  ]);
  // a track of a GPS file, unless a marker is over it: the page shows it
  const userTrack = userTrackAt(event.point, touch ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE);
  if (userTrack && !(document && hit?.geometry.type === 'Point')) {
    closeTrackPanel();
    emit('user-track-clicked', userTrack);
    return;
  }
  // several tracks under the click, or one under a finger: choose one, or see what it is
  if (clickedTracks.length > 1 || (clickedTracks.length === 1 && touch)) {
    openTrackPanel(clickedTracks, touch);
    return;
  }
  closeTrackPanel();

  if (document) {
    const properties = document.properties as { nonInteractive?: boolean } | undefined;
    if (properties?.nonInteractive && document.type === 'w' && document.waypoint_type === 'access') {
      emit('waypoint-clicked', document);
    } else if (properties?.nonInteractive) {
      return;
    } else if ((document.type as string) === 'z') {
      emit('waypoint-clicked', document);
    } else if (document.type === 's') {
      emit('stop-clicked', document.document_id);
    } else if (isNavigable(document as C2cDocument)) {
      // Ctrl, Cmd, Shift: another tab, as a link. Otherwise a sheet of what the page answers first, with links to it
      // (on a canvas, a finger can neither open another tab nor ask for the menu of the system)
      if (!touch && opensInNewTab(event.originalEvent as MouseEvent)) openDocument(document as C2cDocument, true);
      else openSheet(document as C2cDocument, (hit?.properties?.key as string | undefined) ?? null, touch);
    }
  } else if (hit?.layer.id === 'protection-fill') {
    biodivData.value = JSON.parse(hit.properties.biodivData as string);
    biodivWindowEl.value!.show();
  } else if (!hit) {
    // a click on the density of an overlay: the most recent documents there
    // (the identification of the protection areas goes on: they may be at the same place)
    if (showDensityOverlays.value) listRecentTracks(event, touch);
    if (!protectionAreasVisible.value || !props.showProtectionAreas) return;
    const extent = getExtent();
    if (!intersects(extent, swissExtent)) return;
    const canvas = map!.getContainer();
    respecterCestProtegerService
      .identify(
        fromLonLat([event.lngLat.lng, event.lngLat.lat]) as [number, number],
        extent,
        canvas.clientWidth,
        canvas.clientHeight,
        $language.current!
      )
      .then(({ data }) => {
        if (data.results?.length) {
          // if there are several results, then there must be an area and an allowed path. select area
          swissProtectionAreaData.value =
            data.results.find((result: { geometry: { type: string } }) => result.geometry.type === 'MultiPolygon') ??
            data.results[0];
          swissWindowEl.value!.show();
        }
      });
  }
}

// --- the "Tracks" and "Routes" overlays ---

type TrackEntry = { document: DensityTrack; type: DensityType; geometry: Geometry };

// the overlays are on every map, except when comparing two versions of a document
const showDensityOverlays = computed(() => tracksOverlayEnabled && !props.oldDocument && !props.newDocument);
// off by default: they are an opt-in addition, not a change to the look of the map
const densityEnabled = reactive<Record<DensityType, boolean>>({
  outing: showDensityOverlays.value && !!initialSettings.overlays?.includes('outing'),
  route: showDensityOverlays.value && !!initialSettings.overlays?.includes('route'),
});
// set when the API answers that the overlays are turned off: they are no longer offered
const densityUnavailable = ref(false);
// the tracks drawn, by key, with the ones of the panel
const tracks = new Map<string, TrackEntry>();
// the tracks under a click or a tap, to choose from; only the most recent ones (a place too busy to draw its tracks)
const trackPanelEntries = shallowRef<TrackEntry[]>([]);
const trackPanelTruncated = ref(false);
// how many documents there are in all, when the API knows, and whether there are even more
const trackPanelCount = ref<{ count: number; capped: boolean } | null>(null);
// false just after a tap opened the panel: the click that follows it would land on the panel
const trackPanelReady = ref(true);
// the track under the pointer, and how many others are there
const trackTooltip = ref<{ document: DensityTrack; others: number } | null>(null);
let trackTooltipMarker: Marker | null = null;
let highlightedTrack: TrackEntry | null = null;

// the tracks of the GPS files dropped
let hoveredUserTrack: string | null = null;

function userTrackAt(point: { x: number; y: number }, tolerance: number): string | null {
  if (!props.userTracks?.length || is3d.value) return null;
  const hit = hitsAt(point, tolerance, userTrackLayerIds)[0];
  return (hit?.properties?.id as string | undefined) ?? null;
}

function drawUserTracks() {
  (map?.getSource('user-tracks') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: (props.userTracks ?? []).map((track) => ({
      type: 'Feature',
      geometry: track.geometry,
      properties: { id: track.id, color: track.color, highlighted: props.highlightedUserTracks.includes(track.id) },
    })),
  });
}

// --- the edition of a geometry (the edit prop, shell/use-map-editor.ts) ---

const {
  state: editorState,
  initialGeometry: initialEditGeometry,
  editing,
  update: updateEditor,
  onAction: onEditAction,
} = useMapEditor(shell, {
  edit: () => props.edit,
  onChange: (geometry) => emit('edit', geometry),
  onEnd: () => emit('edit-end'),
});
// a chunk of its own, with the editor
const MapEditToolbar = defineAsyncComponent(() => import('./MapEditToolbar.vue'));

// the routes and outings drawn by each overlay, for the page to list them
const overlayTracks: Record<DensityType, DensityTrack[]> = { outing: [], route: [] };

function setOverlayTracks(type: DensityType, documents: DensityTrack[]) {
  if (!overlayTracks[type].length && !documents.length) return;
  overlayTracks[type] = documents;
  emit('overlay-tracks', sortTracks([...overlayTracks.outing, ...overlayTracks.route]));
}

/** The track of an overlay drawn thicker, as when hovered: `type` is the one of the document ('o' or 'r') */
function highlightOverlayTrack(type: string | null, documentId: number | null) {
  const entry =
    type && documentId !== null ? tracks.get(`track:${type === 'o' ? 'outing' : 'route'}:${documentId}`) : undefined;
  highlightTrack(entry ?? null);
}

/** The view fits this extent, in degrees ([west, south, east, north]) */
function fitLonLat(extent: number[]) {
  if (!map || !isFiniteExtent(extent)) return;
  map.fitBounds(extent as Extent, { padding: 40, maxZoom: 15 });
}
// what each overlay shows (as a heatmap or as its tracks), its request, and the request that runs
const shownDensity: Partial<Record<DensityType, string>> = {};
const densityRequests: Partial<Record<DensityType, AbortController>> = {};
// only the answer to the latest request of an overlay is displayed: they can arrive out of order
const densityRequestIds: Record<DensityType, number> = { outing: 0, route: 0 };

const densityFilters = (type: DensityType) => (type === 'outing' ? props.tracksFilters : props.routesFilters) ?? {};

function trackSwatchStyle(document: DensityTrack) {
  const { trackColor, casingColor } = DENSITY_OVERLAYS[document.type === 'o' ? 'outing' : 'route'];
  return { background: trackColor, borderColor: casingColor };
}

// the track drawn again on top, thicker
function highlightTrack(entry: TrackEntry | null) {
  highlightedTrack = entry;
  (map?.getSource('track-highlight') as GeoJSONSource | undefined)?.setData(
    entry ? { type: 'Feature', geometry: entry.geometry, properties: { type: entry.type } } : EMPTY_COLLECTION
  );
}

function hideTrackTooltip() {
  trackTooltip.value = null;
  trackTooltipMarker?.remove();
}

// the entries of the tracks of an answer of the API, in longitude, latitude
const trackEntries = (type: DensityType, documents: DensityTrack[]) =>
  documents.map((document) => ({
    document,
    type,
    geometry: geometryToLonLat(JSON.parse(document.geometry.geom_detail) as Geometry & { coordinates: Position[] }),
  }));

const trackKey = (entry: TrackEntry) => `track:${entry.type}:${entry.document.document_id}`;

function showDensity(type: DensityType, heatmap: boolean) {
  map?.setLayoutProperty(`heatmap-${type}`, 'visibility', visibility(heatmap));
  for (const part of ['casing', 'line']) {
    map?.setLayoutProperty(`tracks-${type}-${part}`, 'visibility', visibility(!heatmap));
  }
}

function hideDensity(type: DensityType) {
  setOverlayTracks(type, []);
  map?.setLayoutProperty(`heatmap-${type}`, 'visibility', 'none');
  for (const part of ['casing', 'line']) map?.setLayoutProperty(`tracks-${type}-${part}`, 'visibility', 'none');
}

function cancelDensityRequest(type: DensityType) {
  delete shownDensity[type];
  densityRequests[type]?.abort();
  delete densityRequests[type];
}

function setDensityOverlay(type: DensityType, enabled: boolean) {
  if (densityEnabled[type] === enabled) return;
  densityEnabled[type] = enabled;
  if (enabled) {
    updateDensityOverlay(type);
  } else {
    cancelDensityRequest(type);
    hideDensity(type);
    closeTrackPanel();
  }
}

function toggleDensityOverlay(type: DensityType) {
  setDensityOverlay(type, !densityEnabled[type]);
  writeSettingsToUrl();
}

async function updateDensityOverlay(type: DensityType) {
  // the flyover moves the camera at each frame: its overlays hidden, read again on close
  if (!densityEnabled[type] || !map || flyoverFrom) return;
  const overlay = DENSITY_OVERLAYS[type];
  // the zooms of OpenLayers, which the API knows
  const tracksShown = Math.round(map.getZoom() + 1) >= DENSITY_TRACKS_MIN_ZOOM;
  // a box on a grid, so that small moves of the map ask for the same thing: the answer is already there (and the
  // browser keeps it, the API lets it)
  const params = { ...densityFilters(type), bbox: snapExtent(getExtent()).join(',') };
  const key = JSON.stringify([params, $language.current, tracksShown]);
  if (key === shownDensity[type]) return;
  const requestId = ++densityRequestIds[type];
  const isCurrent = () => requestId === densityRequestIds[type] && densityEnabled[type] && !!map;

  cancelDensityRequest(type);
  const { signal } = (densityRequests[type] = new AbortController());
  try {
    if (tracksShown) {
      const { data } = await overlay.getTracks({ ...params, pl: $language.current }, signal);
      if (!isCurrent()) return;
      if (!data.truncated) {
        closeTrackPanel();
        [...tracks.keys()].filter((k) => k.startsWith(`track:${type}:`)).forEach((k) => tracks.delete(k));
        const entries = trackEntries(type, data.documents);
        entries.forEach((entry) => tracks.set(trackKey(entry), entry));
        (map!.getSource(`tracks-${type}`) as GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: entries.map((entry) => ({
            type: 'Feature',
            geometry: entry.geometry,
            properties: { key: trackKey(entry) },
          })),
        });
        showDensity(type, false);
        setOverlayTracks(type, data.documents);
        shownDensity[type] = key;
        return;
      }
      // too many tracks to draw them: their density, as when zoomed out
    }
    // the size of the cells comes from the box, on the server
    const { data } = await overlay.getHeatmap(params, signal);
    if (!isCurrent()) return;
    closeTrackPanel();
    const maxCount = Math.max(1, ...data.buckets.map((bucket) => bucket.count));
    (map!.getSource(`heatmap-${type}`) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: data.buckets.map((bucket) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: toLonLat([bucket.x, bucket.y]) },
        properties: { weight: heatmapWeight(bucket.count, maxCount) },
      })),
    });
    showDensity(type, true);
    setOverlayTracks(type, []);
    shownDensity[type] = key;
  } catch (error) {
    // a request replaced by a newer one, or given up: nothing to tell
    if (signal.aborted) return;
    // the API turns the overlays off when they load the servers too much (TRACKS_OVERLAY_ENABLED): so does the map
    if ((error as { response?: { status?: number } } | null)?.response?.status === 503) {
      densityUnavailable.value = true;
      turnOffDensityOverlays();
    }
    // any other error: the overlays are non-critical, leave the map usable
  }
}

const updateDensityOverlays = () => DENSITY_TYPES.forEach(updateDensityOverlay);

function turnOffDensityOverlays() {
  const wereOn = DENSITY_TYPES.some((type) => densityEnabled[type]);
  for (const type of DENSITY_TYPES) {
    densityEnabled[type] = false;
    cancelDensityRequest(type);
    hideDensity(type);
  }
  closeTrackPanel();
  if (wereOn) {
    toast({ message: $gettext('The Outings and Routes overlays are temporarily unavailable'), type: 'is-warning' });
  }
}

let trackPanelTimeout: ReturnType<typeof setTimeout> | undefined;
let recentRequest: AbortController | undefined;

function openTrackPanel(entries: TrackEntry[], touch: boolean) {
  closeSheet();
  trackPanelEntries.value = entries;
  trackPanelTruncated.value = false;
  trackPanelCount.value = null;
  hideTrackTooltip();
  // a touch screen sends a click after the tap, where the panel now is: it must not open the first track
  clearTimeout(trackPanelTimeout);
  trackPanelReady.value = !touch;
  if (touch) trackPanelTimeout = setTimeout(() => (trackPanelReady.value = true), 500);
}

function closeTrackPanel() {
  recentRequest?.abort();
  trackPanelEntries.value = [];
  trackPanelTruncated.value = false;
  trackPanelCount.value = null;
  highlightTrack(null);
}

// How far from a click, in pixels, the documents are listed when the overlay is a heatmap, and how many (the most
// recent ones; the API says when there are more)
const RECENT_CLICK_RADIUS = 20;
const RECENT_TOUCH_CLICK_RADIUS = 32;
const RECENT_COUNT = 30;

// A click on the density of an overlay (too many tracks to draw them): the most recent documents there, in the panel
// of the tracks. Returns whether there is a density under the click.
function listRecentTracks(event: MapMouseEvent, touch: boolean) {
  const types = DENSITY_TYPES.filter(
    (type) => densityEnabled[type] && map!.getLayoutProperty(`heatmap-${type}`, 'visibility') === 'visible'
  );
  if (!types.length) return false;

  const radius = touch ? RECENT_TOUCH_CLICK_RADIUS : RECENT_CLICK_RADIUS;
  const { x, y } = event.point;
  const corners = [map!.unproject([x - radius, y + radius]), map!.unproject([x + radius, y - radius])];
  const bbox = corners
    .flatMap(({ lng, lat }) => fromLonLat([lng, lat]))
    .map(Math.round)
    .join(',');

  recentRequest?.abort();
  const { signal } = (recentRequest = new AbortController());
  Promise.all(
    types.map(async (type) => {
      const { data } = await DENSITY_OVERLAYS[type].getTracks(
        { ...densityFilters(type), bbox, pl: $language.current, recent: RECENT_COUNT },
        signal
      );
      return {
        entries: trackEntries(type, data.documents),
        truncated: data.truncated,
        count: data.count,
        capped: data.count_capped ?? false,
      };
    })
  )
    .then((answers) => {
      const entries = answers.flatMap((answer) => answer.entries);
      if (signal.aborted || !entries.length) return;
      entries.forEach((entry) => tracks.set(trackKey(entry), entry));
      openTrackPanel(
        tracksIn(entries.map((entry) => ({ layer: { id: '' }, properties: { key: trackKey(entry) } }))),
        touch
      );
      const truncated = answers.filter((answer) => answer.truncated);
      trackPanelTruncated.value = truncated.length > 0;
      // the total of the types that have more, if the API knows all of them
      trackPanelCount.value = truncated.every((answer) => answer.count !== undefined)
        ? {
            count: truncated.reduce((sum, answer) => sum + (answer.count ?? 0), 0),
            capped: truncated.some((answer) => answer.capped),
          }
        : null;
    })
    // the overlays are not critical: the click does nothing
    .catch(() => undefined);
  return true;
}

// --- the position of the device (shell/use-follow-position.ts) and the places (shell/use-place-search.ts) ---

const {
  following: followingPosition,
  blocked: positionBlocked,
  line: positionLine,
  lastPosition,
  toggle: centerOnGeolocation,
  stop: stopFollowingPosition,
  release: releasePosition,
  watchPermission: watchPositionPermission,
  onMove: onPositionMove,
  onZoom: onPositionZoom,
} = useFollowPosition(shell, {
  follow: () => props.followPosition,
  onCentre: () => (fitOnFirstDocuments = false),
  // the camera view follows it
  onPosition: ({ longitude, latitude }) => {
    if (cameraPosition.value) cameraPosition.value = [longitude, latitude];
  },
});

const placeSearch = usePlaceSearch(shell, { onRecenter: () => (fitOnFirstDocuments = false) });

// --- the stops of the public transport (NearbyStopsSection) ---

// the stop: a document or a waypoint of the map
const findStop = (stopId: number) =>
  features.find(
    (feature) => feature.part === 'point' && feature.group !== 'images' && feature.document.document_id === stopId
  ) ?? null;

/** Highlights a stop, with its name */
function highlightStop(stopId: number) {
  stopKey.value = findStop(stopId)?.key ?? null;
  renderDocuments();
}

/** Back to the normal style of the stops */
function resetStopStyles() {
  stopKey.value = null;
  renderDocuments();
}

/** Zoom and move the map to a stop */
function goAndZoomOnStop(stopId: number) {
  const stop = findStop(stopId);
  if (stop && map) {
    map.stop();
    map.easeTo({
      center: (stop.geometry as Point).coordinates as [number, number],
      zoom: Math.max(map.getZoom(), MIN_ZOOM_LEVEL),
      duration: 300,
    });
  }
}

// --- the protection areas ---

// the page is told once about protection areas in the view: by the Swiss check of the first view, or by the first
// biodiv-sports load that answers (after a failed load, the view of the next one is checked)
let protectionAreasNotified = false;
let swissProtectionAreasChecked = false;
let biodivSportsAreasChecked = false;
// the extents (EPSG:3857) of the biodiv-sports areas loaded, or being loaded, and the areas, by id
const protectionAreasExtents: Extent[] = [];
const biodivAreas = new Map<number, Feature>();

function notifyProtectionAreas() {
  if (!protectionAreasNotified) {
    protectionAreasNotified = true;
    emit('has-protection-area');
  }
}

const contains = (outer: Extent, inner: Extent) =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

// the areas of the view and half a view around it: small moves and zooming in reuse them
function loadProtectionAreas() {
  // offline, the request fails, and its extent would never be asked again
  if (!map || !props.showProtectionAreas || !protectionAreasVisible.value || !online.value) return;
  const view = getExtent();
  if (protectionAreasExtents.some((loaded) => contains(loaded, view))) return;
  const margin = (view[2] - view[0]) / 2;
  const extent: Extent = [view[0] - margin, view[1] - margin, view[2] + margin, view[3] + margin];
  protectionAreasExtents.push(extent);

  const areas = biodivSportsService
    .fetchData(extentToLonLat(extent), props.biodivSportsActivities ?? undefined, $language.current!)
    .then((response) => {
      const results = (response as { data?: { results?: BiodivResult[] } } | undefined)?.data?.results ?? [];
      for (const result of results) {
        biodivAreas.set(result.id, {
          type: 'Feature',
          geometry: result.geometry,
          properties: {
            biodivData: JSON.stringify({
              source: 'biodivsports',
              title: result.name,
              description: result.description,
              infoUrl: result.info_url,
              kmlUrl: result.kml_url,
              period: result.period,
            }),
          },
        });
      }
      (map?.getSource('protection') as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: [...biodivAreas.values()],
      });
      return results;
    })
    .catch((error) => {
      // loaded again on the next move
      map?.once('moveend', () => protectionAreasExtents.splice(protectionAreasExtents.indexOf(extent), 1));
      throw error;
    });

  if (!swissProtectionAreasChecked) {
    swissProtectionAreasChecked = true;
    if (intersects(view, swissExtent)) {
      respecterCestProtegerService.hasArea(view).then(
        (hasArea) => hasArea && notifyProtectionAreas(),
        () => {}
      );
    }
  }

  if (!biodivSportsAreasChecked) {
    const viewLonLat = extentToLonLat(view);
    areas.then(
      (results) => {
        biodivSportsAreasChecked = true;
        if (results.some((result) => intersects(geometryExtent(result.geometry), viewLonLat))) {
          notifyProtectionAreas();
        }
      },
      () => {}
    );
  }
}

// --- full screen (useMapShell) ---

function onFullscreenChange(changed: boolean) {
  // the full screen of the panorama left (Esc, the system), its own or that of the map before it: the panorama with it
  const root = shell.root.value;
  if ((panoramaFullscreen || panoramaKeptFullscreen) && !(root && document.fullscreenElement?.contains(root))) {
    panoramaFullscreen = false;
    closePanorama();
    closeCamera();
  }
  // the full screen of the flyover left (Esc, the system), or that the map was in: the flyover with it
  if (
    (flyoverFrom?.fullscreen && document.fullscreenElement !== root) ||
    (flyoverFrom?.keptFullscreen && !(root && document.fullscreenElement?.contains(root)))
  ) {
    void stopFlyover();
  }
  // the size of the map changed: the same rule as a resize (see fitMapToDocuments); the flyover has its own camera
  if (changed && !flyoverFrom) setTimeout(() => fitMapToDocuments(), 0);
}

// --- the elevation profile ---

// the point under the cursor of the elevation profile (ElevationProfile.vue): a yellow point in 2D; on the terrain,
// one of the colour of the track, or in the air on a flight
let profileMarker: Marker | null = null;
// the last cursor event: an older one that waited for the terrain is dropped
let cursorEvent = 0;

function profileMarkerElement(): HTMLElement {
  const element = document.createElement('div');
  element.style.cssText = `width: 10px; height: 10px; border-radius: 50%; background: ${DOCUMENT_COLOR};
    border: 1px solid ${LINE_CASING_COLOR}; pointer-events: none`;
  return element;
}

function hideProfileCursor() {
  flightLayers?.cursor(null);
  profileMarker?.remove();
  profileMarker = null;
  (map?.getSource('profile') as GeoJSONSource | undefined)?.setData(EMPTY_COLLECTION);
}

async function onElevationProfile(event: unknown) {
  const { action, coord } = event as { action: string; coord?: number[] };
  if (!map) return;
  // the profile is not seen during the flyover, which has its own playhead
  if (flyoverFrom) return;
  const asked = ++cursorEvent;
  if (action === 'cursor_end') {
    hideProfileCursor();
  } else if (action === 'cursor_move' && coord) {
    // the profile gives EPSG:3857 coordinates
    const lngLat = toLonLat([coord[0], coord[1]]) as [number, number];
    if (is3d.value) {
      const inFlight = flightLayers ? await flightLayers.cursor(lngLat) : false;
      if (asked !== cursorEvent || !map) return;
      if (inFlight) {
        profileMarker?.remove();
        profileMarker = null;
      } else {
        profileMarker ??= new Marker({ element: profileMarkerElement() });
        profileMarker.setLngLat(lngLat).addTo(map);
      }
    } else {
      (map.getSource('profile') as GeoJSONSource).setData({ type: 'Point', coordinates: lngLat });
    }
    if (!map.getBounds().contains(lngLat)) map.easeTo({ center: lngLat, duration: 300 });
  }
}

// --- 3D ---

let shownMarkers: Marker[] = [];
let flightLayers: FlightLayers | null = null;
// changes with the documents of the 3D view: what is still being read for the previous ones is dropped
let documents3dVersion = 0;
// where the 3D view opened (the documents it fits), and the 2D view to go back to, with whether the user had moved it:
// the 3D camera is the map's own, so the 2D one is kept here. The rest (center, zoom, pitch) is MapLibre's
let bounds3d: Extent | null = null;
// the flights of the 3D view found (or given up): the flyover of a paragliding track waits for them
let flightsReady: Promise<void> = Promise.resolve();
let view2d: { center: [number, number]; zoom: number; moved: boolean } | null = null;

// the country of the documents, by their areas: that of the first one in a country (or a region) we have layers for
function documentsCountry(): string | undefined {
  for (const document of props.documents ?? []) {
    const country = countryOfAreas((document.areas ?? []).map((area) => area.document_id!));
    if (country) return country;
  }
  return undefined;
}

const isPoint = (feature: DocumentFeature) => feature.geometry.type === 'Point';

function marker3d(feature: DocumentFeature, interactive: boolean): Marker3d | null {
  const { document } = feature;
  const icon = getDocumentIcon(document);
  if (!icon) return null;
  return {
    lonLat: (feature.geometry as Point).coordinates as [number, number],
    title: title(document),
    ...icon,
    to: interactive ? documentLocation(document) : null,
  };
}

const isList = computed(() => (props.documents?.length ?? 0) > 1);

// the lines of the documents, and the markers: the waypoints, and the point of the document itself, a waypoint always
// (among its child waypoints), another document only when there is nothing else to show (no track, no waypoint). In a
// list, each document has its marker, which opens it: a result without a track must not disappear because another has one.
function documents3d() {
  const documentFeatures3d = features.filter((feature) => feature.group === 'documents');
  const lines: FeatureCollection = {
    type: 'FeatureCollection',
    features: documentFeatures3d
      .filter((feature) => !isPoint(feature))
      .map((feature) => ({
        type: 'Feature',
        // paragliding tracks: their flights are drawn in the air
        properties: { paragliding: !!feature.document.activities?.includes('paragliding') },
        geometry: feature.geometry,
      })),
  };
  const waypointMarkers = features
    .filter((feature) => feature.group === 'waypoints' && isPoint(feature))
    .map((feature) => marker3d(feature, true));
  const points = documentFeatures3d.filter(isPoint);
  const markers = [
    ...points
      .filter(
        (feature) => isList.value || feature.document.type === 'w' || !(lines.features.length || waypointMarkers.length)
      )
      .map((feature) => marker3d(feature, isList.value)),
    ...waypointMarkers,
  ].filter((marker): marker is Marker3d => !!marker);
  return { lines, markers };
}

function addMarkers(created: MapLibreMap, markers: Marker3d[]) {
  shownMarkers.push(
    ...markers.map((marker) => {
      const element = markerElement(marker);
      if (marker.to) {
        const to = marker.to;
        element.addEventListener('click', (event) => {
          if (opensInNewTab(event)) {
            openTab(to);
          } else {
            router.push(to);
          }
        });
        // the middle button: a new tab, not the scrolling cursor
        element.addEventListener('mousedown', (event) => {
          if (event.button === 1) event.preventDefault();
        });
        element.addEventListener('auxclick', (event) => {
          if (event.button !== 1) return;
          event.preventDefault();
          openTab(to);
        });
      }
      return new Marker({ element, anchor: 'bottom', subpixelPositioning: true })
        .setLngLat(marker.lonLat)
        .addTo(created);
    })
  );
}

// paragliding: the flights in the air, the walk on the ground. The search (terrain tiles) and deck.gl start as soon as
// the view opens; the track is only drawn once split, so that it does not first lie on the ground then jump into the
// air. If the search itself takes too long, the track is drawn on the ground meanwhile.
const FLIGHTS_WAIT = 5000;
async function showFlights(created: MapLibreMap, lines: FeatureCollection) {
  const source = () => created.getSource('documents-3d') as GeoJSONSource | undefined;
  const version = documents3dVersion;
  const opened = () => map === created && is3d.value && version === documents3dVersion;
  if (!hasParaglidingTrack(lines)) {
    source()?.setData(lines);
    return;
  }
  source()?.setData(withoutParaglidingTracks(lines));
  loadFlightLayers().catch(() => undefined);
  const fallback = setTimeout(() => opened() && source()?.setData(lines), FLIGHTS_WAIT);
  const flights = await findFlights(lines, EXAGGERATION).catch(() => null);
  clearTimeout(fallback);
  if (!opened()) return;
  // deck.gl may fail (no WebGL feature it needs, a MapLibre it does not know): the track then stays draped
  const added = flights && (await addFlightLayers(created, flights).catch(() => null));
  if (!opened()) {
    added?.remove();
    return;
  }
  if (!flights || !added) {
    source()?.setData(lines);
    return;
  }
  flightLayers = added;
  source()?.setData(flights.documents);
  (created.getSource('flight-shadows') as GeoJSONSource).setData(flights.shadows);
}

// the extent of the documents (or of the view), so that the 3D view opens close to them
function bounds3dOf(markers: Marker3d[], lines: FeatureCollection): Extent {
  let extent = [...lines.features.map((feature) => geometryExtent(feature.geometry))].reduce(extend, EMPTY);
  markers.forEach(({ lonLat: [x, y] }) => (extent = extend(extent, [x, y, x, y])));
  if (!isFiniteExtent(extent)) return getExtent('EPSG:4326');
  // a single point: about 2 km around it
  const margin = extent[0] === extent[2] && extent[1] === extent[3] ? 0.02 : 0;
  return [extent[0] - margin, extent[1] - margin, extent[2] + margin, extent[3] + margin];
}

// the documents of a list that changed (another page of the results), while the 3D view is open
function redraw3d() {
  if (!map) return;
  // the flyover plays the layers it was given: redrawn once it is closed
  if (flyoverFrom) {
    redraw3dPending = true;
    return;
  }
  redraw3dPending = false;
  const { lines, markers } = documents3d();
  documents3dVersion++;
  shownMarkers.forEach((marker) => marker.remove());
  shownMarkers = [];
  flightLayers?.remove();
  flightLayers = null;
  (map.getSource('flight-shadows') as GeoJSONSource).setData(EMPTY_COLLECTION);
  addMarkers(map, markers);
  flightsReady = showFlights(map, lines);
}

function open3d() {
  if (!map) return;
  const created = map;
  const { lng, lat } = map.getCenter();
  view2d = { center: [lng, lat], zoom: map.getZoom(), moved: userMoved };
  const { lines, markers } = documents3d();
  documents3dVersion++;
  // a list of documents (search results) can be anywhere: the 3D view tilts the view of the map, it does not fit them
  bounds3d = isList.value ? getExtent('EPSG:4326') : bounds3dOf(markers, lines);
  const country = baseLayers.find((layer) => layer.title === base.value)?.country ?? documentsCountry();
  // the same layer in 3D when it has one there, else the orthophoto of its country
  base3d.value = (
    baseLayers3d.find((layer) => layer.title === base.value) ??
    nationalOrthoLayers.find((layer) => layer.country === country) ??
    orthoLayerAt((bounds3d[0] + bounds3d[2]) / 2, (bounds3d[1] + bounds3d[3]) / 2) ??
    worldLayer
  ).title;
  closeSheet();
  setHoveredKey(null);
  closeTrackPanel();
  hideTrackTooltip();
  hideProfileCursor();
  // the terrain, the tilt, the layers of 3D; then its documents, whatever the 2D view was
  shell.enter3d();
  addMarkers(created, markers);
  flightsReady = showFlights(created, lines);
  void fitMapToDocuments(true);
}

function close3d() {
  if (!map) return;
  void stopFlyover();
  redraw3dPending = false;
  // a resize still waiting is for the 3D view: the 2D view is the one left
  clearTimeout(resizeTimer);
  // back in 2D, the layer shown before 3D, or that of the category chosen in 3D (use-map-layers.ts, chooseBase)
  shownMarkers.forEach((marker) => marker.remove());
  shownMarkers = [];
  flightLayers?.remove();
  flightLayers = null;
  hideProfileCursor();
  (map.getSource('documents-3d') as GeoJSONSource).setData(EMPTY_COLLECTION);
  (map.getSource('flight-shadows') as GeoJSONSource).setData(EMPTY_COLLECTION);
  shell.leave3d();
  // the 2D<->3D toggle sets the tilt: a list stays where it is (its box filters the results), a document goes back to
  // its 2D view, as the user left it
  const { moved, ...view } = view2d!;
  map.jumpTo({ ...(isList.value ? {} : view), bearing: 0, pitch: 0 });
  userMoved = moved;
  bounds3d = null;
  updateDensityOverlays();
}

// --- the flyover of the track (MapFlyover.vue) ---

// the flyover (flyover, above): shown, and its component and the flights it may follow being loaded
const flyoverLoading = ref(false);
// without the Fullscreen API (iPhone): the map over the whole window
const flyoverWindow = ref(false);
const flyoverParts = shallowRef<number[][][]>([]);
// what to go back to: the 3D view or not, its camera and its layer, the full screen entered by the flyover (left when it
// closes), or the full screen the map was already in (kept)
let flyoverFrom: {
  was3d: boolean;
  camera: CameraOptions | null;
  base3d: string;
  fullscreen: boolean;
  keptFullscreen: boolean;
} | null = null;
// the documents changed during the flyover (an image located on the track): the 3D view redrawn after it
let redraw3dPending = false;
// the map back to its size after the flyover: its camera restored, not reset to the documents (onResize)
let flyoverClosedAt = -Infinity;

// in a chunk of its own, asked as soon as the play button is hovered or focused
let flyoverModule: Promise<typeof import('./MapFlyover.vue')> | null = null;
// a chunk that failed to load (network): asked again the next time
const loadFlyover = () =>
  (flyoverModule ??= import('./MapFlyover.vue').catch((error: unknown) => {
    flyoverModule = null;
    throw error;
  }));
const MapFlyover = defineAsyncComponent(loadFlyover);

// --- the panorama (MapPanorama.vue) ---

// where it is seen from, null when closed
const panoramaFrom = ref<[number, number] | null>(null);
// from a summit: from the highest terrain next to its point, often a little off the top
const panoramaSnap = ref(false);
// its chunk not loaded (network): the map as it was, out of the full screen or the window; asked again on the next click
const MapPanorama = defineAsyncComponent({
  loader: () => import('./MapPanorama.vue'),
  onError: (_error, _retry, fail) => {
    fail();
    closePanorama();
  },
});
// the map under the panorama: the base layer shown (the 2D one in 3D), OpenTopoMap where there is none
const panoramaLayer = computed(() => baseLayers.find((layer) => layer.title === shownBase.value) ?? baseLayers[0]);

// from the point of a single document (a summit, a hut...), else from the centre of the map
function openPanorama() {
  if (!map) return;
  shownPeak = null;
  const single = !isList.value ? props.documents?.[0] : undefined;
  const geom = single?.geometry?.geom;
  const point = geom ? (JSON.parse(geom) as Geometry) : null;
  panoramaSnap.value = point?.type === 'Point' && single?.waypoint_type === 'summit';
  if (point?.type === 'Point') panoramaFrom.value = toLonLat(point.coordinates) as [number, number];
  else {
    const { lng, lat } = map.getCenter();
    panoramaFrom.value = [lng, lat];
  }
  enterPanoramaScreen();
}

// a peak of the panorama on the map: the panorama closed, the map centred on it, now and after the changes of size that
// follow (the full screen or the window of the panorama left, a phone getting its size back in several steps), which
// would otherwise bring it back to its documents (fitMapToDocuments): until the map is moved by the user
// or the panorama opened again
function showFromPanorama(lonLat: [number, number]) {
  shownPeak = lonLat;
  // the position followed would move the map back to it
  releasePosition();
  closePanorama();
  centreOnPeak(lonLat);
}

function centreOnPeak(lonLat: [number, number]) {
  map?.easeTo({ center: lonLat, zoom: Math.max(map.getZoom(), 14), duration: 500 });
}

// The panorama over the whole screen: the map in full screen, asked on the click (a browser only allows it then),
// else over the whole window (an iPhone has no full screen for a page). Left with the panorama, and the panorama with
// it (Esc).
const panoramaWindow = ref(false);
// in full screen for the panorama, or already before it (the button of the map, kept when the panorama is closed)
let panoramaFullscreen = false;
let panoramaKeptFullscreen = false;

// Over the whole window (the flyover or the panorama without the Fullscreen API): an ancestor with a z-index of its own
// (the map pinned to the top of a waypoint, under the navigation bar) would keep the map under the bar and the menu,
// whatever the z-index of the map. Raised meanwhile, its own z-index back after
let raisedAncestors: { element: HTMLElement; zIndex: string }[] = [];
function lowerAncestors() {
  raisedAncestors.forEach(({ element, zIndex }) => (element.style.zIndex = zIndex));
  raisedAncestors = [];
}
watch(
  () => flyoverWindow.value || panoramaWindow.value,
  (overWindow) => {
    lowerAncestors();
    if (!overWindow) return;
    for (let element = shell.root.value?.parentElement; element; element = element.parentElement) {
      if (getComputedStyle(element).zIndex === 'auto') continue;
      raisedAncestors.push({ element, zIndex: element.style.zIndex });
      element.style.zIndex = '2000';
    }
  }
);
function enterPanoramaScreen() {
  const root = shell.root.value!;
  // the map in full screen already (its button): it stays so
  panoramaKeptFullscreen = !!document.fullscreenElement?.contains(root);
  if (panoramaKeptFullscreen) return;
  if (!document.fullscreenEnabled) {
    panoramaWindow.value = true;
    return;
  }
  root.requestFullscreen().then(
    () => {
      // granted after the panorama was closed: left at once
      if (overScreenOpen()) panoramaFullscreen = true;
      else if (document.fullscreenElement === root) document.exitFullscreen().catch(() => undefined);
    },
    () => {
      if (overScreenOpen()) panoramaWindow.value = true;
    }
  );
}

function closePanorama() {
  panoramaFrom.value = null;
  // the camera view still open over the same screen: kept so
  if (!cameraPosition.value) leaveOverScreen();
}

// the panorama or the camera view open: over the whole screen
const overScreenOpen = () => !!panoramaFrom.value || !!cameraPosition.value;

function leaveOverScreen() {
  panoramaWindow.value = false;
  if (panoramaFullscreen && document.fullscreenElement === shell.root.value) {
    document.exitFullscreen().catch(() => undefined);
  }
  panoramaFullscreen = false;
  panoramaKeptFullscreen = false;
}

// --- the camera view (CameraView.vue): the summits and the passes seen from the position followed, named over the
// camera, the lines of the document drawn on the terrain ---

const cameraDevice = isTouchDevice && !!navigator.mediaDevices?.getUserMedia;
// on a route or an outing: its line on the terrain
const cameraRoute = computed(() => !isList.value && ['r', 'o'].includes(props.documents?.[0]?.type ?? ''));
// the terrain tiles and the names come from the network (not downloaded with the offline topos); not in 3D (no
// position followed there)
const cameraOffered = computed(
  () =>
    cameraDevice &&
    cameraRoute.value &&
    props.followPosition &&
    props.show3d &&
    online.value &&
    !is3d.value &&
    !flyover.value &&
    (followingPosition.value === 'centred' || followingPosition.value === 'moved')
);
// a chunk of its own, fetched once offered (a tap opens it at once), again after a failure (network)
let cameraModule: Promise<typeof import('./CameraView.vue')> | null = null;
const loadCamera = () =>
  (cameraModule ??= import('./CameraView.vue').catch((error: unknown) => {
    cameraModule = null;
    throw error;
  }));
const CameraView = defineAsyncComponent({
  loader: loadCamera,
  onError: (_error, _retry, fail) => {
    fail();
    closeCamera();
  },
});
watch(cameraOffered, (offered) => offered && void loadCamera().catch(() => undefined), { immediate: true });
// the position no longer followed (refused, stopped), the 3D view or the flyover opened: the camera view closed. Not
// offline: the terrain read stays good, the network comes and goes in the mountains
watch(
  () => followingPosition.value === 'off' || is3d.value || flyover.value,
  (closed) => closed && closeCamera()
);

// open: the position followed, given as it moves
const cameraPosition = shallowRef<[number, number] | null>(null);
// the lines of the route or of the outing, [lon, lat]
const cameraLines = computed<[number, number][][]>(() => {
  const geom = cameraRoute.value ? props.documents?.[0]?.geometry?.geom_detail : null;
  if (!geom) return [];
  return lineCoordinates(geometryToLonLat(JSON.parse(geom) as Geometry)).map((line) =>
    line.map(([lon, lat]): [number, number] => [lon, lat])
  );
});

// the waypoints of the route (its summits, passes, huts, accesses), or of the routes of an outing, each once: marked
// on the terrain
const cameraWaypoints = computed<CameraWaypoint[]>(() => {
  const associations = cameraRoute.value ? props.documents?.[0]?.associations : undefined;
  const all = [...(associations?.waypoints ?? []), ...(associations?.route_waypoints ?? [])] as CameraWaypoint[];
  return all.filter((waypoint, i) => all.findIndex(({ document_id }) => document_id === waypoint.document_id) === i);
});

function openCamera() {
  const position = lastPosition();
  if (!position) return;
  // in the tap: iOS asks for the sensors there only (allowed already when the position is followed with its compass)
  (
    globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }
  ).DeviceOrientationEvent?.requestPermission?.().catch(() => undefined);
  shownPeak = null;
  cameraPosition.value = [position.longitude, position.latitude];
  enterPanoramaScreen();
}

function closeCamera() {
  if (!cameraPosition.value) return;
  cameraPosition.value = null;
  if (!panoramaFrom.value) leaveOverScreen();
}

// a peak of the camera view on the map, as one of the panorama (showFromPanorama): the camera view closed, the map
// centred on it, now and after the changes of size that follow (shownPeak), and no longer following the position
function showFromCamera(lonLat: [number, number]) {
  shownPeak = lonLat;
  releasePosition();
  closeCamera();
  centreOnPeak(lonLat);
}

// the page of a peak of the camera view
function openFromCamera(id: number) {
  closeCamera();
  void router.push({ name: 'waypoint', params: { id } });
}

// the track of an outing (a single document), with the 3D view
const canPlay = computed(
  () =>
    props.show3d &&
    online.value &&
    !isList.value &&
    props.documents?.[0]?.type === 'o' &&
    !!props.documents[0].geometry?.geom_detail
);

function currentCamera(): CameraOptions | null {
  if (!map) return null;
  const { lng, lat } = map.getCenter();
  return {
    center: [lng, lat],
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    elevation: map.getCenterElevation(),
  };
}

async function startFlyover() {
  if (!map || flyoverFrom) return;
  const line = documents3d().lines.features.find(
    (feature) => feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString'
  );
  if (!line) return;
  const from = {
    was3d: is3d.value,
    camera: is3d.value ? currentCamera() : null,
    base3d: base3d.value,
    fullscreen: false,
    // the map in full screen already (its button): the flyover plays in it, and leaves it as it was
    keptFullscreen: !!document.fullscreenElement?.contains(shell.root.value!),
  };
  flyoverFrom = from;
  flyoverLoading.value = true;
  shell.layerPanelOpen.value = false;
  // the flyover moves the camera itself: the position no longer followed (its button, hidden then, to follow it again)
  stopFollowingPosition();
  // nor the outings and routes overlays, the filter outline and the cursor of the elevation profile (a cursor still
  // waiting for the terrain dropped), over the track as it is played
  DENSITY_TYPES.forEach((type) => {
    cancelDensityRequest(type);
    hideDensity(type);
  });
  closeTrackPanel();
  showFilterOutline(null);
  cursorEvent++;
  hideProfileCursor();
  // asked first: the browser only allows it on the click itself
  const root = shell.root.value!;
  // a browser may never answer (some embedded views): over the window after a while, in full screen if it comes later
  const entered: Promise<boolean> = from.keptFullscreen
    ? Promise.resolve(true)
    : document.fullscreenEnabled
      ? root.requestFullscreen().then(
          () => {
            // granted after the flyover was closed: left at once, unless another flyover plays in it
            if (flyoverFrom !== from) {
              if (!flyoverFrom && document.fullscreenElement === root) document.exitFullscreen().catch(() => undefined);
              return false;
            }
            from.fullscreen = true;
            flyoverWindow.value = false;
            return true;
          },
          () => false
        )
      : Promise.resolve(false);
  const fullscreen = Promise.race([entered, new Promise<boolean>((resolve) => setTimeout(resolve, 1500, false))]);
  if (!is3d.value) open3d();
  // over the ground as it is, whatever map the 3D view showed: the orthophoto of the country of the outing (its areas:
  // the boxes of the countries overlap, Chamonix is in that of Switzerland), else of the place of its track, else the
  // world one
  const parts = lineCoordinates(line.geometry);
  const points = parts.flat();
  const country = documentsCountry();
  base3d.value = (
    (country && nationalOrthoLayers.find((layer) => layer.country === country)) ||
    orthoLayerOf(points) ||
    worldLayer
  ).title;
  const [inFullscreen, loaded] = await Promise.all([
    fullscreen,
    loadFlyover().then(
      () => true,
      () => false
    ),
    flightsReady.catch(() => null),
  ]);
  if (flyoverFrom !== from || !map || !is3d.value) return;
  // no player (its chunk did not load): the map as it was
  if (!loaded) {
    await stopFlyover();
    return;
  }
  flyoverLoading.value = false;
  flyoverWindow.value = !inFullscreen && !from.fullscreen;
  flyoverParts.value = parts;
  flyover.value = true;
  showLayers();
}

async function stopFlyover() {
  const from = flyoverFrom;
  if (!from) return;
  flyoverFrom = null;
  flyoverClosedAt = performance.now();
  flyover.value = false;
  flyoverLoading.value = false;
  flyoverWindow.value = false;
  if (from.fullscreen && document.fullscreenElement === shell.root.value) {
    document.exitFullscreen().catch(() => undefined);
  }
  // MapFlyover removed its layers
  await nextTick();
  if (!map) return;
  showLayers();
  restoreView(from);
  // the overlays read again, over the view restored
  updateDensityOverlays();
}

function restoreView(from: NonNullable<typeof flyoverFrom>) {
  if (!map || !is3d.value) return;
  if (!from.was3d) {
    close3d();
    return;
  }
  base3d.value = from.base3d;
  if (redraw3dPending) redraw3d();
  if (from.camera) {
    map.stop();
    map.jumpTo(from.camera);
  }
}

// after the map changed size (window, full screen, map pinned to a side or unpinned), it fits its documents again, unless
// the user moved it (see fitMapToDocuments)
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let stopScrollPassthrough: (() => void) | null = null;
function onResize() {
  // the flyover has its own camera, and the one from before it is restored when it closes
  if (flyoverFrom || performance.now() - flyoverClosedAt < 1000) return;
  clearTimeout(resizeTimer);
  // the same rule as a pin or a full screen change, checked when it runs (the user may have moved the map meanwhile);
  // a peak shown from the panorama stays centred (see fitMapToDocuments)
  resizeTimer = setTimeout(() => void fitMapToDocuments(), 200);
}

// --- lifecycle ---

// the layers of this map (the base ones: useMapShell)
watch([protectionAreasVisible, protectionAreasOpacity, online], showLayers);
watch([base, slopes, protectionAreasVisible, protectionAreasOpacity, online], loadProtectionAreas);

// the network lost in 3D: back to the 2D map, whose tiles may be downloaded
watch(online, (isOnline) => {
  if (!isOnline && is3d.value) close3d();
});

// deep 1: also when documents are added to or removed from the array, as Vue 2 array watchers did
watch(
  () => props.documents,
  (documents) => {
    drawDocumentMarkers();
    if (is3d.value) redraw3d();
    // the results of the search came after the map: it fits them, unless the user moved it meanwhile or changed the
    // search
    if (fitOnFirstDocuments && documents?.length) {
      fitOnFirstDocuments = false;
      if (is3d.value) {
        // the 3D view opened while the search was loading: on the results, not on the view it opened on
        const { lines, markers } = documents3d();
        bounds3d = bounds3dOf(markers, lines);
      }
      fitMapToDocuments(true);
    }
  },
  { deep: 1 }
);

// the images of an outing added or located (on its GPS track) after the map was drawn
watch(
  () =>
    (props.documents ?? [])
      .flatMap((document) => (document.type === 'o' ? (document.associations?.images ?? []) : []))
      .map((image) => image.geometry?.geom)
      .join('|'),
  () => {
    drawDocumentMarkers();
    if (is3d.value) redraw3d();
  }
);

// another search (other filters, another page), even one that comes back to the first: its results do not move the map,
// how the map is shown (its layers) excepted
watch(
  () => JSON.stringify([route.path, withoutDisplaySettings(route.query)]),
  () => (fitOnFirstDocuments = false)
);

// the choice of the user, to give back when the filter is not forced anymore (the checkbox is hidden meanwhile)
let filterBeforeForce = filterDocumentsWithMap.value && !props.forceFilter;
watch(filterDocumentsWithMap, () => sendBoundsToUrl());
watch(() => props.monochromeMarkers, renderDocuments);
watch(
  () => props.forceFilter,
  (force) => {
    if (force) {
      filterBeforeForce = filterDocumentsWithMap.value;
      filterDocumentsWithMap.value = true;
    } else {
      filterDocumentsWithMap.value = filterBeforeForce;
    }
  }
);

// what the user changes is kept on this device, for the next document pages: only that setting, not the others the page
// shows (those of its link: a link someone shared does not change the settings of who opens it). The base layer (its
// category: use-map-layers.ts, onChooseBase), the slopes and the protection areas change only by a click. The overlays
// are not kept: they are turned on to explore an area. The layers the map shows by itself (in 3D, without a network, in
// the country of a document) are not stored
function storeSetting(change: Parameters<typeof storeMapSettings>[0]) {
  if (props.rememberSettings) storeMapSettings(change, baseLayers[0].title);
}

// the document whose link asked for a base layer (?layer=ign): the layer stays on its page, even in the URL the map writes
const linkedDocument = initialSettings.base ? route.params.id : undefined;
// another document in the same map (the page of a document followed by another one): the layer of its country
watch(documentsCountry, (country) => {
  if (props.rememberSettings && (linkedDocument === undefined || route.params.id !== linkedDocument))
    base.value = baseLayerOf(storedLayerCategory() ?? 'topo', country);
});
watch(slopes, (value) => storeSetting({ slopes: value }));
watch(protectionAreasVisible, (value) => storeSetting({ protection: value }));

// What the map shows is in the query of the page, for a link to share or bookmark it (the other parameters are kept); only
// what differs from the default. The page is replaced, not added to the history: it is still the same page. The printed page
// is left as it is, and so is the form of a document in preview: a change of its URL loads the form again, empty
const settingsInUrl = () => JSON.stringify(MAP_URL_KEYS.map((key) => route.query[key] ?? null));
// the view of the map: leaving it for another one (a list, a document of another type), the map is still there for a moment
const mapView = route.name;
function writeSettingsToUrl() {
  if (!props.syncUrl && !props.rememberSettings) return;
  const { isDraftView, isPrintingView } = viewMode(String(route.name));
  if (route.name !== mapView || isDraftView || isPrintingView) return;
  const query = withMapUrl(
    route.query,
    {
      base: base.value,
      slopes: slopes.value,
      overlays: DENSITY_TYPES.filter((type) => densityEnabled[type]),
      protection: !props.showProtectionAreas || protectionAreasVisible.value,
      pin: props.pinnedSide,
    },
    baseLayers[0].title
  );
  if (JSON.stringify(MAP_URL_KEYS.map((key) => query[key] ?? null)) !== settingsInUrl())
    // the document view may write the title of the document in the path at the same time
    replaceRoute(router, { query, hash: route.hash }, writeSettingsToUrl);
}
watch([base, slopes, protectionAreasVisible, () => props.pinnedSide], writeSettingsToUrl);
// a document page shows the settings kept on this device: they are written at once, and again on the page of the next
// document (a link to it has none)
if (props.rememberSettings) {
  onMounted(writeSettingsToUrl);
  watch(() => route.path, writeSettingsToUrl);
}

// the settings of the query changed (back, a link to another list...): the map follows
watch(settingsInUrl, () => {
  if (!props.syncUrl) return;
  const settings = {
    base: baseLayers[0].title,
    slopes: [],
    overlays: [],
    protection: true,
    ...parseMapUrl(route.query),
  };
  base.value = settings.base;
  if (settings.slopes.join() !== slopes.value.join()) slopes.value = settings.slopes;
  protectionAreasVisible.value = props.showProtectionAreas && settings.protection;
  for (const type of DENSITY_TYPES)
    setDensityOverlay(type, showDensityOverlays.value && settings.overlays.includes(type));
});

// the filters are compared by content: the parent may give a new (but identical) object each time the route changes
watch(
  () => JSON.stringify(props.tracksFilters),
  () => updateDensityOverlay('outing')
);
watch(
  () => JSON.stringify(props.routesFilters),
  () => updateDensityOverlay('route')
);

watch([() => props.userTracks, () => props.highlightedUserTracks], () => void loaded.then(drawUserTracks), {
  deep: true,
});

watch(
  () => props.highlightedDocument,
  (document) => setHoveredKey(document ? documentKey(document) : null)
);

// after the onMounted of useMapShell, which created the map
onMounted(() => {
  const created = shell.map();
  // no WebGL 2: no map
  if (!created) return;
  map = created;
  created.on('load', () => {
    showLayers();
    drawUserTracks();
    void updateEditor();
    loadProtectionAreas();
    // the overlays asked for by the URL
    updateDensityOverlays();
    emit('zoom', created.getZoom());
  });
  created.on('moveend', () => {
    // in 3D, the box of what is seen, not too far from the center; not that of the flyover, which moves at each frame
    if (!flyoverFrom) sendBoundsToUrl();
    emit('zoom', created.getZoom());
    if (is3d.value) return;
    emitMoveEvent();
    loadProtectionAreas();
  });
  created.on('mousemove', onPointerMove);
  created.on('mouseout', onPointerOut);
  if (showDensityOverlays.value) {
    // it must not catch the pointer, or hovering the track would hide it
    trackTooltipMarker = new Marker({ element: trackTooltipEl.value!, anchor: 'bottom', offset: [0, -12] });
    created.on('moveend', debounce(updateDensityOverlays, DENSITY_FETCH_DEBOUNCE));
  }
  // moved by the user (a move by code has no original event, the place search and the geolocation say it themselves):
  // the results that come later do not move it back
  created.on('movestart', (event) => {
    if (event.originalEvent) {
      shownPeak = null;
      fitOnFirstDocuments = false;
      automaticBbox = false;
      releasePosition();
      userMoved = true;
    }
  });
  created.on('zoom', onPositionZoom);
  created.on('move', onPositionMove);
  // the callouts of the track times close at a click or a tap, before what it opens (onClick)
  created.on('click', closeTrackTimeCallouts);
  // the middle button opens the document under it in another tab (onAuxClick)
  shell.canvas.value!.addEventListener('mousedown', onMiddleMouseDown);
  shell.canvas.value!.addEventListener('auxclick', onAuxClick);

  drawDocumentMarkers();
  const bbox = route.query.bbox ? String(route.query.bbox).replace('%252C', ',').split(',').map(Number) : null;
  if (bbox && isFiniteExtent(bbox)) {
    const camera = created.cameraForBounds(extentToLonLat(bbox), { padding: 0 });
    if (camera) created.jumpTo(camera);
  } else if (props.initialExtent) {
    fit(props.initialExtent);
  } else {
    // no document yet (a search still loading): the map fits its first results, the areas and waypoints of the search
    // excepted, which the map already fits
    fitOnFirstDocuments = !props.documents?.length && !route.query.a && !route.query.w;
    fitMapToDocuments(true);
  }

  document.addEventListener('keydown', onSheetKeydown);
  document.addEventListener('pointerdown', onSheetPointerdown);
  // scrolling the page past the map does not zoom or pan it; nothing to scroll in full screen
  stopScrollPassthrough = scrollPassthrough(
    shell.canvas.value!,
    shell.root.value!,
    () => !isFullscreen.value && !flyover.value
  );
  bus.on('elevation_profile', onElevationProfile);
  if (props.followPosition && props.showCenterOnGeolocation) void watchPositionPermission();
});

onBeforeUnmount(() => {
  // the page left while the map covered the window (a peak of the panorama clicked)
  lowerAncestors();
  if (flyoverFrom?.fullscreen && document.fullscreenElement === shell.root.value) {
    document.exitFullscreen().catch(() => undefined);
  }
  flyoverFrom = null;
  DENSITY_TYPES.forEach(cancelDensityRequest);
  clearTimeout(resizeTimer);
  clearTimeout(sheetTimeout);
  document.removeEventListener('keydown', onSheetKeydown);
  document.removeEventListener('pointerdown', onSheetPointerdown);
  shell.canvas.value?.removeEventListener('mousedown', onMiddleMouseDown);
  shell.canvas.value?.removeEventListener('auxclick', onAuxClick);
  stopScrollPassthrough?.();
  stopScrollPassthrough = null;
  bus.off('elevation_profile', onElevationProfile);
  removeTrackTimes();
  flightLayers?.remove();
  flightLayers = null;
  // the shell removes it, once unmounted
  map = null;
});

// what the pages use
defineExpose({
  fitLonLat,
  fitMapToDocuments,
  isMovedByUser: () => userMoved,
  highlightOverlayTrack,
  getExtent,
  highlightStop,
  goAndZoomOnStop,
  recenterOnDocuments,
  resetStopStyles,
  // after the size of the map changed
  resize: () => map?.resize(),
});
</script>

<style scoped>
/* the cursor over what is under the pointer (pointerCursor), not while dragging the map */
.c2c-map--cursor-crosshair :deep(.maplibregl-canvas-container.maplibregl-interactive:not(:active)) {
  cursor: crosshair;
}

.c2c-map--cursor-pointer :deep(.maplibregl-canvas-container.maplibregl-interactive:not(:active)) {
  cursor: pointer;
}

/* while the page scrolls, a touch on the map scrolls the page (see scroll-passthrough.ts): MapLibre's own touch-action
   (none) is on its canvas and its container */
.c2c-map.page-scrolling :deep(.maplibregl-canvas-container),
.c2c-map.page-scrolling :deep(.maplibregl-canvas) {
  touch-action: pan-x pan-y !important;
}

/* the camera view, under the position */
.c2c-map-camera {
  position: relative;
  pointer-events: auto;

  > .ol-control {
    position: relative;
  }
}

/* above the 3D button, and above the play button when there is one */
.c2c-map-panorama {
  position: absolute;
  bottom: calc(1.5em + 2 * var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  > .ol-control {
    position: relative;
  }
}

.c2c-map-panorama--above-play {
  bottom: calc(2em + 3 * var(--map-button-size) + var(--map-inset-bottom));
}

/* above the 3D button, as far from the bottom in full screen on a phone */
.ol-control-play {
  bottom: calc(1.5em + 2 * var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  /* the triangle drawn in outline, not filled (the regular icons have no play) */
  :deep(.fa-play) {
    overflow: visible;

    path {
      fill: none;
      stroke: currentColor;
      stroke-width: 48;
      stroke-linejoin: round;
    }
  }
}

/* the flyover: its own controls only, the credits kept (the scale with its box: else a dot of its padding is left); no
   marker (waypoints, images); the controls of the shell (MapShell.vue) are not in this scope */
.c2c-map--flyover > :deep(.ol-control:not(.ol-attribution)),
.c2c-map--flyover > :deep(.c2c-map-controls-top-left),
.c2c-map--flyover :deep(.maplibregl-ctrl-bottom-right),
.c2c-map--flyover :deep(.maplibregl-marker) {
  display: none !important;
}

/* without the Fullscreen API: over the whole window */
.c2c-map--flyover-window {
  position: fixed !important;
  inset: 0;
  z-index: 2000;
  width: 100vw !important;
  height: 100dvh !important;
}

.ol-control-use-map-as-filter {
  top: calc(0.5em + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  padding: 0 2px;
  background: rgba(255, 255, 255, 0.8);

  .is-info:checked + label::before {
    background-color: rgba(0, 60, 136, 0.6);
  }
}

.ol-track-tooltip {
  display: flex;
  flex-direction: column;
  background: white;
  border-radius: 4px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
  padding: 4px 8px;
  width: max-content;
  max-width: 320px;
  pointer-events: none;

  .track-meta {
    color: var(--c2c-grey);
    font-size: 0.85em;
  }
}

.ol-track-panel {
  position: absolute;
  z-index: 2;
  right: 0.5em;
  bottom: calc(0.5em + var(--map-inset-bottom));
  left: 0.5em;
  max-width: 380px;
  margin-left: auto;
  max-height: 70%;
  display: flex;
  flex-direction: column;
  background: white;
  border-radius: 4px;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.45);

  header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    border-bottom: 1px solid var(--c2c-grey-lighter);
  }

  .track-panel-note {
    flex: none;
    margin: 0;
    padding: 4px 10px;
    font-size: 0.85em;
    color: var(--c2c-grey-dark);
    border-bottom: 1px solid var(--c2c-grey-lighter);
  }

  ul {
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.6em;
    padding: 6px 10px;

    &:hover {
      background: var(--c2c-hover-background);
    }

    & + li {
      border-top: 1px solid var(--c2c-grey-lightest);
    }
  }

  .track-swatch {
    flex: none;
    width: 1.4em;
    height: 0.7em;
    border: 2px solid;
    border-radius: 4px;
  }

  .track-description {
    flex: 1;
    min-width: 0;
  }

  .track-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.7em;
    color: var(--c2c-grey);
    font-size: 0.85em;
  }
}

@media (pointer: coarse) {
  .ol-track-panel li {
    min-height: 44px;
  }
}

.c2c-map > .map-document-sheet {
  z-index: 3;
}

/* hanging below a low map, over what follows it: no handle, the corners and the shadow below */
.c2c-map > .map-document-sheet.is-below {
  top: 100%;
  bottom: auto;
  max-height: min(60vh, 34rem);
  padding-bottom: 0.9rem;
  border-radius: 0 0 16px 16px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.25);

  &::before {
    display: none;
  }
}

.ol-track-panel.is-opening {
  pointer-events: none;
}

/* the name of a highlighted document, on its right, as the labels of the map before (black with a 3px white halo),
   in the font of the site */
:deep(.c2c-map-label) {
  width: max-content;
  white-space: pre;
  color: black;
  font-size: 12px;
  pointer-events: none;
  text-shadow:
    -1.5px -1.5px 0 white,
    0 -1.5px 0 white,
    1.5px -1.5px 0 white,
    1.5px 0 0 white,
    1.5px 1.5px 0 white,
    0 1.5px 0 white,
    -1.5px 1.5px 0 white,
    -1.5px 0 0 white;

  &.c2c-map-label-large {
    font-size: 17px;
  }
}

/* the times of the track of an outing at its main points (track-times.ts): its times in black on a white halo, as the
   names of the documents, over a dot on the point; a callout over them on hover, or after a click (is-open). Hidden on
   a small map, where they would cover the track. HTML markers created outside the template: :deep */
:deep(.track-time) {
  display: none;
  /* over the markers of the waypoints, the pins of the 3D view: a summit or a car park is often at the same place */
  z-index: 1;
  flex-direction: column;
  align-items: center;
  cursor: pointer;

  .track-time-label {
    white-space: nowrap;
    color: black;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    text-shadow:
      -1.5px -1.5px 0 white,
      0 -1.5px 0 white,
      1.5px -1.5px 0 white,
      1.5px 0 0 white,
      1.5px 1.5px 0 white,
      0 1.5px 0 white,
      -1.5px 1.5px 0 white,
      -1.5px 0 0 white;
  }

  .track-time-dot {
    width: 8px;
    height: 8px;
    margin-top: 1px;
    border: 1.5px solid #404040;
    border-radius: 50%;
    background: white;
  }

  .track-time-callout {
    display: none;
    position: absolute;
    bottom: calc(100% + 6px);
    padding: 4px 8px;
    border-radius: 4px;
    background: var(--app-surface, white);
    box-shadow: 0 1px 4px rgb(0 0 0 / 40%);
    color: var(--c2c-grey-darker);
    font-size: 12px;
    white-space: nowrap;
    cursor: auto;

    &::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: -5px;
      margin-left: -5px;
      border: 5px solid transparent;
      border-bottom: 0;
      border-top-color: var(--app-surface, white);
    }
  }

  &:hover,
  &.is-open {
    z-index: 2;

    .track-time-callout {
      display: block;
    }

    .track-time-dot {
      border-color: red;
    }
  }
}

.c2c-map--track-times :deep(.track-time) {
  display: flex;
}

/* the document markers of the 3D view (map-3d-markers.ts): the icon and colours of the 2D ones, 20px icon, light
   translucent fill and grey ring, on a pin whose tip is the place (the marker is anchored at its bottom): in a tilted
   view a disc does not show which spot it marks. Bigger with the name on hover. Created by MapLibre outside the
   template: :deep */
:deep(.map-3d-marker) {
  display: flex;
  flex-direction: column;
  align-items: center;

  .map-3d-marker-body {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    margin-bottom: 6px;
    border: 2px solid #dddddd;
    border-radius: 50% 50% 50% 0;
    background: rgba(255, 255, 255, 0.5);
    transform: rotate(-45deg);
  }

  .map-3d-marker-icon {
    width: 20px;
    height: 20px;
    transform: rotate(45deg);
  }

  /* as the 2D label: 12px, black with a 3px white halo, no background, starting 20px right of the marker centre,
     wrapped around 30 characters */
  .map-3d-marker-label {
    display: none;
    position: absolute;
    top: calc((100% - 6px) / 2);
    left: calc(50% + 20px);
    width: max-content;
    max-width: 30ch;
    transform: translateY(-50%);
    color: black;
    font-size: 12px;
    text-shadow:
      -1.5px -1.5px 0 white,
      0 -1.5px 0 white,
      1.5px -1.5px 0 white,
      1.5px 0 0 white,
      1.5px 1.5px 0 white,
      0 1.5px 0 white,
      -1.5px 1.5px 0 white,
      -1.5px 0 0 white;
  }

  &:hover {
    z-index: 1;

    .map-3d-marker-body {
      width: 40px;
      height: 40px;
    }

    .map-3d-marker-icon {
      width: 30px;
      height: 30px;
    }

    .map-3d-marker-label {
      display: block;
    }
  }
}

:deep(.map-3d-marker-link) {
  cursor: pointer;
}
</style>
