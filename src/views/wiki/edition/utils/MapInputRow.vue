<template>
  <div>
    <div class="columns is-mobile" v-if="geomDetailEditable">
      <div class="column is-narrow">
        <div v-if="hasTrackingActivities">
          <button class="button is-primary is-small" @click="openGPSModal" v-translate>Upload a GPS track</button>
          <gps-upload-modal ref="gpsUploadModal" @data="setGeometry"></gps-upload-modal>
        </div>
        <gps-file-upload class="upload-button" @click="setGeometry" v-else>
          <span v-translate>Upload a GPS track</span>
        </gps-file-upload>
      </div>
      <div class="column is-narrow" v-if="canFixElevation">
        <button
          class="button is-small"
          :class="{ 'is-loading': fixingElevation }"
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

    <div class="columns is-multiline">
      <div class="column is-12 map-container">
        <ol-map
          ref="map"
          :initial-extent="initialExtent ?? undefined"
          :documents="documents ?? undefined"
          :edited-document="document"
          :geom-detail-editable="geomDetailEditable"
          show-center-on-geolocation
          show-recenter-on
          @move="$emit('move', $event)"
          @track="onTrack"
        />
      </div>
      <div class="column is-6">
        <div class="field">
          <label class="label">{{ $gettext('Longitude') }}</label>
          <input-simple type="number" postfix="°E" v-model="longitude" @update:model-value="setGeometryPoint" />
        </div>
      </div>
      <div class="column is-6">
        <div class="field">
          <label class="label">{{ $gettext('Latitude') }}</label>
          <input-simple type="number" postfix="°N" v-model="latitude" @update:model-value="setGeometryPoint" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useTemplateRef, watch, type PropType } from 'vue';

import GpsFileUpload from '@/components/map/GpsFileUpload.vue';
import GpsUploadModal from '@/components/map/GpsUploadModal.vue';
// imported, not the global async map-view: the edition views call the map as soon as they load, and the edition
// chunk is lazy anyway (#4876)
import OlMap from '@/components/map/OlMap.vue';
import TrackingInvite from '@/components/tracking/TrackingInvite.vue';
import trackingService, { type Activity } from '@/js/apis/tracking-service';
import { useFormField } from '@/js/composables/form-registration';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { DEM_ZOOM, fixGeometryElevations, markDemElevation } from '@/js/geo/elevation';
import { geometryToLonLat } from '@/js/geo/projection';
import ol from '@/js/libs/ol';
import { documentProperty } from '@/js/properties';
import { notify } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const geoJSONFormat = new ol.format.GeoJSON();
const FORM_PROJ = 'EPSG:4326';
const DATA_PROJ = 'EPSG:3857';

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

const { $user, $gettext } = useGlobalProperties();

// registered with the FormSection containing it: always visible, never in error
useFormField('formSection', reactive({ visible: true, hasError: false }));

const map = useTemplateRef<InstanceType<typeof OlMap>>('map');
const gpsUploadModal = useTemplateRef<InstanceType<typeof GpsUploadModal>>('gpsUploadModal');

const latitude = ref<number | string | null>(null);
const longitude = ref<number | string | null>(null);
const hasTrackingActivities = ref(false);
// no tracking device account linked, not even one whose token was lost: invited to link one
const trackingLinked = ref<boolean | null>(null);

// the tracker activities and the GPS files; without a tracker linked, there is no such window
function openGPSModal() {
  gpsUploadModal.value?.show();
}

// the tracker activity whose track is being read by the map, if any
let readActivity: Activity | null = null;

// a GPS file, or the track of a tracking device activity
function setGeometry(geometry: unknown, activity?: Activity) {
  readActivity = activity ?? null;
  try {
    map.value!.setDocumentGeometryFromGeoFile(geometry as never);
  } finally {
    readActivity = null;
  }
}

// a track (not an area) to correct with the terrain model: no API needed, it is sampled here and saved with the document
const canFixElevation = computed(
  () => props.document.type !== 'a' && /LineString/.test(props.document.geometry?.geom_detail ?? '')
);
const fixingElevation = ref(false);
// the import of the corrected track, which the map reads as a file
let correcting = false;

async function fixElevation() {
  const edited = props.document;
  const detail = edited.geometry?.geom_detail;
  if (!detail || fixingElevation.value) {
    return;
  }
  fixingElevation.value = true;
  try {
    const { sampleTerrain } = await import('@/components/map/map-3d-terrain');
    const geometry = JSON.parse(detail) as { type: string; coordinates: number[][] };
    const { coordinates, offset, replaced, filled } = await fixGeometryElevations(geometry.coordinates, (points) =>
      sampleTerrain(points, DEM_ZOOM)
    );
    // another track came meanwhile (a file, the map, another document): the correction of the former one is dropped
    if (props.document !== edited || edited.geometry?.geom_detail !== detail) {
      return;
    }
    // through the import of a file, which draws the new track and keeps the document consistent; GeoJSON files are lon/lat.
    // Not a new track: what the former one filled (a tracker activity, its figures) stays
    const fixed = geometryToLonLat({ ...geometry, coordinates });
    correcting = true;
    try {
      map.value!.setDocumentGeometryFromGeoFile(JSON.stringify(fixed));
    } finally {
      correcting = false;
    }
    emit('elevation', { from: detail, to: edited.geometry?.geom_detail ?? '' });
    // after the import, which forgets the mark of the former track: the history of the document tells where they came from
    markDemElevation(edited);
    notify(
      filled
        ? $gettext('Elevations filled from the terrain model')
        : $gettext('Elevations corrected with the terrain model:') +
            ` ${replaced} ${$gettext('points replaced')}, ${$gettext('offset removed')}: ${offset} m`,
      'is-success'
    );
  } catch (error) {
    console.error('Elevation correction failed:', error);
    notify($gettext('The terrain model could not be loaded'), 'is-warning');
  } finally {
    fixingElevation.value = false;
  }
}

// read by the map: from setGeometry(), or dropped on it
function onTrack(times: { start?: number; end?: number }) {
  if (correcting) {
    return;
  }
  // a new track: its elevations are its own, until corrected
  markDemElevation(props.document, false);
  emit('track', { ...times, activity: readActivity });
}

function setGeometryPoint() {
  if (latitude.value === null || longitude.value === null) {
    return;
  }

  const lon = parseFloat(String(longitude.value).replace(',', '.'));
  const lat = parseFloat(String(latitude.value).replace(',', '.'));

  const point = new ol.geom.Point([lon, lat]);
  point.transform(FORM_PROJ, DATA_PROJ);
  props.document.geometry!.geom = geoJSONFormat.writeGeometry(point);
}

function setLatitudeLongitude() {
  if (!props.document?.geometry?.geom) {
    return;
  }

  const point = geoJSONFormat.readGeometry(props.document.geometry.geom) as InstanceType<typeof ol.geom.Point>;

  point.transform(DATA_PROJ, FORM_PROJ);

  const coords = point.getCoordinates();

  longitude.value = Math.round(coords[0] * 1000000) / 1000000;
  latitude.value = Math.round(coords[1] * 1000000) / 1000000;
}

watch(() => props.document?.geometry?.geom, setLatitudeLongitude, { immediate: true });

onMounted(() => {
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
