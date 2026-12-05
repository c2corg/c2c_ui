<template>
  <!-- a point of the map tapped on a touch screen: what it is, then its page. Its title is a real link: a long press on
       it opens the menu of the system (open in a new tab, copy, share), which a point drawn on the map can't. As the
       sheet of the panorama (PeakSheet.vue), from the bottom; its own pointers and wheel, not those of the map -->
  <section class="map-sheet" :aria-label="title" @pointerdown.stop @wheel.stop>
    <div class="map-sheet-head">
      <span class="map-sheet-icon" aria-hidden="true">
        <icon-waypoint-type v-if="document.waypoint_type" :waypoint-type="document.waypoint_type" />
        <icon-document v-else :document-type="documentType" />
      </span>
      <div class="map-sheet-title">
        <h2>
          <router-link :to="location" :target="target" class="map-document-sheet-link">
            <document-title :document="document" />
          </router-link>
        </h2>
        <span>{{ typeName }}</span>
      </div>
      <button type="button" class="map-sheet-close" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>
    <dl v-if="facts.length" class="map-sheet-facts">
      <div v-for="fact of facts" :key="fact.label">
        <dt>{{ fact.label }}</dt>
        <dd>{{ fact.value }}</dd>
      </div>
    </dl>
    <div class="map-sheet-buttons">
      <router-link :to="location" :target="target" class="button is-primary">
        {{ $gettext('Open its page') }}
      </router-link>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import './map-sheet.css';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { shortRating } from '@/js/ratings';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{
  document: C2cDocument;
  /** `_blank` when the map opens the documents in a new tab (an embedded map) */
  target?: string;
}>();
defineEmits<{ close: [] }>();

const { $gettext, $documentUtils } = useGlobalProperties();

const documentType = computed(() => $documentUtils.getDocumentType(props.document.type));

const location = computed(() => ({ name: documentType.value, params: { id: props.document.document_id } }));

const title = computed(() => $documentUtils.getDocumentTitle(props.document));

// the type of a waypoint (summit, hut...), else the type of the document (route, outing...)
const typeName = computed(() => {
  const name = props.document.waypoint_type
    ? $gettext(props.document.waypoint_type, 'waypoint_types')
    : $gettext(documentType.value);
  return name.charAt(0).toUpperCase() + name.slice(1);
});

// as the search results: the difficulty, the highest point, the height difference
const facts = computed(() => {
  const document = props.document;
  const rating = document.type === 'r' || document.type === 'o' ? shortRating(document) : '';
  const elevation = document.elevation ?? document.elevation_max;
  return [
    { label: $gettext('ratings'), value: rating },
    { label: $gettext('elevation'), value: elevation ? `${elevation} m` : '' },
    { label: $gettext('height_diff_up'), value: document.height_diff_up ? `${document.height_diff_up} m` : '' },
  ].filter((fact) => fact.value);
});
</script>

<style scoped>
/* the title, a link, in the colour of the links */
.map-document-sheet-link {
  overflow-wrap: anywhere;
}
</style>
