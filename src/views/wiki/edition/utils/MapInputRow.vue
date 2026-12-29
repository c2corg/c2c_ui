<template>
  <div>
    <div class="columns is-mobile" v-if="geomDetailEditable">
      <div class="column is-narrow">
        <div v-if="hasTrackingActivities">
          <button class="button is-primary is-small" @click="openGPSModal" v-translate>Upload a GPS track</button>
          <gps-upload-modal ref="gpsUploadModal" @data="setGeometry"></gps-upload-modal>
        </div>
        <gps-file-upload class="upload-button" @file="(file: File) => setGeometry({ file })" v-else>
          <span v-translate>Upload a GPS track</span>
        </gps-file-upload>
      </div>
      <div class="column is-narrow" v-if="canFixElevation">
        <button
          class="button is-small"
          :class="{ 'is-loading': correcting.length }"
          :title="
            $gettext('Fill the missing elevations, remove the offset and the spikes, with a digital elevation model')
          "
          @click="fixElevation"
        >
          <span v-translate>Correct elevation</span>
        </button>
      </div>
      <div class="column">
        <em v-translate>You may also drag, draw or edit the track on the map.</em>
      </div>
    </div>
    <tracking-invite v-if="geomDetailEditable && trackingLinked === false" class="mb-3"></tracking-invite>
    <!-- stays, unlike the toast: the correction hardly shows on the map -->
    <p v-if="correctionSummary" class="notification is-info is-light mb-3" role="status">{{ correctionSummary }}</p>

    <div class="columns is-multiline">
      <!-- a GPS file dropped on the map is read as one uploaded -->
      <div class="column is-12 map-container" v-on="dropListeners">
        <c2c-map
          ref="map"
          :initial-extent="initialExtent ?? undefined"
          :documents="mapDocuments"
          :edit="edit"
          :overlay-scope="overlayScope"
          :snow-overlays="snowOverlays"
          show-center-on-geolocation
          show-recenter-on
          show3d
          @move="$emit('move', $event)"
          @edit="onEdit"
        />
      </div>
      <div class="column is-12">
        <coordinate-input :model-value="lonLat" @update:model-value="setGeometryPoint" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef, toRaw, useTemplateRef, watch, type PropType } from 'vue';

import CoordinateInput from './CoordinateInput.vue';

