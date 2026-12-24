<template>
  <!-- the card of a weather station, in the sheet of the map -->
  <document-sheet class="map-document-sheet weather-station-sheet" :title="name" @close="$emit('close')">
    <template #icon><img :src="icon" alt="" /></template>
    <template #subtitle>
      <span>{{ subtitle }}</span>
    </template>

    <weather-station-report :station-id="stationId" :station="station" />
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import DocumentSheet from '@/components/map/DocumentSheet.vue';
import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';
import type { WeatherStation } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  // the image of its icon on the map
  icon: { type: String, required: true },
  stationId: { type: String, required: true },
  name: { type: String, default: '' },
  station: { type: Object as PropType<WeatherStation>, default: undefined },
});
defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const subtitle = computed(() => {
  const elevation = props.station?.elevation;
  return [$gettext('Weather station'), typeof elevation === 'number' ? `${elevation}\u00a0m` : null]
    .filter(Boolean)
    .join(' · ');
});
</script>

<style scoped>
/* the icon of the map, whole: no disc behind it */
.weather-station-sheet :deep(.document-sheet-icon) {
  background: none;

  img {
    width: 100%;
    height: 100%;
  }
}
</style>
