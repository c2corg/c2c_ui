<template>
  <!-- what a weather station says: its latest values, each with its own time, the chart of the last 7 days, whose it is.
       In the sheet of the map (WeatherStationSheet.vue) and on the page of the snow stations -->
  <div class="weather-station-report">
    <p v-if="shown?.kind === 'manual'" class="weather-station-note">
      {{ $gettext('Read by an observer, once or twice a day.') }}
    </p>

    <dl v-if="readings.length" class="weather-station-readings">
      <div v-for="item of readings" :key="item.key" :data-test="`reading-${item.key}`">
        <dt>{{ item.label }}</dt>
        <dd v-if="item.time" :class="{ 'is-stale': item.stale }">
          <strong>{{ item.value }}</strong>
          <time :datetime="item.time">{{ item.formattedTime }}</time>
          <span v-if="item.stale" class="tag">{{ $gettext('Old value') }}</span>
        </dd>
        <dd v-else class="is-stale">{{ $gettext('No recent value') }}</dd>
      </div>
    </dl>

    <loading-animation v-if="loading" small />
    <div v-else-if="failed" role="alert">
      <p>{{ $gettext('The observations of this station could not be loaded.') }}</p>
      <button type="button" class="button is-small" @click="load">{{ $gettext('Retry') }}</button>
    </div>
    <p v-else-if="isEmpty" role="status">{{ $gettext('No observation over the last 7 days.') }}</p>
    <weather-chart
      v-else-if="observations"
      :times="observations.times"
      :snow-depth="observations.series.snow_depth"
      :temperature="observations.series.temperature"
      :wind-speed="observations.series.wind_speed"
      :wind-gust="observations.series.wind_gust"
      :wind-direction="observations.series.wind_direction"
      :manual="observations.station.kind === 'manual'"
      :sensors="observations.station.sensors"
    />

    <p v-if="shown" class="weather-station-credit">
      <span>
        <translated-parts :message="$gettext('Data: %{credit}')">
          <template #credit><station-credit :station="shown" /></template>
        </translated-parts>
      </span>
      <a v-if="metadataUrl" :href="metadataUrl" target="_blank" rel="noopener">{{ $gettext('About this station') }}</a>
      <template v-if="gif">
        <a :href="weekChartUrl(gif)" target="_blank" rel="noopener">{{ $gettext('Météo-France chart') }}</a>
        <a :href="seasonChartUrl(gif)" target="_blank" rel="noopener">{{
          $gettext('Météo-France chart of the season')
        }}</a>
      </template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import StationCredit from './StationCredit.vue';
import WeatherChart from './WeatherChart.vue';
import {
  compassLabels,
  formatPrecipitation,
  formatSnowChange,
  formatSnowDepth,
  formatTemperature,
  formatTime,
  formatWindSpeed,
  isStale,
  precipitationTime,
  windFrom,
} from './weather-stations';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import c2c from '@/js/apis/c2c';
import type { WeatherObservations, WeatherReading, WeatherStation } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { httpUrl } from '@/js/http-url';
import { gifStationOf, seasonChartUrl, weekChartUrl } from '@/views/portals/snow-stations/snow-stations';

const props = defineProps<{
  stationId: string;
  /** The station as the list of stations gave it: shown until the observations come, and if they do not */
  station?: WeatherStation;
}>();

const { $gettext, $language } = useGlobalProperties();

const observations = shallowRef<WeatherObservations | null>(null);
const loading = ref(false);
const failed = ref(false);
let request: AbortController | undefined;

function load() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  observations.value = null;
  failed.value = false;
  loading.value = true;
  c2c.getWeatherObservations(props.stationId, 7, controller.signal).then(
    ({ data }) => {
      if (controller.signal.aborted) return;
      // an answer that is not the one of the API (a page in the place of the route)
      failed.value = !Array.isArray(data.times);
      observations.value = failed.value ? null : data;
      loading.value = false;
    },
    () => {
      if (controller.signal.aborted) return;
      failed.value = true;
      loading.value = false;
    }
  );
}
watch(() => props.stationId, load, { immediate: true });
onBeforeUnmount(() => request?.abort());