// imported, not the global async map-view: the edition views call the map as soon as they load, and the edition
// chunk is lazy anyway (#4876)
import C2cMap, { type MapEdit } from '@/components/map/C2cMap.vue';
import GpsFileUpload from '@/components/map/GpsFileUpload.vue';
import GpsUploadModal from '@/components/map/GpsUploadModal.vue';
import TrackingInvite from '@/components/tracking/TrackingInvite.vue';
import trackingService, { type Activity } from '@/js/apis/tracking-service';
import { useFileDrop } from '@/js/composables/file-drop';
import { useFormField } from '@/js/composables/form-registration';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { DEM_ZOOM, fixGeometryElevations, lacksMostElevations, markDemElevation } from '@/js/geo/elevation';
import { lineCoordinates } from '@/js/geo/geometry';
import { trackLines } from '@/js/geo/gps-file';
import { type GpsInput, readGpsInput } from '@/js/geo/gps-file-input';
import { fromLonLat, toLonLat } from '@/js/geo/projection';
import {
  documentEditGeometry,
  documentGeometryOf,
  editableParts,
  importedGeometry,
  positionAlong,
} from '@/js/geo/track-edit/document-geometry';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import { computeKeyFigures, computeProfile, elevationOf, SMOOTHING_RADIUS } from '@/js/geo/track-statistics';
import { formatNumber } from '@/js/length-format';
import { documentProperty } from '@/js/properties';
import { notify, toast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { hasWinterActivity } from '@/js/winter-activities';

const props = defineProps({
  ...documentProperty,
  geomDetailEditable: {
    type: Boolean,
    default: false,
  },
  documents: {
    type: Array as PropType<C2cDocument[] | null>,
    default: null,
  },
  initialExtent: {
    type: Array as PropType<number[] | null>,
    default: null,
  },
});

const emit = defineEmits<{
  move: [bounds: number[]];
  // a whole new track (a GPS file, a tracker activity), not an edit of the current one on the map: the times of its
  // first and last points, and the tracker activity it comes from
  track: [track: { start?: number; end?: number; activity: Activity | null }];
  // the same track with the elevations of the terrain model: its geom_detail before and after
  elevation: [change: { from: string; to: string }];
}>();

const { $user, $gettext, $ngettext, $language } = useGlobalProperties();

// registered with the FormSection containing it: always visible, never in error
useFormField('formSection', reactive({ visible: true, hasError: false }));

const map = useTemplateRef<InstanceType<typeof C2cMap>>('map');
const gpsUploadModal = useTemplateRef<InstanceType<typeof GpsUploadModal>>('gpsUploadModal');

const hasTrackingActivities = ref(false);
// no tracking device account linked, not even one whose token was lost: invited to link one
const trackingLinked = ref<boolean | null>(null);

// the tracker activities and the GPS files; without a tracker linked, there is no such window
function openGPSModal() {
  gpsUploadModal.value?.show();
}

// --- the geometry on the map (C2cMap, track-editor.ts) ---

// the form of a new waypoint shows the waypoints around (waypoints-overlay.ts)
const overlayScope = computed(() =>
  props.document.type === 'w' && !props.document.document_id ? 'waypoint-add' : 'editor'
);

// the avalanches, the bulletins and the ski routes: for a route or an outing of winter, as the form says
const snowOverlays = computed(
  () => ['r', 'o'].includes(props.document.type!) && hasWinterActivity(props.document.activities)
);

// the associated documents around (the routes of an outing), and the waypoints of the document, not editable (#5049)
const mapDocuments = computed(() => [
  ...(props.documents ?? []),
  ...((props.document.associations?.waypoints ?? []) as C2cDocument[]).filter(
    (waypoint) => waypoint.geometry?.geom && waypoint.waypoint_type !== 'virtual'
  ),
]);

const parts = computed(() => editableParts(props.document, props.geomDetailEditable));

// the geometry edited, in longitude and latitude: the one the editor gave last, or the document's when it changed
// otherwise (the latitude and longitude fields, a route associated to an outing...)
const editGeometry = shallowRef<EditGeometry>(documentEditGeometry(props.document));
// what the map wrote in the document last: the document changed by it is not read again
let written: { document: unknown; geom?: string | null; geom_detail?: string | null } | null = null;

// an unsaved document has no id: each one gets a key of its own, so the history of one is not kept for another
const unsavedKeys = new WeakMap<object, number>();
let unsavedCount = 0;
function documentKey(document: C2cDocument): string | number {
  if (document.document_id !== null && document.document_id !== undefined) return document.document_id;
  const raw = toRaw(document);
  if (!unsavedKeys.has(raw)) unsavedKeys.set(raw, ++unsavedCount);
  return `new-${unsavedKeys.get(raw)}`;
}

const edit = computed<MapEdit>(() => ({
  geometry: editGeometry.value,
  ...parts.value,
  // another document: the history of the edition starts again
  key: documentKey(props.document),
}));

watch(
  () => [props.document, props.document.geometry?.geom, props.document.geometry?.geom_detail] as const,
  ([, geom, detail]) => {
    if (
      written &&
      written.document === props.document &&
      written.geom === (geom ?? null) &&
      written.geom_detail === (detail ?? null)
    )
      return;
    written = null;
    editGeometry.value = documentEditGeometry(props.document);
  }
);

function writeGeometry(geometry: EditGeometry) {
  const document = props.document;
  document.geometry = document.geometry ?? {};
  const { geom, geom_detail: detail } = documentGeometryOf(geometry, {
    pointEditable: parts.value.pointEditable,
    pointRequired: parts.value.pointRequired,
    currentPoint: document.geometry.geom ?? null,
  });
  if (geom !== undefined) document.geometry.geom = geom;
  if (parts.value.linesEditable) document.geometry.geom_detail = detail;
  written = { document, geom: document.geometry.geom ?? null, geom_detail: document.geometry.geom_detail ?? null };
}

// the document whose georef was moved by hand (on the map, in the coordinate boxes)
let georefMoved: object | null = null;
const samePoint = (a: number[] | null, b: number[] | null) => (a && b ? a[0] === b[0] && a[1] === b[1] : a === b);

// changed on the map
function onEdit(geometry: EditGeometry) {
  // the georef of an outing moved by hand, the lines as they were (the editor takes it along with a track it changes):
  // a new track no longer takes it to its middle
  if (geometry.lines === editGeometry.value.lines && !samePoint(geometry.point, editGeometry.value.point))
    georefMoved = toRaw(props.document);
  editGeometry.value = geometry;
  writeGeometry(geometry);
}

/**
 * A track given (a GPS file, the text of one, the GeoJSON of a tracker activity): its lines become the track of the
 * document, its waypoint the point of a document without lines. A whole new track: the page hears of it (its times, the
 * tracker activity)
 */
async function setGeometry(input: GpsInput) {
  // the document the track is for: another one came while the file was read, the track is not for it
  const target = props.document;
  // a file the readers cannot make anything of: the same message as for a file without data
  const file = await readGpsInput(input).catch(() => null);
  if (props.document !== target) return;
  const lines = file?.tracks.flatMap(trackLines);
  const waypoint = file?.waypoints[0]?.coordinates.slice(0, 2) ?? null;
  if (!file || (!lines?.length && !(waypoint && parts.value.pointEditable))) {
    toast({ message: $gettext('No data could be extracted from GPS file'), type: 'is-danger' });
    return;
  }
  // the waypoint of the file is the point of the document, as before (an outing's georef is the middle of its track
  // when there is one, below)
  const point = waypoint && parts.value.pointEditable ? waypoint : editGeometry.value.point;
  if (!lines?.length || !parts.value.linesEditable) {
    onEdit({ ...editGeometry.value, point });
    return;
  }
  const { geometry, times } = importedGeometry(lines, props.document.type, point);
  if (parts.value.pointRequired && georefMoved !== toRaw(props.document)) {
    const first = geometry.lines.find((line) => line.length > 1);
    if (first) geometry.point = positionAlong(first, 0.5);
  }
  // a step of the edition: it can be undone on the map
  onEdit(geometry);
  // a new track: its elevations are its own, until corrected
  markDemElevation(props.document, false);
  const imported = ++imports;
  // one with few elevations or none is corrected unasked (a step of its own, to undo), before the page hears of it: the
  // elevation gain it fills is then the corrected one
  const detail = props.document.geometry?.geom_detail;
  if (detail && target.type !== 'a' && lacksMostElevations(lineCoordinates(JSON.parse(detail)))) {
    await fixElevation();
    // another track or document came meanwhile
    if (props.document !== target || imported !== imports) return;
  }
  emit('track', { ...times, activity: ('activity' in input && input.activity) || null });
}

// a GPS file dropped on the map is read as one chosen
const { listeners: dropListeners } = useFileDrop(
  (files) => void setGeometry({ file: files[0] }),
  () => props.geomDetailEditable
);

// a track (not an area) to correct with the terrain model: no API needed, it is sampled here and saved with the document
const canFixElevation = computed(
  () => props.document.type !== 'a' && /LineString/.test(props.document.geometry?.geom_detail ?? '')
);
// the geom_detail being corrected: a new track is corrected even while the former one still is
const correcting = ref<string[]>([]);
// the tracks imported so far
let imports = 0;

// a terrain model still not there after this long is given up: on a bad network, a tile is tried at each zoom in turn,
// for minutes, and a new track waits for its correction to fill the form
const CORRECTION_TIMEOUT = 30_000;

function withTimeout<T>(promise: Promise<T>) {
  let timer: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('The terrain model took too long')), CORRECTION_TIMEOUT);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timer));
}

