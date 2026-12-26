<template>
  <div class="section conditions">
    <html-header :title="title" />
    <h1 class="title is-3 mb-2">
      <fa-icon icon="snowflake" />
      {{ title }}
    </h1>

    <loading-animation v-if="loading && !latest" data-test="loading" />

    <div v-else-if="!latest" class="notification is-danger is-light" role="alert" data-test="error">
      {{ $gettext('The conditions could not be loaded') }}
      <button type="button" class="button is-small ml-2" data-test="retry" @click="load">
        {{ $gettext('Retry') }}
      </button>
    </div>

    <template v-else>
      <p v-if="dateLine" class="date-line" data-test="date">{{ dateLine }}</p>

      <div v-if="missing" class="notification is-warning is-light" role="alert" data-test="partial">
        {{ missing }}
        <button
          type="button"
          class="button is-small ml-2"
          data-test="retry"
          :class="{ 'is-loading': loading }"
          @click="load"
        >
          {{ $gettext('Retry') }}
        </button>
      </div>

      <p v-if="!latest.length" class="notification is-info is-light" data-test="no-bulletin">
        {{ $gettext('No avalanche bulletin right now: the services publish them in season.') }}
      </p>

      <template v-if="rows.length">
        <conditions-controls
          :state="state"
          :countries="countries"
          :has-position="!!position"
          :position-error="positionError"
          :show-sort="!columns.aspects"
          @update="update"
          @position="askPosition"
        />

        <!-- read out when the filters change what is shown -->
        <p class="is-sr-only" aria-live="polite">{{ allCount }}</p>

        <conditions-table
          :sections="sections"
          :columns="columns"
          :sort="state.sort"
          :direction="state.direction"
          :days="state.window"
          :altitude="state.altitude"
          :common-date="date"
          :starred="starred"
          :open-rows="openRows"
          :unclamped="!!state.text.trim()"
          :now="now"
          @sort="onSort"
          @toggle="toggleRow"
          @star="toggleStar"
          @clear="clearFilters"
        />

        <div class="footnotes is-size-7">
          <p v-if="!starred.size">{{ $gettext('Star a massif to keep it at the top of this page.') }}</p>
          <p>{{ $gettext('Only the maximum danger of each bulletin is shown: unfold a region for the rest.') }}</p>
          <p>
            {{
              $gettext(
                'Snow figures are published for France (new snow, depth, snow line) and Switzerland (new snow) only.',
                'lower limit of the snow cover'
              )
            }}
          </p>
          <p v-if="position">
            {{ $gettext('Distances are approximate, as the crow flies. Your position stays in your browser.') }}
          </p>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import ConditionsControls from './ConditionsControls.vue';
import ConditionsTable, { type Section } from './ConditionsTable.vue';
import { useColumns } from './columns';
import {
  buildRows,
  commonDate,
  filterGroups,
  groupRows,
  nearest,
  snowByRegion,
  sortGroups,
  ungrouped,
  type Position,
  type SortKey,
} from './conditions';
import { countryName, longDay } from './conditions-format';
import { isAltitude, queryFromState, sortedBy, stateFromQuery, type ViewState } from './conditions-query';
import { readAltitude, readStars, writeAltitude, writeStars } from './conditions-storage';
import { useConditionsData } from './use-conditions-data';

import { useWeatherStations, weatherStationList } from '@/components/weather-stations/use-weather-stations';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { getPosition } from '@/js/geolocation';
import { uppercaseFirstLetter } from '@/js/vue-plugins/filters';
import { grantedPosition } from '@/views/portals/metaskirando/browser-position';

const { $gettext, $ngettext, $language } = useGlobalProperties();
const route = useRoute();
const router = useRouter();

const title = computed(() => uppercaseFirstLetter($gettext('conditions')));

const { latest, regions, snow, loading, failed, load, refresh } = useConditionsData(() => $language.current);
// the weather stations of the unfolded massifs, asked for once
provide(weatherStationList, useWeatherStations());

// what was not loaded besides the danger
const missing = computed(() => {
  if (failed.value.regions && failed.value.snow) return $gettext('The names and the snow figures could not be loaded');
  if (failed.value.regions) return $gettext('The names of the regions could not be loaded');
  if (failed.value.snow) return $gettext('The snow figures could not be loaded');
  return null;
});

// --- the state of the view, in the URL

const state = shallowRef<ViewState>(stateFromQuery(route.query, readAltitude()));
// the altitude was chosen: written in the URL even when it is the default one
let chosenAltitude = readAltitude() !== undefined || isAltitude(Number(route.query.alt));

function writeQuery() {
  router.replace({ query: queryFromState(state.value, chosenAltitude) });
}

function update(patch: Partial<ViewState>) {
  if (patch.altitude !== undefined) {
    chosenAltitude = true;
    writeAltitude(patch.altitude);
  }
  state.value = { ...state.value, ...patch };
  writeQuery();
}

function onSort(key: SortKey) {
  state.value = sortedBy(state.value, key);
  writeQuery();
}

