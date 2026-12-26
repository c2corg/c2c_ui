<template>
  <div class="section">
    <html-header :title="$gettext('Automatic snow stations')" />
    <h1 class="title is-1 has-text-centered" v-translate>Automatic snow stations</h1>
    <p class="intro has-text-centered">
      {{
        // with the weather stations of the API, the page is not only about the charts of Météo-France
        stations
          ? $gettext('Snow depth, temperature and wind of the mountain weather stations over the last 7 days.')
          : $gettext(
              'Wind, temperature and snow depth over the last 7 days, measured by the automatic stations of Météo-France.'
            )
      }}
    </p>

    <!-- every weather station of the API, not only those with the charts below -->
    <section v-if="stations" class="near-me">
      <h2 class="title is-4">{{ $gettext('Weather stations near you') }}</h2>
      <button type="button" class="button is-small near-me-button" :disabled="locating" @click="findNearby">
        <fa-icon :icon="locating ? 'spinner' : 'location-crosshairs'" :spin="locating" />
        <span>&nbsp;{{ $gettext('Near me') }}</span>
      </button>
      <p v-if="nearbyFailed" role="alert">{{ $gettext('The stations near you could not be loaded.') }}</p>
      <p v-else-if="nearby && !nearby.length" role="status">{{ $gettext('No weather station found.') }}</p>
      <ol v-else-if="nearby" class="nearby">
        <li v-for="station of nearby" :key="station.id" class="box">
          <h3>
            <strong>{{ station.name }}</strong>
          </h3>
          <p class="is-size-7">{{ placeOf(station) }}</p>
          <ul class="is-size-7">
            <li v-for="value of valuesOf(station)" :key="value.label" :class="{ 'is-stale': value.stale }">
              {{ value.label }}: <strong>{{ value.value }}</strong> (<time :datetime="value.time">{{
                value.formattedTime
              }}</time
              >)
              <span v-if="value.stale" class="tag">{{ $gettext('Old value') }}</span>
            </li>
          </ul>
          <!-- each provider has its own credit; the report, once open, gives it -->
          <p v-if="!openCharts.has(`near:${station.id}`)" class="is-size-7 nearby-credit">
            {{ $gettext('Data: %{credit}', { credit: `${station.attribution} (${station.license})` }) }}
          </p>
          <button
            type="button"
            class="button is-small chart-toggle"
            :aria-expanded="openCharts.has(`near:${station.id}`)"
            @click="toggleChart(`near:${station.id}`)"
          >
            {{ openCharts.has(`near:${station.id}`) ? $gettext('Hide the chart') : $gettext('7-day chart') }}
            <span class="is-sr-only">{{ station.name }}</span>
          </button>
          <weather-station-report
            v-if="openCharts.has(`near:${station.id}`)"
            :station-id="station.id"
            :station="station"
          />
        </li>
      </ol>
    </section>
    <p v-else-if="unavailable" class="has-text-centered has-text-grey is-size-7 unavailable" role="status">
      {{ $gettext('The weather stations are not available for now.') }}
    </p>

    <div class="buttons is-centered">
      <button type="button" class="button is-small" @click="toggleAll">
        {{ allOpen ? $gettext('Collapse all') : $gettext('Expand all') }}
      </button>
    </div>
    <section v-for="region of snowStationRegions" :key="region" class="region">
      <h2 class="title is-3">
        <button
          type="button"
          class="region-toggle"
          :aria-expanded="openRegions.has(region)"
          :aria-controls="`snow-stations-${region}`"
          @click="toggle(region)"
        >
          <fa-icon icon="angle-down" :rotation="openRegions.has(region) ? undefined : 270" fixed-width />
          {{ regionLabels[region] }}
          <span class="region-count has-text-grey">({{ stationsOf(region).length }})</span>
        </button>
      </h2>
      <!-- rendered once open: the browser only requests the charts of the open regions -->
      <div v-if="openRegions.has(region)" :id="`snow-stations-${region}`" class="stations">
        <figure v-for="station of stationsOf(region)" :key="station.code" class="station">
          <figcaption>
            <strong>{{ station.massif }}</strong>, {{ station.name }}, {{ station.altitude }}&nbsp;m
            <a :href="seasonChartUrl(station)" target="_blank" rel="noopener" class="season-link">{{
              $gettext('season')
            }}</a>
          </figcaption>
          <p v-if="failed.has(station.code)" class="has-text-grey is-italic" v-translate>Chart unavailable</p>
          <a v-else :href="weekChartUrl(station)" target="_blank" rel="noopener">
            <img
              :src="weekChartUrl(station)"
              :alt="`${station.massif}, ${station.name}`"
              loading="lazy"
              width="540"
              height="600"
              @error="failed.add(station.code)"
            />
          </a>
          <!-- our chart, asked for when opened: not dozens of series at once -->
          <template v-if="weatherStationOf(station)">
            <button
              type="button"
              class="button is-small chart-toggle"
              :aria-expanded="openCharts.has(station.code)"
              @click="toggleChart(station.code)"
            >
              {{ openCharts.has(station.code) ? $gettext('Hide the chart') : $gettext('Interactive chart') }}
              <span class="is-sr-only">{{ station.name }}</span>
            </button>
            <weather-station-report
              v-if="openCharts.has(station.code)"
              :station-id="weatherStationOf(station)!.id"
              :station="weatherStationOf(station)"
              without-gif
            />
          </template>
        </figure>
      </div>
    </section>
    <p class="source has-text-centered is-size-7">
      {{ stations ? $gettext('Source of the images:') : $gettext('Source:', 'data') }}
      <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noopener">Météo-France</a>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  seasonChartUrl,
  snowStationRegions,
  snowStations,
  weatherStationId,
  weekChartUrl,
  type SnowStation,
  type SnowStationRegion,
} from './snow-stations';