// the station as it is now once the observations come: the list of the map is read once, and grows old
const shown = computed(() => observations.value?.station ?? props.station);
const isEmpty = computed(() => !!observations.value && !observations.value.times.length);
const metadataUrl = computed(() => httpUrl(shown.value?.metadata_url));
const gif = computed(() => gifStationOf(props.stationId));

type Item = {
  key: string;
  label: string;
  value?: string;
  time?: string;
  formattedTime?: string;
  stale?: boolean;
};

// the latest values of what the station measures, each with its own time: a snow sensor may stop long before the others
const readings = computed(() => {
  const station = shown.value;
  if (!station) return [];
  const latest = station.latest ?? {};
  const language = $language.current;
  const item = (key: string, sensor: string, label: string, format: (reading: WeatherReading) => string): Item[] => {
    const reading = latest[key];
    if (!reading) return station.sensors.includes(sensor) ? [{ key, label }] : [];
    return [
      {
        key,
        label,
        value: format(reading),
        time: reading.time,
        formattedTime: formatTime(reading.time, language),
        stale: isStale(reading.time, station),
      },
    ];
  };
  // how the depth changed, dated as the depth it is counted from
  const change = (key: string, label: string, value: number | null | undefined): Item[] => {
    const depth = latest.snow_depth;
    if (!depth || typeof value !== 'number') return [];
    return [
      {
        key,
        label,
        value: formatSnowChange(value, language),
        time: depth.time,
        formattedTime: formatTime(depth.time, language),
        stale: isStale(depth.time, station),
      },
    ];
  };
  // the sum of 24 hours, which an older API does not give
  const precipitation = (): Item[] => {
    const value = station.precipitation_24h;
    const time = precipitationTime(station);
    const label = $gettext('Precipitation, 24 h');
    if (typeof value !== 'number' || !time) {
      return value === null && station.sensors.includes('precipitation') ? [{ key: 'precipitation', label }] : [];
    }
    return [
      {
        key: 'precipitation',
        label,
        value: formatPrecipitation(value, language),
        time,
        formattedTime: formatTime(time, language),
        stale: isStale(time, station),
      },
    ];
  };
  return [
    ...item('snow_depth', 'snow_depth', $gettext('Snow depth'), ({ value }) => formatSnowDepth(value, language)),
    ...change('snow_change_24h', $gettext('Snow change, 24 h'), station.snow_depth_change_24h),
    ...change('snow_change', $gettext('Snow change, 7 days'), station.snow_depth_change_7d),
    ...item('temperature', 'temperature', $gettext('Temperature'), ({ value }) => formatTemperature(value, language)),
    ...item('wind_speed', 'wind', $gettext('Wind'), ({ value, time }) => {
      const speed = formatWindSpeed(value, language);
      const direction = latest.wind_direction;
      // the direction of the same measure only
      const from = windFrom(value, direction?.time === time ? direction.value : null);
      return from === null ? speed : `${speed} ${compassLabels($gettext)[from]}`;
    }),
    // no row for gusts the station does not give
    ...(latest.wind_gust
      ? item('wind_gust', 'wind', $gettext('Gusts'), ({ value }) => formatWindSpeed(value, language))
      : []),
    ...precipitation(),
  ];
});
</script>

<style scoped>
.weather-station-report {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.weather-station-note {
  font-size: 0.85rem;
}

.weather-station-readings {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  gap: 0.5rem;
  margin: 0;

  > div {
    padding: 0.4rem 0.6rem;
    border: 1px solid var(--app-border);
    border-radius: 8px;
  }

  dt {
    font-size: 0.75rem;
  }

  dd {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin: 0;
  }

  strong {
    color: inherit;
    font-size: 1.1rem;
  }

  time,
  .tag {
    font-size: 0.75rem;
  }

  /* not the current value */
  .is-stale,
  .is-stale strong {
    color: var(--app-text-muted);
    font-weight: normal;
  }
}

.weather-station-credit {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem 0.9rem;
  font-size: 0.8rem;
}
</style>
