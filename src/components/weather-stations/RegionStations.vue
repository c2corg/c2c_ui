<template>
  <!-- the weather stations of the massif of an avalanche bulletin: a few of them, and the way to the page of all -->
  <section v-if="stationList && stationsShown" data-test="stations">
    <slot name="title">
      <h3 class="title is-6 mb-2">{{ $gettext('Weather stations') }}</h3>
    </slot>
    <loading-animation v-if="stationList.loading.value" small />
    <p v-else-if="stationList.failed.value" role="alert">
      {{ $gettext('The weather stations are not available for now.') }}
      <button type="button" class="button is-small ml-2" @click="stationList.load">
        {{ $gettext('Retry') }}
      </button>
    </p>
    <template v-else-if="massifs.length">
      <weather-station-table :massifs="massifs" station-links />
      <div class="buttons mt-2">
        <button
          v-if="hiddenStations"
          type="button"
          class="button is-small"
          data-test="more-stations"
          @click="allStations = true"
        >
          {{ $gettext('Show more') }} ({{ hiddenStations }})
        </button>
        <router-link :to="{ name: 'snow-stations', hash: `#${regionId}` }" class="button is-small" data-test="all">
          <span class="mr-1">{{ $gettext('All') }}</span>
          <fa-icon icon="arrow-right" />
        </router-link>
      </div>
    </template>
    <p v-else-if="stationList.stations.value" class="muted">
      {{ $gettext('No weather station in this massif.') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue';

import WeatherStationTable from './WeatherStationTable.vue';
import { massifsOf, regionHolds, type ListedStation } from './station-table';
import { weatherStationList } from './use-weather-stations';
import { isStale } from './weather-stations';

const props = defineProps({
  regionId: {
    type: String,
    required: true,
  },
  now: {
    type: Number,
    required: true,
  },
});

// the list of all the stations, provided by the page, asked for when first shown
const stationList = inject(weatherStationList, undefined);
onMounted(() => stationList?.load());

// an API without the regions of the stations: nothing to show for a massif
const stationsShown = computed(() => {
  const stations = stationList?.stations.value;
  return !stations?.length || stations.some((station) => station.region);
});

// the bulletin is what matters here: a few stations only until asked, those with a current snow depth first
const STATIONS_SHOWN = 5;
const allStations = ref(false);
watch(
  () => props.regionId,
  () => (allStations.value = false)
);

const massifStations = computed(() =>
  (stationList?.stations.value ?? []).filter((station) => regionHolds(props.regionId, station.region))
);

const hiddenStations = computed(() =>
  allStations.value ? 0 : Math.max(0, massifStations.value.length - STATIONS_SHOWN)
);

const massifs = computed(() => {
  let found = massifStations.value;
  if (!found.length) return [];
  if (hiddenStations.value) {
    const rank = (station: ListedStation) => {
      const depth = station.latest?.snow_depth;
      return !depth ? 2 : isStale(depth.time, station, props.now) ? 1 : 0;
    };
    found = [...found]
      .sort((a, b) => rank(a) - rank(b) || (b.elevation ?? -Infinity) - (a.elevation ?? -Infinity))
      .slice(0, STATIONS_SHOWN);
  }
  // one table without heading: the stations of the micro-regions of the region together
  return massifsOf(
    found.map((station) => ({ ...station, region: props.regionId })),
    { names: new Map(), countryName: (code) => code, otherName: (name) => name, starred: new Set() }
  );
});
</script>

<style scoped>
.muted {
  color: var(--app-text-muted);
}
</style>
