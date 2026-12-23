<template>
  <!-- the card of a protection area of the Swiss federal map, in a popup of the map as those of the stations -->
  <icon-popup class="protection-card" closable @close="$emit('close')">
    <template #header>{{ sensitiveAreaHeader($gettext) }}</template>
    <div class="area-card">
      <p class="swiss-type">{{ type }}</p>
      <p class="area-title">{{ data.properties.label }}</p>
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
  </icon-popup>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { sensitiveAreaHeader } from './biodiv-areas';

import IconPopup from '@/components/yeti/maplibre/popups/IconPopup.vue';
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
.area-card {
  width: 300px;
  max-width: 100%;
  font-size: 0.9em;
  text-align: left;
  user-select: text;
}

.swiss-type {
  margin-bottom: 0;
}

.area-title {
  margin-bottom: 0.4rem;
  font-weight: bold;
  font-size: 1.05em;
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