// the elevation gain and loss of a geom_detail, as the statistics page of the outing counts them; – without elevations
function heightDiffs(detail: string) {
  const lines = lineCoordinates(JSON.parse(detail));
  if (!lines.some((line) => line.some((position) => elevationOf(position) !== null))) return '–';
  const { heightDiffUp, heightDiffDown } = computeKeyFigures(
    computeProfile(lines, SMOOTHING_RADIUS, { pauses: false })
  );
  const format = (value: number) => formatNumber(Math.round(value), $language.current);
  return `+${format(heightDiffUp)} / −${format(heightDiffDown)} m`;
}

// the last correction: shown while the track is the corrected one (not undone, edited or replaced since)
const correction = shallowRef<{ from: string; to: string } | null>(null);
const correctionSummary = computed(() => {
  const change = correction.value;
  if (!change || props.document.geometry?.geom_detail !== change.to) return null;
  return $gettext('Elevation gain / loss: %{before} before, %{after} after. Save to keep the correction.', {
    before: heightDiffs(change.from),
    after: heightDiffs(change.to),
  });
});

async function fixElevation() {
  const edited = props.document;
  const detail = edited.geometry?.geom_detail;
  if (!detail || correcting.value.includes(detail)) {
    return;
  }
  correcting.value.push(detail);
  try {
    const { sampleTerrain } = await import('@/components/map/map-3d-terrain');
    const geometry = JSON.parse(detail) as { type: string; coordinates: number[][] };
    const { coordinates, offset, replaced, filled } = await withTimeout(
      fixGeometryElevations(geometry.coordinates, (points) => sampleTerrain(points, DEM_ZOOM))
    );
    // another track came meanwhile (a file, the map, another document): the correction of the former one is dropped
    if (props.document !== edited || edited.geometry?.geom_detail !== detail) {
      return;
    }
    // a step of the edition, which can be undone on the map. Not a new track: what the former one filled (a tracker
    // activity, its figures) stays
    const fixed = documentEditGeometry({
      ...edited,
      geometry: { ...edited.geometry, geom_detail: JSON.stringify({ ...geometry, coordinates }) },
    });
    onEdit({ ...editGeometry.value, lines: fixed.lines });
    correction.value = { from: detail, to: edited.geometry?.geom_detail ?? '' };
    emit('elevation', correction.value);
    // the history of the document tells where the elevations came from
    markDemElevation(edited);
    notify(
      filled
        ? $gettext('Elevations filled from the terrain model')
        : $ngettext(
            'Elevations corrected with the terrain model: %{n} point replaced, offset removed: %{offset} m',
            'Elevations corrected with the terrain model: %{n} points replaced, offset removed: %{offset} m',
            replaced,
            { offset }
          ),
      'is-success'
    );
  } catch (error) {
    console.error('Elevation correction failed:', error);
    notify($gettext('The terrain model could not be loaded'), 'is-warning');
  } finally {
    correcting.value.splice(correcting.value.indexOf(detail), 1);
  }
}

