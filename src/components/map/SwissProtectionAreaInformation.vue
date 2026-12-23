<template>
  <!-- a protection area of the Swiss federal map, in the sheet of the documents, as those of Biodiv'Sports
       (BiodivInformation.vue) -->
  <document-sheet
    class="map-document-sheet protection-sheet"
    :title="data.properties.label || type"
    @close="$emit('close')"
  >
    <template #icon><fa-icon icon="exclamation-circle" /></template>
    <template #subtitle>
      <span class="area-header">{{ sensitiveAreaHeader($gettext) }}</span>
      <span class="swiss-type">{{ type }}</span>
    </template>
    <div class="area-card">
      <table>
        <tbody>
          <tr v-if="protectionStatus">
            <td v-translate>Protection status</td>
            <td>{{ protectionStatus }}</td>
          </tr>
          <tr v-if="data.properties.schutzzeit">
            <td v-translate>Period of protection</td>
            <td>{{ data.properties.schutzzeit }}</td>
          </tr>
          <tr v-if="dispositions.length">
            <td v-translate>Dispositions</td>
            <td>{{ dispositions }}</td>
          </tr>
          <tr v-if="additionalInformation.length">
            <td v-translate>Additional information</td>
            <td>{{ additionalInformation }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="url" class="area-links">
        <a :href="url" class="external-link" target="_blank" rel="noopener"><span v-translate>Learn more</span></a>
      </p>
    </div>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import { sensitiveAreaHeader } from './biodiv-areas';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { httpUrl } from '@/js/http-url';
import utils from '@/js/utils';

const props = defineProps({
  data: {
    type: Object,
    required: true,
  },
});
defineEmits<{ close: [] }>();

const { $gettext, $language } = useGlobalProperties();

// the texts of the area are in French, German and Italian
const textLang = () => {
  const lang = $language.current;
  return lang && ['fr', 'de', 'it'].includes(lang) ? lang : 'fr';
};

// the messages end with the colon that followed them in the title of the former window
const typeLabel = computed(() => {
  switch (props.data.layerBodId) {
    case 'ch.bafu.wrz-wildruhezonen_portal':
      return $gettext('Protection area:');
    case 'ch.bafu.wrz-jagdbanngebiete_select':
      return $gettext('Fauna protection site:');
    default:
      return $gettext('Sensitive area:');
  }
});
const type = computed(() => typeLabel.value.replace(/\s*:\s*$/, ''));

const dispositions = computed(() => utils.decodeHtmlEntities(props.data.properties[`best_${textLang()}`] ?? '') ?? '');
const additionalInformation = computed(
  () => utils.decodeHtmlEntities(props.data.properties.zusatzinformation ?? '') ?? ''
);
const protectionStatus = computed(
  () => utils.decodeHtmlEntities(props.data.properties[`schutzs_${textLang()}`] ?? '') ?? ''
);

// the page of the canton, when it has one
const url = computed(() => httpUrl(props.data.properties.url_kanton) ?? '');
</script>

<style scoped>
/* a neutral circle rather than the orange one of the documents, as the areas of Biodiv'Sports */
.protection-sheet :deep(.document-sheet-icon) {
  background: var(--c2c-grey-lighter);
  color: var(--c2c-grey-dark);
}

.area-card {
  font-size: 0.9em;
  text-align: left;
}

table td {
  padding: 0.15rem 0.4rem 0.15rem 0;
  vertical-align: top;
}

table td:first-child {
  font-weight: bold;
}

.area-links {
  margin: 0.4rem 0 0;
}
</style>