const clearFilters = () => update({ text: '', country: '', maxDanger: null, minSnow: null, maxKm: null });

// the back button, or a link
watch(
  () => route.query,
  (query) => {
    // not when leaving the page
    if (route.name !== 'conditions') return;
    if (isAltitude(Number(query.alt))) chosenAltitude = true;
    const next = stateFromQuery(query, readAltitude());
    if (JSON.stringify(queryFromState(next, true)) !== JSON.stringify(queryFromState(state.value, true))) {
      state.value = next;
    }
  }
);

// --- the position, never sent nor written in the URL: read when already allowed, else asked by the button

const position = shallowRef<Position | null>(null);
const positionError = ref<string>();

async function askPosition() {
  positionError.value = undefined;
  try {
    const { longitude, latitude } = await getPosition($gettext);
    setPosition([longitude, latitude]);
  } catch (error) {
    // a late failure says nothing once the position is known
    if (!position.value) positionError.value = (error as Error).message;
  }
}

function setPosition(found: Position) {
  position.value = found;
  positionError.value = undefined;
}

// --- the stars

const starred = shallowRef<ReadonlySet<string>>(new Set(readStars()));

function toggleStar(id: string) {
  const next = new Set(starred.value);
  if (!next.delete(id)) next.add(id);
  starred.value = next;
  writeStars([...next]);
}

// --- the time: the bulletins end, and new ones are published, while the page stays open

const now = ref(Date.now());
function tick() {
  now.value = Date.now();
  if (document.visibilityState === 'visible') refresh();
}
let timer: ReturnType<typeof setInterval> | undefined;

onMounted(() => {
  timer = setInterval(tick, 60_000);
  // the timers of a hidden page are slowed down
  document.addEventListener('visibilitychange', tick);
  // the altitude remembered
  writeQuery();
  load();
  grantedPosition().then((granted) => {
    if (granted && !position.value) setPosition(granted);
  });
});

onBeforeUnmount(() => {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', tick);
});

// --- the rows

const snowDays = computed(() => snowByRegion(snow.value ?? []));

const rows = computed(() =>
  buildRows({
    latest: latest.value ?? [],
    regions: regions.value,
    snow: snowDays.value,
    starred: starred.value,
    window: state.value.window,
    altitude: state.value.altitude,
    position: position.value,
    now: now.value,
    countryName: (code) => countryName(code, $language.current),
  })
);

const date = computed(() => commonDate(rows.value));
const dateLine = computed(() => {
  if (!date.value) return null;
  const params = { date: longDay(date.value, $language.current) };
  return rows.value.some((row) => row.day && row.day.date !== date.value)
    ? $gettext('Danger for %{date}, unless the row says otherwise', params)
    : $gettext('Danger for %{date}', params);
});

const countries = computed(() => {
  const names = new Map(rows.value.flatMap((row) => (row.country ? [[row.country, row.countryName]] : [])));
  return [...names].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
});

const columns = useColumns(() => !!position.value);

const allGroups = computed(() => {
  const { sort, direction, grouped } = state.value;
  // the starred regions without a bulletin are only listed with the massifs
  const published = rows.value.filter((row) => row.status !== 'none');
  const groups = groupRows(published, grouped && !ungrouped(sort));
  return sortGroups(filterGroups(groups, state.value), sort, direction);
});

const regionCount = computed(() => allGroups.value.reduce((sum, group) => sum + group.regions.length, 0));
const allCount = computed(() => $ngettext('%{n} region', '%{n} regions', regionCount.value));

// the starred and the nearest regions first, one by one, whatever the filters
const sections = computed<Section[]>(() => {
  const found: Section[] = [];
  const mine = rows.value.filter((row) => starred.value.has(row.id));
  if (mine.length) {
    found.push({
      key: 'starred',
      title: $gettext('My massifs'),
      groups: sortGroups(groupRows(mine, false), state.value.sort, state.value.direction),
    });
  }
  const near = nearest(rows.value, starred.value);
  if (near.length) {
    found.push({ key: 'nearest', title: $gettext('Nearest'), groups: groupRows(near, false) });
  }
  // out of season, only the starred regions are left
  if (latest.value?.length) {
    found.push({ key: 'all', title: $gettext('All regions'), count: allCount.value, groups: allGroups.value });
  }
  return found;
});

const openRows = shallowRef<ReadonlySet<string>>(new Set());

function toggleRow(key: string) {
  const next = new Set(openRows.value);
  if (!next.delete(key)) next.add(key);
  openRows.value = next;
}
</script>

<style scoped>
@import '@/assets/css/media.css';

.date-line {
  margin-bottom: 0.75rem;
}

.footnotes {
  margin-top: 1rem;
  color: var(--app-text-muted);
}

/* the wide tables of the site scroll in their place on phones (App.vue): this one fits, and its header sticks */
.section.conditions :deep(table.conditions-table) {
  display: table;
  overflow: visible;
}

@media screen and (--c2c-mobile) {
  .section.conditions {
    padding-left: 0.4rem !important;
    padding-right: 0.4rem !important;
  }
}
</style>
