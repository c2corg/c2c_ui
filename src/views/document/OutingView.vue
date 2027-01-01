<template>
  <div class="section has-background-white-print">
    <loading-notification :promise="promise" />
    <masked-document-version-info
      v-if="document === null"
      :version="version"
      :document-type="documentType"
    ></masked-document-version-info>
    <document-view-header v-if="document" :document="document" :version="version" />

    <!-- one question at most on the route: its access, else a photo, else its history -->
    <route-access-card
      v-if="document && isNormalView"
      :key="document.document_id"
      :outing="document"
      @asked="accessAsked = $event"
    />
    <route-photo-card
      v-if="document && isNormalView && accessAsked === false"
      :key="'photo-' + document.document_id"
      :outing="document"
      @asked="photoAsked = $event"
    />
    <route-history-card
      v-if="document && isNormalView && accessAsked === false && photoAsked === false"
      :key="'history-' + document.document_id"
      :outing="document"
    />

    <images-box v-if="document" :document="document" priority />

    <div v-if="document" class="columns is-multiline is-block-print">
      <div class="column is-3 no-print" :class="{ 'is-wide-map': hasWideMap(document.activities) }">
        <map-box
          ref="mapBox"
          :document="document"
          @has-protection-area="hasProtectionArea = true"
          @protection-areas-crossed="crossedAreas = $event"
        />
        <avalanche-box :document="document" v-if="!$screen.isMobile" />
        <tool-box :document="document" v-if="!$screen.isMobile" />
      </div>

      <div class="column is-9 is-12-print">
        <div class="box">
          <div class="no-print" v-for="route of document.associations!.routes" :key="route.document_id">
            <pretty-route-link :route="route" hide-area hide-orientation />
          </div>

          <div>
            <!-- API anti-pattern :
                associations.users should have been called associations.profiles
                as it refers to profiles document
                let stay profile coherent and call this component profiles-links
                and not users-links -->
            <profiles-links :profiles="document.associations!.users!" />
            <span v-if="document.cooked!.participants">, {{ document.cooked!.participants }}</span>
          </div>

          <hr />

          <div class="columns">
            <div class="column is-4">
              <activities-field :document="document" />
              <field-view :document="document" :field="fields.frequentation" />
              <field-view :document="document" :field="fields.condition_rating" />
              <field-view v-if="document.partial_trip" :document="document" :field="fields.partial_trip" />

              <field-view :document="document" :field="fields.participant_count" />
            </div>

            <div class="column is-4">
              <label-value :label="$gettext('ratings')">
                <document-rating :document="document" show-helper />
              </label-value>

              <!-- Access block -->
              <field-view v-if="document.public_transport" :document="document" :field="fields.public_transport" />
              <field-view :document="document" :field="fields.access_condition" />
              <field-view :document="document" :field="fields.lift_status" />
              <field-view :document="document" :field="fields.hut_status" />
            </div>

            <div class="column is-4">
              <!-- elevation block  -->
              <double-numeric-field
                :document="document"
                :field1="fields.elevation_min"
                :field2="fields.elevation_max"
                :label="$gettext('elevation')"
              />

              <field-view :document="document" :field="fields.elevation_access" />
              <double-numeric-field
                :document="document"
                :field1="fields.height_diff_up"
                :field2="fields.height_diff_down"
                :label="$gettext('height_diff')"
                show-signs
              />
              <label-value v-if="document.length_total" :label="$gettext('length_total')">
                {{ $filters.length(document.length_total) }}
              </label-value>

              <!-- snow block -->
              <field-view :document="document" :field="fields.elevation_up_snow" />
              <field-view :document="document" :field="fields.elevation_down_snow" />
              <field-view :document="document" :field="fields.snow_quantity" />
              <field-view :document="document" :field="fields.snow_quality" />
              <field-view :document="document" :field="fields.glacier_rating" />
              <field-view :document="document" :field="fields.avalanche_signs" />
            </div>
          </div>
        </div>

        <div class="box">
          <markdown-section :document="document" :field="fields.route_description" />
          <markdown-section :document="document" :field="fields.weather" />
          <markdown-section :document="document" :field="fields.conditions" />

          <condition-levels :data="locale!.conditions_levels ?? undefined" />

          <markdown-section :document="document" :field="fields.avalanches" />
          <markdown-section :document="document" :field="fields.timing" />
          <markdown-section :document="document" :field="fields.access_comment" />
          <markdown-section :document="document" :field="fields.hut_comment" />
          <markdown-section :document="document" :field="fields.description" :title="$gettext('personal comments')" />
          <protection-areas-notice
            v-if="hasProtectionArea"
            :document-type="document.type"
            :areas="crossedAreas"
            :activities="document.activities"
            :swiss="!crossedAreas.length"
            :date-start="document.date_start"
            :date-end="document.date_end"
            @show-on-map="mapBox?.showProtectionAreas($event)"
          />
          <!-- an outing of paragliding: the airspaces of its flight -->
          <airspaces-notice :document="document" />

          <div style="clear: both" />
        </div>

        <avalanche-box :document="document" v-if="$screen.isMobile" />

        <tool-box :document="document" v-if="$screen.isMobile" />

        <comments-box :document="document" />
      </div>
      <document-print-license :document="document" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';

import AirspacesNotice from './utils/AirspacesNotice.vue';
import DocumentPrintLicense from './utils/DocumentPrintLicense.vue';
import DocumentViewHeader from './utils/DocumentViewHeader.vue';
import MaskedDocumentVersionInfo from './utils/MaskedDocumentVersionInfo.vue';
import ProtectionAreasNotice from './utils/ProtectionAreasNotice.vue';
import AvalancheBox from './utils/boxes/AvalancheBox.vue';
import CommentsBox from './utils/boxes/CommentsBox.vue';
import ImagesBox from './utils/boxes/ImagesBox.vue';
import MapBox from './utils/boxes/MapBox.vue';
import RouteAccessCard from './utils/boxes/RouteAccessCard.vue';
import RouteHistoryCard from './utils/boxes/RouteHistoryCard.vue';
import RoutePhotoCard from './utils/boxes/RoutePhotoCard.vue';
import ToolBox from './utils/boxes/ToolBox.vue';
import { documentViewProps, useDocumentView } from './utils/document-view';
import ActivitiesField from './utils/field-viewers/ActivitiesField.vue';
import ConditionLevels from './utils/field-viewers/ConditionLevels.vue';
import DoubleNumericField from './utils/field-viewers/DoubleNumericField.vue';
import FieldView from './utils/field-viewers/FieldView.vue';
import LabelValue from './utils/field-viewers/LabelValue.vue';
import MarkdownSection from './utils/field-viewers/MarkdownSection.vue';
import ProfilesLinks from './utils/field-viewers/ProfilesLinks.vue';

import type { CrossedArea } from '@/components/map/protection-crossing';
import type { Outing } from '@/js/apis/c2c/schemas';
import { hasWideMap } from '@/js/wide-map-activities';

const props = defineProps(documentViewProps);

const { promise, documentType, fields, document, version, locale, isNormalView } = useDocumentView<Outing>(props);

// whether the access of the route, and a photo of it, are asked; null while it is not known
const accessAsked = ref<boolean | null>(null);
const photoAsked = ref<boolean | null>(null);

// the sensitive areas the map found where the document is
const hasProtectionArea = ref(false);
const crossedAreas = ref<CrossedArea[]>([]);
// its map, which shows an area of the notice
const mapBox = useTemplateRef<InstanceType<typeof MapBox>>('mapBox');
</script>
