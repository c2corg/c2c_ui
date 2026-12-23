<template>
  <!-- the map of the site (C2cMap: layers, slopes, filter on the extent, position...) with the outings as documents,
       and what the sources ask for on top: the legend of their colours and the credit of a track -->
  <div class="partner-outings-map" data-test="map">
    <lazy-map-view
      ref="map"
      :documents="documents"
      overlay-scope="partner-outings"
      snow-overlays
      :highlighted-document="highlightedDocument"
      :initial-extent="initialExtent"
      sync-url
      show-filter-control
      show-center-on-geolocation
      show-recenter-on
      source-dots
      @highlight-document="onHighlight"
      @move="onMove"
    />

    <p v-if="track && trackCredit" class="map-track-credit is-size-7" data-test="track-credit">
      <a v-if="trackLink" :href="trackLink" target="_blank" rel="noopener noreferrer">{{ trackCredit }}</a>
      <template v-else>{{ trackCredit }}</template>
    </p>

    <ul class="map-legend is-size-7" data-test="legend">
      <li v-for="source of sourcesShown" :key="source">
        <span class="legend-dot" :style="{ backgroundColor: sourceColor(source) }" />
        {{ sourceLabel(source) }}
      </li>
      <li v-if="hasApproximate" data-test="legend-approximate">
        <span class="legend-dot is-approximate" />
        {{ $gettext('Approximate location') }}
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, type PropType, useTemplateRef } from 'vue';

import { isApproximate, sourceColor, sourceLabel } from './partner-outings-map';

import type C2cMap from '@/components/map/C2cMap.vue';
import { LazyMapView } from '@/components/map/lazy-map-view';
import { asDocument, type PartnerOuting, type PartnerTrack, trackDocument } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { toLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({
  outings: {
    type: Array as PropType<PartnerOuting[]>,
    default: () => [],
  },
  // the id of the outing under the pointer in the list (or on the map)
  highlightedId: {
    type: String as PropType<string | null>,
    default: null,
  },
  // the extent to open on when the link has none, in EPSG:3857: where the map was before it was hidden
  initialExtent: {
    type: Array as PropType<number[] | null>,
    default: null,
  },
  // the track of the outing `trackOuting`, drawn as the source published it
  track: {
    type: Object as PropType<PartnerTrack | null>,
    default: null,
  },
  trackOuting: {
    type: Object as PropType<PartnerOuting | null>,
    default: null,
  },
});

const emit = defineEmits<{
  highlight: [id: string | null];
  // the extent of the map in EPSG:3857 after each move
  move: [extent: number[]];
  // the centre of the map in longitude, latitude, after the user moved it: the outings of a day are sorted from there
  'center-change': [center: [number, number]];
}>();

const { $gettext } = useGlobalProperties();
const mapComponent = useTemplateRef<InstanceType<typeof C2cMap>>('map');

// the outings, then the track of one: a line of the same outing (same id), under the pointer it is the outing
const documents = computed(() => [
  ...props.outings.map(asDocument),
  ...(props.track?.geometry && props.trackOuting ? [trackDocument(props.trackOuting, props.track)] : []),
]);
const highlightedDocument = computed(
  () => (props.highlightedId && documents.value.find((document) => document.id === props.highlightedId)) || undefined
);

function onHighlight(document: C2cDocument | null) {
  emit('highlight', document?.id ?? null);
}

function onMove(extent: number[], byUser?: boolean) {
  emit('move', extent);
  if (byUser) {
    const [lon, lat] = toLonLat([(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2]);
    emit('center-change', [lon, lat]);
  }
}

// the licence of the sources asks for the credit of a track wherever it shows
const trackCredit = computed(() => {
  const properties = props.track?.properties;
  if (!properties) return null;
  const credit = properties.attribution || properties.author || sourceLabel(properties.source);
  const text = $gettext('Track: {credit}').replace('{credit}', credit);
  // the attribution of the API may already name the licence
  const licence = properties.licence;
  return licence && !credit.includes(licence) ? `${text} (${licence})` : text;
});
const trackLink = computed(() => {
  const url = props.track?.properties?.url;
  return url && /^https?:\/\//i.test(url) ? url : null;
});

const located = computed(() => props.outings.filter((outing) => outing.geometry));
const sourcesShown = computed(() => [...new Set(located.value.map((outing) => outing.source))].sort());
const hasApproximate = computed(() => located.value.some(isApproximate));

defineExpose({ resize: () => mapComponent.value?.resize() });
</script>

<style scoped>
.partner-outings-map {
  position: relative;
  height: 100%;
  min-height: 20rem;
}

.map-legend,
.map-track-credit {
  position: absolute;
  z-index: 2;
  background-color: rgb(255 255 255 / 90%);
  border-radius: 4px;
  padding: 0.25rem 0.5rem;
  color: #363636;
}

/* above the scale and the attribution of the map */
.map-track-credit {
  bottom: 2.5rem;
  right: 0.5rem;
  max-width: 50%;
  margin: 0;
}

.map-legend {
  bottom: 2rem;
  left: 0.5rem;
  list-style: none;
}

.legend-dot {
  display: inline-block;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  vertical-align: middle;
  margin-right: 0.25rem;
  border: 2px solid white;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 40%);
}

/* the place is only roughly known: a smaller, lighter disc, as on the map (map-documents.ts) */
.legend-dot.is-approximate {
  width: 0.6rem;
  height: 0.6rem;
  margin-left: 0.075rem;
  margin-right: 0.325rem;
  background-color: color-mix(in srgb, #555 45%, white);
  border-width: 1px;
}
</style>
