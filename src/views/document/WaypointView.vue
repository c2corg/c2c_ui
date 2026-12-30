<template>
  <div class="section has-background-white-print">
    <loading-notification :promise="promise" />
    <masked-document-version-info
      v-if="document === null"
      :version="version"
      :document-type="documentType"
    ></masked-document-version-info>
    <document-view-header v-if="document" :document="document" :version="version">
      <template v-if="document && document.waypoint_type" #icon-document>
        <icon-waypoint-type :waypoint-type="document.waypoint_type" />
      </template>
    </document-view-header>

    <div v-if="document" class="columns">
      <div class="column is-3 no-print">
        <map-box
          ref="mapBox"
          :document="document"
          @has-protection-area="hasProtectionArea = true"
          @protection-areas-crossed="crossedAreas = $event"
        />
        <is-reachable-by-public-transports-box v-if="showTransportBox && !isPrintingView" :document="document" />
        <tool-box :document="document" v-if="!$screen.isMobile" />
      </div>

      <div class="column is-9 is-12-print">
        <!-- before the fields: whether one may fly from this take-off today -->
        <waypoint-restrictions-box :document="document" />
        <div class="box">
          <div class="columns is-multiline">
            <div class="column is-4">
              <!-- General -->
              <field-view :document="document" :field="fields.elevation" />
              <field-view :document="document" :field="fields.waypoint_type" />
              <field-view :document="document" :field="fields.climbing_indoor_types" />
              <field-view :document="document" :field="fields.rock_types" />
              <field-view :document="document" :field="fields.slackline_types" />
              <field-view :document="document" :field="fields.climbing_outdoor_types" />
              <field-view :document="document" :field="fields.product_types" />
              <field-view :document="document" :field="fields.ground_types" />
              <field-view :document="document" :field="fields.weather_station_types" />
              <field-view :document="document" :field="fields.rain_proof" />
              <field-view :document="document" :field="fields.children_proof" />
              <!-- $gettext('capacity', 'bivouac') -->
              <field-view
                :document="document"
                :field="fields.capacity"
                :context="capacityContext ?? undefined"
                v-if="document.capacity"
              />
              <field-view :document="document" :field="fields.capacity_staffed" />
              <field-view :document="document" :field="fields.length" />
              <field-view :document="document" :field="fields.slope" />
              <double-numeric-field
                :document="document"
                :field1="fields.slackline_length_min"
                :field2="fields.slackline_length_max"
                :label="$gettext('slackline_length')"
              />
              <field-view :document="document" :field="fields.routes_quantity" />
              <field-view :document="document" :field="fields.best_periods" />
            </div>

            <div class="column is-4">
              <!-- orientation -->
              <input-orientation
                v-if="document.orientations && document.orientations.length"
                v-model="document.orientations"
                disabled
              />

              <!-- contact -->
              <field-view :document="document" :field="fields.url" />
              <field-view :document="document" :field="fields.phone" />
              <field-view :document="document" :field="fields.custodianship" />
              <field-view :document="document" :field="fields.phone_custodian" />

              <!-- RATING -->
              <double-numeric-field
                :document="document"
                :field1="fields.climbing_rating_min"
                :field2="fields.climbing_rating_max"
                :label="$gettext('climbing rating')"
              />
              <field-view :document="document" :field="fields.climbing_rating_median" />
              <field-view :document="document" :field="fields.equipment_ratings" sort-values />
              <field-view :document="document" :field="fields.paragliding_rating" />

              <!-- heights -->
              <field-view :document="document" :field="fields.prominence" />
              <field-view :document="document" :field="fields.elevation_min" />
              <double-numeric-field
                :document="document"
                :field1="fields.height_min"
                :field2="fields.height_max"
                :label="$gettext('height')"
              />
              <field-view :document="document" :field="fields.height_median" />
            </div>

            <div class="column is-4">
              <!-- equipment -->
              <field-view :document="document" :field="fields.matress_unstaffed" />
              <field-view :document="document" :field="fields.blanket_unstaffed" />
              <field-view :document="document" :field="fields.heating_unstaffed" />
              <field-view :document="document" :field="fields.gas_unstaffed" />

              <!-- style -->
              <field-view :document="document" :field="fields.climbing_styles" />

              <!-- access -->
              <field-view :document="document" :field="fields.access_time" />
              <field-view :document="document" :field="fields.public_transportation_types" />
              <field-view :document="document" :field="fields.public_transportation_rating" />
              <field-view :document="document" :field="fields.parking_fee" />
              <field-view :document="document" :field="fields.snow_clearance_rating" />
              <field-view :document="document" :field="fields.lift_access" />
            </div>
          </div>
        </div>

        <div class="box" v-if="showMainBox">
          <markdown-section :document="document" :field="fields.summary" />
          <markdown-section :document="document" :field="fields.access_period" :title="accessPeriodTitle" />
          <protection-areas-notice
            v-if="hasProtectionArea"
            document-type="w"
            :areas="crossedAreas"
            :swiss="!crossedAreas.length"
            @show-on-map="mapBox?.showProtectionAreas($event)"
          />
          <template v-if="document.waypoint_type == 'access'">
            <!-- order is different for access -->
            <markdown-section :document="document" :field="fields.access" :title="accessTitle" />
            <markdown-section :document="document" :field="fields.description" :title="descriptionTitle" />
          </template>
          <template v-else>
            <markdown-section :document="document" :field="fields.description" :title="descriptionTitle" />
            <markdown-section :document="document" :field="fields.access" :title="accessTitle" />
          </template>
          <markdown-section :document="document" :field="fields.external_resources" />
          <div style="clear: both" />
        </div>
        <!-- a take-off or a landing: the airspaces it is in, out of the box (shown without text too) -->
        <airspaces-notice :document="document" />

        <transports-box v-if="showTransportBox" :document="document" />
        <fundraiser-banner :document="document" />

        <routes-box v-if="!isDraftView && document.waypoint_type !== 'climbing_indoor'" :document="document" />
        <recent-outings-box v-if="!isDraftView" :document="document" />
        <images-box v-if="!isDraftView" :document="document" />
        <tool-box :document="document" v-if="$screen.isMobile" />
        <comments-box v-if="!isDraftView" :document="document" />
        <document-print-license :document="document" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';

