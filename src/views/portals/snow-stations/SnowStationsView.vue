<template>
  <div class="section">
    <html-header :title="$gettext('Automatic snow stations')" />
    <h1 class="title is-1 has-text-centered" v-translate>Automatic snow stations</h1>
    <p class="intro has-text-centered">
      {{
        $gettext(
          'Wind, temperature and snow depth over the last 7 days, measured by the automatic stations of Météo-France.'
        )
      }}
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
        </figure>
      </div>
    </section>
    <p class="source has-text-centered is-size-7">
      {{ $gettext('Source:', 'data') }}
      <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noopener">Météo-France</a>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  seasonChartUrl,
  snowStationRegions,
  snowStations,
  weekChartUrl,
  type SnowStationRegion,
} from './snow-stations';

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
</style>
