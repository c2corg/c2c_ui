<template>
  <!-- the card of a weather station, in the sheet of the map -->
  <document-sheet class="map-document-sheet weather-station-sheet" :title="current.name" @close="$emit('close')">
    <template #icon><img :src="icon" alt="" /></template>
    <template #subtitle>
      <span>{{ subtitle }}</span>
    </template>

    <!-- several stations under the click, some at the very same place: which one -->
    <div v-if="choices" class="weather-station-choices" role="group" aria-labelledby="weather-station-choices-label">
      <span id="weather-station-choices-label">{{ $gettext('Several stations here:') }}</span>
      <button
        v-for="choice of choices"
        :key="choice.stationId"
        type="button"
        class="button is-small"
        :class="{ 'is-link': choice.stationId === current.stationId }"
        :aria-pressed="choice.stationId === current.stationId"
        @click="chosen = choice.stationId"
      >
        {{ choice.name }}
      </button>
    </div>

    <weather-station-report :station-id="current.stationId" :station="current.station" />
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, type PropType, ref, watch } from 'vue';

import DocumentSheet from '@/components/map/DocumentSheet.vue';
import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';
import type { WeatherStation } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';

type Choice = { stationId: string; name: string; station?: WeatherStation };

const props = defineProps({
  // the image of its icon on the map
  icon: { type: String, required: true },
  stationId: { type: String, required: true },
  name: { type: String, default: '' },
  station: { type: Object as PropType<WeatherStation>, default: undefined },
  // when there are several: all of them, this one included
  choices: { type: Array as PropType<Choice[]>, default: undefined },
});
defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const chosen = ref(props.stationId);
// another click on the map
watch(
  () => [props.stationId, props.choices],
  () => (chosen.value = props.stationId)
);
const current = computed<Choice>(
  () =>
    props.choices?.find(({ stationId }) => stationId === chosen.value) ?? {
      stationId: props.stationId,
      name: props.name,
      station: props.station,
    }
);

const subtitle = computed(() => {
  const elevation = current.value.station?.elevation;
  return [$gettext('Weather station'), typeof elevation === 'number' ? `${elevation}\u00a0m` : null]
    .filter(Boolean)
    .join(' · ');
});
</script>

<style scoped>
.weather-station-choices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.75rem;
  font-size: 0.85rem;
}

/* the icon of the map, whole: no disc behind it */
.weather-station-sheet :deep(.document-sheet-icon) {
  background: none;

  img {
    width: 100%;
    height: 100%;
  }
}
</style>
