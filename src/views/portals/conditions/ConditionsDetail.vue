<template>
  <div class="conditions-detail">
    <!-- a group: the region first -->
    <div v-if="group.regions.length > 1" class="region-choice">
      <p class="is-size-7 mb-1">
        {{ $gettext('These regions share their bulletin. Choose one for its figures, bulletin and outings.') }}
      </p>
      <ul class="regions">
        <li v-for="region of group.regions" :key="region.id" class="region">
          <star-button :starred="starred.has(region.id)" :name="region.name" @click="emit('star', region.id)" />
          <button
            type="button"
            class="button is-small choice"
            :class="{ 'is-primary': region.id === chosenId }"
            :aria-pressed="region.id === chosenId"
            :data-region="region.id"
            @click="chosenId = region.id"
          >
            {{ region.name }}
          </button>
        </li>
      </ul>
    </div>

    <div v-if="row" :key="row.id" class="detail-columns">
      <div class="detail-facts">
        <dl class="facts">
          <template v-if="row.day?.danger.trend">
            <dt>{{ $gettext('Trend after %{date}', { date: shortDay(row.day.date, $language.current) }) }}</dt>
            <dd>{{ trendLabel($gettext, row.day.danger.trend) }}</dd>
          </template>
          <template v-if="row.day?.danger.problems.length">
            <dt>{{ $gettext('Problems') }}</dt>
            <dd>{{ row.day.danger.problems.map((problem) => problemLabel($gettext, problem)).join(', ') }}</dd>
          </template>
          <template v-if="row.day?.danger.aspects.length">
            <dt>{{ $gettext('Aspects') }}</dt>
            <dd>{{ row.day.danger.aspects.join(', ') }}</dd>
          </template>

          <dt>{{ $gettext('New snow') }}</dt>
          <dd data-test="new-snow">
            <template v-if="row.newSnow">
              <strong>{{ range(row.newSnow.min, row.newSnow.max) }} cm</strong>
              {{
                $gettext('at %{elevation}, from %{from} to %{to}', {
                  elevation: `${row.newSnow.elevations.join(' / ')} m`,
                  from: shortDay(row.newSnow.from, $language.current),
                  to: shortDay(row.newSnow.to, $language.current),
                })
              }}
              <span v-if="row.newSnow.covered < row.newSnow.window" class="muted">
                ({{
                  $ngettext('%{covered} of %{n} day', '%{covered} of %{n} days', row.newSnow.window, {
                    covered: row.newSnow.covered,
                  })
                }})
              </span>
            </template>
            <span v-else class="muted">{{ $gettext('Not provided') }}</span>
          </dd>

          <dt>{{ $gettext('Snow depth') }}</dt>
          <dd data-test="depth">
            <template v-if="row.depth">
              {{ shortDay(row.depth.date, $language.current) }}:
              <span v-for="side of depthSides" :key="side.label" class="side">
                {{ side.label }} <strong>{{ side.text }}</strong>
              </span>
            </template>
            <span v-else class="muted">{{ $gettext('Not provided') }}</span>
          </dd>

          <dt>{{ $gettext('Snow line', 'lower limit of the snow cover') }}</dt>
          <dd data-test="snow-line">
            <template v-if="row.line">
              {{ shortDay(row.line.date, $language.current) }}:
              <span class="side">
                {{ $gettext('north side') }}
                <strong>{{ meters(row.line.north) }}</strong>
              </span>
              <span class="side">
                {{ $gettext('south side') }}
                <strong>{{ meters(row.line.south) }}</strong>
              </span>
            </template>
            <span v-else class="muted">{{ $gettext('Not provided') }}</span>
          </dd>

          <template v-if="row.distance">
            <dt>{{ $gettext('Distance') }}</dt>
            <dd>{{ $gettext('about %{km} km, as the crow flies', { km: Math.round(row.distance.km) }) }}</dd>
          </template>
        </dl>
        <p class="is-size-7 mb-3"><bulletin-link :row="row" /></p>
        <recent-outings :region-id="row.id" />
      </div>

      <div class="detail-bulletin">
        <bulletin-detail :selected="selected!" :bulletins="bulletins" :failed="failed" :now="now" embedded />
        <button v-if="failed" type="button" class="button is-small" @click="fetchBulletins">
          {{ $gettext('Retry') }}
        </button>

        <section v-if="stationList && stationsShown" class="stations" data-test="stations">
          <h3 class="title is-6 mb-2">{{ $gettext('Weather stations') }}</h3>
          <p v-if="stationList.loading.value" role="status">
            <fa-icon icon="spinner" spin /> {{ $gettext('Loading...') }}
          </p>
          <p v-else-if="stationList.failed.value" role="alert">
            {{ $gettext('The weather stations are not available for now.') }}
            <button type="button" class="button is-small ml-2" @click="stationList.load">
              {{ $gettext('Retry') }}
            </button>
          </p>
          <weather-station-table v-else-if="massifs.length" :massifs="massifs" />
          <p v-else-if="stationList.stations.value" class="muted">
            {{ $gettext('No weather station in this massif.') }}
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch, type PropType } from 'vue';