import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';
import {
  formatNumber,
  formatSnowDepth,
  formatTemperature,
  formatTime,
  isStale,
} from '@/components/weather-stations/weather-stations';
import c2c from '@/js/apis/c2c';
import type { WeatherStation } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { getPosition } from '@/js/geolocation';
import { notify } from '@/js/toast';

const NEARBY = 10;

const { $gettext, $language } = useGlobalProperties();
const route = useRoute();
const router = useRouter();

// the open regions are those of the query (?open=pyrenees,corsica), read at each change of the URL: a link, back and
// forward open the same ones
const openRegions = computed(() => {
  const open = typeof route.query.open === 'string' ? route.query.open.split(',') : [];
  return new Set(snowStationRegions.filter((region) => open.includes(region)));
});
const failed = reactive(new Set<string>());

const allOpen = computed(() => openRegions.value.size === snowStationRegions.length);

const stationsOf = (region: SnowStationRegion) => snowStations.filter((station) => station.region === region);

// the names of the regions in French, as the names of the massifs and the stations
const regionLabels: Record<SnowStationRegion, string> = {
  'northern-alps': 'Alpes du Nord',
  'southern-alps': 'Alpes du Sud',
  pyrenees: 'Pyrénées',
  'massif-central': 'Massif central',
  'jura-vosges': 'Jura et Vosges',
  corsica: 'Corse',
};

const setOpen = (regions: SnowStationRegion[]) => {
  const open = snowStationRegions.filter((region) => regions.includes(region)).join(',');
  void router.replace({ query: { ...route.query, open: open || undefined } });
};

const toggle = (region: SnowStationRegion) => {
  const open = [...openRegions.value];
  setOpen(openRegions.value.has(region) ? open.filter((other) => other !== region) : [...open, region]);
};

const toggleAll = () => setOpen(allOpen.value ? [] : snowStationRegions);

