<template>
  <div class="section has-background-white-print">
    <loading-notification :promise="promise" />
    <masked-document-version-info
      v-if="document === null"
      :version="version"
      :document-type="documentType"
    ></masked-document-version-info>
    <document-view-header v-if="document" :document="document" :version="version" />
    <div v-if="document" class="columns print-no-columns">
      <div class="column is-3">
        <div class="box">
          <activities-field v-if="document.activities && document.activities.length" :document="document" />

          <field-view :document="document" :field="fields.date_time" />

          <field-view :document="document" :field="fields.author" />

          <label-value v-if="document.creator" :label="$gettext('contributor')">
            <author-link :author="document.creator" />
          </label-value>

          <field-view :document="document" :field="fields.image_type" />
          <field-view :document="document" :field="fields.categories" />
          <field-view :document="document" :field="fields.camera_name" />
          <label-value v-if="document.exposure_time" :label="$gettext('exposure_time')">
            {{ formatExposureTime(document.exposure_time) }}
          </label-value>
          <field-view :document="document" :field="fields.fnumber" />
          <field-view :document="document" :field="fields.focal_length" />
          <field-view :document="document" :field="fields.iso_speed" />
          <field-view :document="document" :field="fields.filename" />
          <field-view :document="document" :field="fields.file_size" unit="ko" :divisor="1024" />
          <field-view :document="document" :field="fields.height" />
          <field-view :document="document" :field="fields.width" />
          <field-view :document="document" :field="fields.elevation" />
        </div>

        <map-box
          ref="mapBox"
          v-if="document.geometry?.geom"
          :document="document"
          @has-protection-area="hasProtectionArea = true"
          @protection-areas-crossed="crossedAreas = $event"
        />

        <tool-box :document="document" v-if="!$screen.isMobile" />
      </div>

      <div class="column is-9">
        <div class="box is-paddingless">
          <a :href="getOriginalImageUrl(document as Image)">
            <thumbnail class="main-image" :img="document" size="BI" reserve-size />
          </a>
        </div>

        <div v-if="locale!.summary || locale!.description" class="box">
          <markdown-section :document="document" :field="fields.summary" />
          <markdown-section :document="document" :field="fields.description" hide-title />
          <div style="clear: both" />
        </div>

        <protection-areas-notice
          v-if="hasProtectionArea"
          :document-type="document.type"
          :areas="crossedAreas"
          :activities="document.activities"
          :swiss="!crossedAreas.length"
          @show-on-map="mapBox?.showProtectionAreas($event)"
        />

        <routes-box :document="document" hide-buttons />
        <recent-outings-box :document="document" hide-see-all-results-button include-empty-outings />
        <images-box v-if="document" :document="document" />
        <tool-box :document="document" v-if="$screen.isMobile" />
        <search-navigation-box />
        <comments-box :document="document" />
      </div>
      <document-print-license :document="document" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';

import DocumentPrintLicense from './utils/DocumentPrintLicense.vue';
import DocumentViewHeader from './utils/DocumentViewHeader.vue';
import MaskedDocumentVersionInfo from './utils/MaskedDocumentVersionInfo.vue';
import ProtectionAreasNotice from './utils/ProtectionAreasNotice.vue';
import CommentsBox from './utils/boxes/CommentsBox.vue';
import ImagesBox from './utils/boxes/ImagesBox.vue';
import MapBox from './utils/boxes/MapBox.vue';
import RecentOutingsBox from './utils/boxes/RecentOutingsBox.vue';
import RoutesBox from './utils/boxes/RoutesBox.vue';
import SearchNavigationBox from './utils/boxes/SearchNavigationBox.vue';
import ToolBox from './utils/boxes/ToolBox.vue';
import { documentViewProps, useDocumentView } from './utils/document-view';
import ActivitiesField from './utils/field-viewers/ActivitiesField.vue';
import FieldView from './utils/field-viewers/FieldView.vue';
import LabelValue from './utils/field-viewers/LabelValue.vue';
import MarkdownSection from './utils/field-viewers/MarkdownSection.vue';

import type { CrossedArea } from '@/components/map/protection-crossing';
import type { Image as ImageDocument } from '@/js/apis/c2c/schemas';
import { formatExposureTime } from '@/js/exposure-time';
import { getImageUrl, type Image } from '@/js/image-urls';

const props = defineProps(documentViewProps);

const { promise, documentType, fields, document, version, locale } = useDocumentView<ImageDocument>(props);

// the sensitive areas the map found where the document is
const hasProtectionArea = ref(false);
const crossedAreas = ref<CrossedArea[]>([]);
// its map, which shows an area of the notice
const mapBox = useTemplateRef<InstanceType<typeof MapBox>>('mapBox');

const getOriginalImageUrl = getImageUrl;
</script>

<style scoped>
.main-image {
  /* remove the ugly 4px in the bottom */
  display: block;
}
</style>