import BulletinLink from './BulletinLink.vue';
import RecentOutings from './RecentOutings.vue';
import StarButton from './StarButton.vue';
import type { Group } from './conditions';
import { range, shortDay, trendLabel } from './conditions-format';

import WeatherStationTable from '@/components/weather-stations/WeatherStationTable.vue';
import { massifsOf, regionHolds } from '@/components/weather-stations/station-table';
import { weatherStationList } from '@/components/weather-stations/use-weather-stations';
import BulletinDetail from '@/components/yeti/BulletinDetail.vue';
import { problemLabel } from '@/components/yeti/avalanche-bulletin';
import type { SelectedBulletin } from '@/components/yeti/yetix-types';
import avalancheBulletins, { type AvalancheBulletin } from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  group: {
    type: Object as PropType<Group>,
    required: true,
  },
  starred: {
    type: Object as PropType<ReadonlySet<string>>,
    required: true,
  },
  now: {
    type: Number,
    required: true,
  },
});

const emit = defineEmits<{ star: [id: string] }>();

const { $gettext, $language } = useGlobalProperties();

const chosenId = ref<string | null>(props.group.regions.length === 1 ? props.group.regions[0].id : null);
// a region left alone by a new publication needs no choice
const row = computed(() => {
  const { regions } = props.group;
  return regions.length === 1 ? regions[0] : (regions.find((region) => region.id === chosenId.value) ?? null);
});
const selected = computed<SelectedBulletin | null>(() =>
  row.value ? { regionId: row.value.id, name: row.value.name } : null
);

// --- the weather stations of the massif: the list of all of them, asked for when a row is first unfolded

const stationList = inject(weatherStationList, undefined);
onMounted(() => stationList?.load());

// an API without the regions of the stations: nothing to show for a massif
const stationsShown = computed(() => {
  const stations = stationList?.stations.value;
  return !stations?.length || stations.some((station) => station.region);
});

const massifs = computed(() => {
  const id = row.value?.id;
  const found = (stationList?.stations.value ?? []).filter((station) => id && regionHolds(id, station.region));
  if (!found.length) return [];
  // one table without heading: the stations of the micro-regions of the region together
  return massifsOf(
    found.map((station) => ({ ...station, region: id })),
    { names: new Map(), countryName: (code) => code, otherName: (name) => name, starred: new Set() }
  );
});

const meters = (value: number | null) => (value === null ? $gettext('Not provided') : `${value} m`);

// each side of the depth, with the altitude it is for
const depthSides = computed(() =>
  (['north', 'south'] as const).map((side) => {
    const level = row.value?.depth?.[side];
    return {
      label: side === 'north' ? $gettext('north side') : $gettext('south side'),
      text: level
        ? $gettext('%{depth} cm at %{elevation} m', { depth: level.value, elevation: level.elevation })
        : $gettext('Not provided'),
    };
  })
);

// --- the bulletin of the day of the row, not the latest one: the one of the danger shown, even once it is over

const bulletins = shallowRef<AvalancheBulletin[] | null>(null);
const failed = ref(false);
let aborter = new AbortController();
onBeforeUnmount(() => aborter.abort());

async function fetchBulletins() {
  aborter.abort();
  aborter = new AbortController();
  const { signal } = aborter;
  failed.value = false;
  const region = row.value;
  // without a latest danger, there is no day to ask for. The former bulletin goes at once: it could contradict the
  // danger now shown on the row
  bulletins.value = region && !region.day ? [] : null;
  if (!region?.day) return;
  try {
    const answer = await avalancheBulletins.getBulletins(region.id, region.day.date, $language.current, signal);
    if (!signal.aborted) bulletins.value = answer;
  } catch {
    if (!signal.aborted) failed.value = true;
  }
}

// one source each: the row is another object each time the figures or the time change, with the same bulletin
watch(
  [
    () => row.value?.id,
    () => row.value?.day?.date,
    // a bulletin published again for the same day
    () => JSON.stringify(row.value?.day?.danger),
    () => $language.current,
  ],
  fetchBulletins,
  { immediate: true }
);
</script>

<style scoped>
.conditions-detail {
  padding: 0.25rem 0 0.75rem;
  font-weight: normal;
}

.regions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  margin-bottom: 0.75rem;
}

.region {
  display: flex;
  align-items: center;
}

.choice {
  height: auto;
  white-space: normal;
  text-align: left;
}

.detail-columns {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1rem 2rem;
}

.detail-facts {
  flex: 1 1 18rem;
  min-width: 0;
}

.detail-bulletin {
  flex: 3 1 26rem;
  max-width: 48rem;
  min-width: 0;
}

.facts {
  display: grid;
  grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
  gap: 0.25rem 0.75rem;
  margin-bottom: 0.75rem;
}

dt {
  font-weight: bold;
}

.side {
  display: block;
}

.stations {
  margin-top: 1rem;
}

.muted {
  color: var(--app-text-muted);
}
</style>