// --- the weather stations of the API: the page keeps its images alone when they cannot be read ---

// by id
const stations = shallowRef<Map<string, WeatherStation> | null>(null);
const unavailable = ref(false);
const request = new AbortController();
onBeforeUnmount(() => request.abort());

c2c.getWeatherStations({}, request.signal).then(
  ({ data }) => {
    // no station at all while the API harvests none yet; or an answer that is not the one of the API (a page in the place
    // of the route)
    if (!Array.isArray(data.features) || !data.features.length) unavailable.value = true;
    else stations.value = new Map(data.features.map(({ properties }) => [properties.id, properties]));
  },
  () => (unavailable.value = !request.signal.aborted)
);

const weatherStationOf = (station: SnowStation) => stations.value?.get(weatherStationId(station) ?? '');

const openCharts = reactive(new Set<string>());
const toggleChart = (key: string) => {
  if (!openCharts.delete(key)) openCharts.add(key);
};

const locating = ref(false);
const nearby = shallowRef<WeatherStation[] | null>(null);
const nearbyFailed = ref(false);

async function findNearby() {
  locating.value = true;
  nearbyFailed.value = false;
  try {
    const position = await getPosition($gettext).catch((error: Error) => {
      notify(error.message, 'is-warning');
      return null;
    });
    if (!position) return;
    // 3 decimals, about 100 m: enough to sort stations, and no more of the position than needed
    const near = `${position.longitude.toFixed(3)},${position.latitude.toFixed(3)}`;
    const { data } = await new Promise<{ data: { features: { properties: WeatherStation }[] } }>((resolve, reject) =>
      c2c.getWeatherStations({ near, limit: NEARBY }, request.signal).then(resolve, reject)
    );
    nearby.value = data.features.map(({ properties }) => properties);
  } catch {
    nearby.value = null;
    nearbyFailed.value = true;
  } finally {
    locating.value = false;
  }
}

const placeOf = ({ elevation, distance }: WeatherStation) =>
  [
    typeof elevation === 'number' ? `${elevation}\u00a0m` : null,
    typeof distance === 'number'
      ? $gettext('%{distance} km away', {
          distance: formatNumber(distance / 1000, $language.current, distance < 10000 ? 1 : 0),
        })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

// the latest snow depth and temperature, each with its own time
const valuesOf = ({ provider, latest = {} }: WeatherStation) =>
  [
    { key: 'snow_depth', label: $gettext('Snow depth'), format: formatSnowDepth },
    { key: 'temperature', label: $gettext('Temperature'), format: formatTemperature },
  ].flatMap(({ key, label, format }) => {
    const reading = latest[key];
    if (!reading) return [];
    return [
      {
        label,
        value: format(reading.value, $language.current),
        time: reading.time,
        formattedTime: formatTime(reading.time, $language.current),
        stale: isStale(reading.time, provider),
      },
    ];
  });
</script>

<style scoped>
.intro {
  margin-bottom: 1rem;
}

.region {
  margin-bottom: 1rem;
}

.region-toggle {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.region-count {
  font-size: 1rem;
  font-weight: normal;
}

.stations {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 1rem;
}

.station img {
  display: block;
  width: 100%;
  height: auto;
}

.season-link {
  margin-left: 0.5rem;
  font-size: 0.875rem;
}

.source {
  margin-top: 2rem;
}

.near-me {
  margin-bottom: 1.5rem;
  text-align: center;

  .title {
    margin-bottom: 0.75rem;
  }
}

.nearby {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  align-items: start;
  gap: 1rem;
  margin-top: 1rem;
  text-align: left;

  > li {
    margin: 0;
  }

  .is-stale {
    color: var(--app-text-muted);
  }

  .is-stale strong {
    color: inherit;
    font-weight: normal;
  }
}

.unavailable {
  margin-bottom: 1rem;
}

.chart-toggle {
  margin: 0.5rem 0;
}
</style>