// the point of the document, in longitude and latitude, for the coordinate boxes
const lonLat = computed<[number, number] | null>(() => {
  const geom = props.document?.geometry?.geom;
  if (!geom) return null;
  const [lon, lat] = toLonLat(JSON.parse(geom).coordinates as number[]);
  return [lon, lat];
});

// typed in the coordinate boxes, in any format
function setGeometryPoint([lon, lat]: [number, number]) {
  props.document.geometry = props.document.geometry ?? {};
  props.document.geometry.geom = JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });
  georefMoved = toRaw(props.document);
}

onMounted(() => {
  // no track to give
  if (!props.geomDetailEditable) {
    return;
  }
  trackingService.getStatus($user.id!).then(
    ({ data }) => {
      if (Object.values(data).includes('configured')) {
        hasTrackingActivities.value = true;
      }
      trackingLinked.value = Object.values(data).some((status) => status !== 'not-configured');
    },
    (error) => {
      // Falls back to local GPX upload only, but this should not happen silently: a request that
      // fails here (401, network, ...) looks identical to "no tracker connected" otherwise, which
      // made a JWT misconfiguration between v6_api and c2c_tracking very hard to notice.
      console.error('Error retrieving tracking status :', error);
      toast({
        message: $gettext('Your activity tracker could not be reached: you can still upload a GPS file.'),
        type: 'is-danger',
        position: 'center',
        duration: 6000,
      });
    }
  );
});

function fitMapToDocuments() {
  return map.value!.fitMapToDocuments(true);
}

// the edition views fit the map to the associated documents
defineExpose({ fitMapToDocuments, setGeometry, openGPSModal });
</script>

<style scoped>
.upload-button {
  position: relative;
}

.map-container {
  height: 400px;
}
</style>
