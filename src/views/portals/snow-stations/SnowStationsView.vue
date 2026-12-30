<template>
  <div class="section snow-stations">
    <html-header :title="$gettext('Weather stations')" />
    <div class="page-head">
      <h1 class="title is-3" v-translate>Weather stations</h1>
      <router-link :to="{ name: 'snow-stations-images' }" class="button is-small images-link" data-test="images-link">
        <fa-icon icon="image" />
        <span class="ml-1">{{ $gettext('Météo-France charts') }}</span>
      </router-link>
    </div>
    <p class="intro">
      {{
        $gettext('Snow depth, temperature, wind and precipitation measured by the weather stations of the mountains.')
      }}
    </p>

    <!-- with the names of the massifs, which the list is ordered by -->
    <loading-animation v-if="loading || (stations?.length && !namesSettled)" data-test="loading" />

    <div v-else-if="failed" class="notification is-danger is-light" role="alert" data-test="error">
      {{ $gettext('The weather stations are not available for now.') }}
      <button type="button" class="button is-small ml-2" data-test="retry" @click="load">
        {{ $gettext('Retry') }}
      </button>
    </div>

    <p v-else-if="stations && !stations.length" class="notification is-info is-light" role="status" data-test="empty">
      {{ $gettext('No weather station found.') }}
    </p>

    <template v-else-if="stations">
      <p v-if="namesFailed" class="notification is-warning is-light" role="alert" data-test="no-names">
        {{ $gettext('The names of the regions could not be loaded') }}
        <button type="button" class="button is-small ml-2" @click="loadNames">{{ $gettext('Retry') }}</button>
      </p>

      <!-- read out when the filters change what is shown -->
      <p class="is-sr-only" aria-live="polite">{{ count }}</p>

      <weather-station-table
        ref="table"
        :massifs="massifs"
        headings
        :starred="starred"
        :distances="distances"
        :open-massifs="openMassifs"
        :linked-station="linkedStation"
        @star="toggleStar"
        @toggle-massif="toggleMassif"
      >
        <template #filters>
          <form class="filters" role="search" @submit.prevent>
            <input
              class="input is-small search"
              type="search"
              data-test="text-filter"
              :placeholder="$gettext('Station or massif')"
              :aria-label="$gettext('Station or massif')"
              :value="text"
              @input="setQuery({ q: ($event.target as HTMLInputElement).value })"
            />
            <span v-if="countries.length > 1" class="select is-small">
              <select
                data-test="country"
                :aria-label="$gettext('Country')"
                :value="country"
                @change="setQuery({ c: ($event.target as HTMLSelectElement).value })"
              >
                <option value="">{{ $gettext('All countries') }}</option>
                <option v-for="item of countries" :key="item.code" :value="item.code">{{ item.name }}</option>
              </select>
            </span>
            <button
              v-if="located"
              type="button"
              class="button is-small is-rounded"
              :class="{ 'is-primary': mine }"
              :aria-pressed="mine"
              data-test="mine"
              @click="setQuery({ mine: mine ? '' : '1' })"
            >
              <fa-icon icon="star" />
              <span class="ml-1">{{ $gettext('My massifs') }}</span>
            </button>
            <button
              type="button"
              class="button is-small is-rounded"
              :class="{ 'is-primary': withSnow }"
              :aria-pressed="withSnow"
              data-test="snow"
              @click="setQuery({ snow: withSnow ? '' : '1' })"
            >
              <fa-icon icon="snowflake" />
              <span class="ml-1">{{ $gettext('Current snow depth') }}</span>
            </button>
            <button
              type="button"
              class="button is-small is-rounded"
              :class="{ 'is-primary': near, 'is-loading': locating }"
              :aria-pressed="near"
              data-test="near"
              @click="toggleNear"
            >
              <fa-icon icon="location-crosshairs" />
              <span class="ml-1">{{ $gettext('Near me') }}</span>
            </button>
            <span class="count">{{ count }}</span>
            <button
              v-if="massifs.length"
              type="button"
              class="button is-small expand-all"
              data-test="expand-all"
              @click="setQuery({ open: allOpen ? 'none' : 'all' })"
            >
              {{ allOpen ? $gettext('Collapse all') : $gettext('Expand all') }}
            </button>
          </form>
          <p v-if="near" class="note">
            {{ $gettext('The nearest stations. Your position stays in your browser.') }}
          </p>
          <p v-if="positionError" class="note has-text-danger" role="alert">{{ positionError }}</p>
        </template>
      </weather-station-table>

      <div v-if="!shown.length" class="no-row" role="status" data-test="no-match">
        <p v-if="mine && !starred.size">
          {{ $gettext('Star a massif, here or on the conditions page, to find it with this filter.') }}
        </p>
        <p v-else>{{ $gettext('No station matches these filters') }}</p>
        <button type="button" class="button is-small" data-test="clear-filters" @click="clearFilters">
          {{ $gettext('Clear the filters') }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import WeatherStationTable from '@/components/weather-stations/WeatherStationTable.vue';
import { massifsOf, regionHolds } from '@/components/weather-stations/station-table';
import { useWeatherStations } from '@/components/weather-stations/use-weather-stations';
import { isStale, stationOfHash } from '@/components/weather-stations/weather-stations';
import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { getPosition } from '@/js/geolocation';
import { haversine, normalize, type Position } from '@/views/portals/conditions/conditions';
import { countryName } from '@/views/portals/conditions/conditions-format';
import { readStars, writeStars } from '@/views/portals/conditions/conditions-storage';

// how many stations "near me" shows
const NEAREST = 20;

const { $gettext, $ngettext, $language } = useGlobalProperties();
const route = useRoute();
const router = useRouter();

const { stations, failed, loading, load } = useWeatherStations();

// --- the names of the massifs

const names = shallowRef<ReadonlyMap<string, string>>(new Map());
// loaded or failed once: not again for another language, which would take the table away
const namesSettled = ref(false);
const namesFailed = ref(false);

let namesRequest = 0;
async function loadNames() {
  const request = ++namesRequest;
  namesFailed.value = false;
  try {
    const regions = await avalancheBulletins.getRegions($language.current);
    if (request !== namesRequest) return;
    names.value = new Map(regions.map((region) => [region.id, region.name]));
  } catch {
    if (request === namesRequest) namesFailed.value = true;
  }
  if (request === namesRequest) namesSettled.value = true;
}
watch(() => $language.current, loadNames);

onMounted(() => {
  load();
  loadNames();
});

// --- the filters, in the URL but the position

const param = (name: string) => (typeof route.query[name] === 'string' ? (route.query[name] as string) : '');
const text = computed(() => param('q'));
const country = computed(() => param('c'));
const mine = computed(() => param('mine') === '1');
// the stations whose snow depth is the current one
const withSnow = computed(() => param('snow') === '1');

function setQuery(patch: Record<string, string>) {
  // another search shows the massifs it matches, whatever was open before
  if ('q' in patch || 'mine' in patch) patch = { open: '', ...patch };
  const query = { ...route.query, ...patch };
  for (const [key, value] of Object.entries(patch)) if (!value) delete query[key];
  // the hash stays: losing it would be another page for the router, which would scroll to the top
  void router.replace({ query, hash: route.hash });
}

const starred = shallowRef<ReadonlySet<string>>(new Set(readStars()));

function toggleStar(id: string) {
  const next = new Set(starred.value);
  if (!next.delete(id)) next.add(id);
  starred.value = next;
  writeStars([...next]);
}

// --- near me: the distances are computed here, the position is not sent

const position = shallowRef<Position | null>(null);
const near = ref(false);
const locating = ref(false);
const positionError = ref('');

async function toggleNear() {
  positionError.value = '';
  if (near.value) {
    near.value = false;
    setQuery({ open: '' });
    return;
  }
  locating.value = true;
  try {
    const { longitude, latitude } = await getPosition($gettext);
    position.value = [longitude, latitude];
    near.value = true;
    setQuery({ open: '' });
  } catch (error) {
    positionError.value = (error as Error).message;
  } finally {
    locating.value = false;
  }
}

function clearFilters() {
  near.value = false;
  setQuery({ q: '', c: '', mine: '', snow: '' });
}

// --- what is shown

// an API without the regions gives no station one
const located = computed(() => !!stations.value?.some((station) => station.region));
const nameOfCountry = (code: string) => countryName(code, $language.current);

const countries = computed(() =>
  [...new Set((stations.value ?? []).map((station) => station.country ?? ''))]
    .filter(Boolean)
    .map((code) => ({ code, name: nameOfCountry(code) }))
    .sort((a, b) => a.name.localeCompare(b.name))
);

const filtered = computed(() => {
  const search = normalize(text.value.trim());
  return (stations.value ?? []).filter((station) => {
    if (country.value && station.country !== country.value) return false;
    // no massif without the regions: the filter is not offered
    if (mine.value && located.value && !starred.value.has(station.region ?? '')) return false;
    const depth = station.latest?.snow_depth;
    if (withSnow.value && (!depth || isStale(depth.time, station))) return false;
    if (!search) return true;
    const massif = station.region ? names.value.get(station.region) : undefined;
    return normalize(`${station.name} ${massif ?? ''}`).includes(search);
  });
});

const distances = computed(() => {
  if (!near.value || !position.value) return undefined;
  const from = position.value;
  return new Map(filtered.value.map((station) => [station.id, haversine(from, [station.lon, station.lat]) * 1000]));
});

const shown = computed(() => {
  const found = distances.value;
  if (!found) return filtered.value;
  return [...filtered.value].sort((a, b) => found.get(a.id)! - found.get(b.id)!).slice(0, NEAREST);
});

const massifs = computed(() =>
  massifsOf(
    shown.value,
    {
      names: names.value,
      countryName: nameOfCountry,
      otherName: (name) => $gettext('Other (%{country})', { country: name }),
      starred: starred.value,
    },
    { keepOrder: near.value, located: located.value }
  )
);

// --- the massif or the region (#FR-07), or the station (#station=<id>), the page is linked for: its massifs are open,
// the page scrolls to the first, or to the station, whose report is open

const linked = computed(() => route.hash.slice(1));
const linkedStation = computed(() => stationOfHash(route.hash));
const linkedKeys = computed(() => {
  const station = linkedStation.value;
  if (station) {
    return massifs.value.filter(({ stations }) => stations.some(({ id }) => id === station)).map(({ key }) => key);
  }
  return linked.value
    ? massifs.value.filter(({ regionId }) => regionHolds(linked.value, regionId)).map(({ key }) => key)
    : [];
});

// --- the open massifs, in the URL (?open=all, none, or their keys): without it, those searched for, else the starred
// and the linked ones

const openMassifs = computed<ReadonlySet<string>>(() => {
  const open = param('open');
  const keys = massifs.value.map((massif) => massif.key);
  if (open === 'all') return new Set(keys);
  if (open) return new Set(open.split(','));
  if (text.value.trim() || mine.value || near.value) return new Set(keys);
  return new Set(keys.filter((key) => starred.value.has(key) || linkedKeys.value.includes(key)));
});

const allOpen = computed(() => massifs.value.every((massif) => openMassifs.value.has(massif.key)));

function toggleMassif(key: string) {
  const next = new Set(openMassifs.value);
  if (!next.delete(key)) next.add(key);
  setQuery({ open: [...next].join(',') || 'none' });
}

const table = useTemplateRef('table');

// brings an element of the table under its header, which stays in view; only upwards with `upOnly`
function scrollUnderHeader(element: HTMLElement, header: HTMLElement, upOnly = false) {
  // where the header of the table sticks
  const stuck = parseFloat(getComputedStyle(header).top) || 0;
  const offset = element.getBoundingClientRect().top - stuck - (upOnly ? 0 : header.offsetHeight);
  if (!upOnly || offset < 0) window.scrollBy({ top: offset, behavior: 'instant' });
}

// once the table is there: it waits for the stations and the names of the massifs, which order them
const ready = computed(() => !loading.value && !!stations.value?.length && namesSettled.value);
watch(
  [ready, linked],
  async () => {
    if (!ready.value || !linked.value) return;
    await nextTick();
    const element = table.value?.$el as HTMLElement | undefined;
    const header = element?.querySelector('thead');
    const target = linkedStation.value
      ? [...(element?.querySelectorAll<HTMLElement>('tr[data-station]') ?? [])].find(
          (row) => row.dataset.station === linkedStation.value
        )
      : element?.querySelector<HTMLElement>(`tbody[data-massif="${linkedKeys.value[0]}"]`);
    if (header && target) scrollUnderHeader(target, header);
    // the router left the page where the link was
    else window.scrollTo({ top: 0, behavior: 'instant' });
  },
  { immediate: true }
);

// a filter changed from further down the page: back to the top of the table, else the reader is left at its end
watch(
  () => [text.value, country.value, mine.value, withSnow.value, near.value],
  async () => {
    await nextTick();
    const element = table.value?.$el as HTMLElement | undefined;
    const header = element?.querySelector('thead');
    if (element && header) scrollUnderHeader(element, header, true);
  }
);

const count = computed(() => $ngettext('%{n} station', '%{n} stations', shown.value.length));
</script>

<style scoped>
@import '@/assets/css/media.css';

.snow-stations {
  width: 100%;
  max-width: 68rem;
  margin: 0 auto;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-bottom: 0.5rem;

  .title {
    min-width: 0;
    margin: 0;
  }

  .images-link {
    flex: none;
  }
}

.intro {
  margin-bottom: 0.5rem;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.5rem;
  font-weight: normal;
}

.search {
  flex: 1 1 10rem;
  max-width: 18rem;
}

.count {
  margin-left: auto;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.note {
  margin-top: 0.25rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  font-weight: normal;
}

.no-row {
  padding: 1rem;
  text-align: center;
}

@media screen and (--c2c-mobile) {
  .section.snow-stations {
    padding-left: 0.5rem !important;
    padding-right: 0.5rem !important;
  }
}
</style>