import AirspacesNotice from './utils/AirspacesNotice.vue';
import DocumentPrintLicense from './utils/DocumentPrintLicense.vue';
import DocumentViewHeader from './utils/DocumentViewHeader.vue';
import FundraiserBanner from './utils/FundraiserBanner.vue';
import MaskedDocumentVersionInfo from './utils/MaskedDocumentVersionInfo.vue';
import ProtectionAreasNotice from './utils/ProtectionAreasNotice.vue';
import CommentsBox from './utils/boxes/CommentsBox.vue';
import ImagesBox from './utils/boxes/ImagesBox.vue';
import IsReachableByPublicTransportsBox from './utils/boxes/IsReachableByPublicTransportsBox.vue';
import MapBox from './utils/boxes/MapBox.vue';
import RecentOutingsBox from './utils/boxes/RecentOutingsBox.vue';
import RoutesBox from './utils/boxes/RoutesBox.vue';
import ToolBox from './utils/boxes/ToolBox.vue';
import TransportsBox from './utils/boxes/TransportsBox.vue';
import WaypointRestrictionsBox from './utils/boxes/WaypointRestrictionsBox.vue';
import { documentViewProps, useDocumentView } from './utils/document-view';
import DoubleNumericField from './utils/field-viewers/DoubleNumericField.vue';
import FieldView from './utils/field-viewers/FieldView.vue';
import MarkdownSection from './utils/field-viewers/MarkdownSection.vue';

import type { CrossedArea } from '@/components/map/protection-crossing';
import type { Waypoint } from '@/js/apis/c2c/schemas';
import { useWaypointLabels } from '@/js/composables/waypoint-labels';

const props = defineProps(documentViewProps);

const { isDraftView, isPrintingView, promise, documentType, fields, document, version, locale } =
  useDocumentView<Waypoint>(props);

// the sensitive areas around the waypoint, as its map tells them (Swiss ones without detail)
const hasProtectionArea = ref(false);
const crossedAreas = ref<CrossedArea[]>([]);
// its map, which shows an area of the notice
const mapBox = useTemplateRef<InstanceType<typeof MapBox>>('mapBox');
const { descriptionTitle, accessTitle, accessPeriodTitle } = useWaypointLabels(
  () => document.value as { waypoint_type?: string } | undefined
);

const capacityContext = computed(() =>
  document.value!.waypoint_type === 'bivouac' ? document.value!.waypoint_type : null
);

const showMainBox = computed(() => {
  const { summary, access_period, description, access, external_resources } = locale.value!;
  // the notice of the sensitive areas too: a waypoint without text is still in them
  return summary || access_period || description || access || external_resources || hasProtectionArea.value;
});

// the types of the filter of the lists: it finds the waypoints whose box says "Accessible by public transport"
const showTransportBox = computed(() =>
  fields.value.public_transport_access.isVisibleForWaypointType(document.value!.waypoint_type)
);
</script>
