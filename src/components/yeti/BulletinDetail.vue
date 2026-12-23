<template>
  <div class="yeti-subpanel bulletin-detail" :class="{ 'is-compact': compact }">
    <template v-if="!embedded">
      <sub-panel-title><span v-translate>Avalanche bulletin</span></sub-panel-title>

      <div class="is-flex is-justify-content-space-between is-align-items-baseline">
        <p class="title is-5 mb-2">{{ regionName }}</p>
        <button class="delete" :aria-label="$gettext('Close')" @click="close"></button>
      </div>
    </template>

    <p v-if="loading" class="py-3">
      <fa-icon icon="spinner" spin />
      <span class="ml-2" v-translate>Loading the bulletin</span>
    </p>
    <p v-else-if="failed" class="py-3 has-text-danger" v-translate>The bulletin could not be loaded</p>
    <p v-else-if="!bulletin" class="py-3" v-translate>No avalanche bulletin right now</p>

    <template v-else>
      <p class="is-size-7 mb-3">
        <span><strong v-translate>Validity date:</strong> {{ formatDate(bulletin.validTime?.endTime) }}</span>
        <strong v-if="expired" class="is-block has-text-danger">
          <fa-icon icon="exclamation-circle" />
          <span v-translate>Validity date expired</span>
        </strong>
      </p>

      <p v-if="meteoFrance.headline" class="has-text-weight-bold mb-2">{{ meteoFrance.headline }}</p>
      <p v-if="bulletin.highlights" class="has-text-weight-bold mb-2 text">{{ plainText(bulletin.highlights) }}</p>

      <div class="is-flex is-justify-content-space-around is-align-items-center mb-2">
        <danger-level v-if="danger.low" :danger="danger" />
        <input-orientation v-if="aspects.length" disabled :model-value="aspects" />
      </div>
      <p v-if="aspects.length" class="is-size-7 has-text-centered mb-2" v-translate>Most dangerous aspects</p>
      <p v-if="meteoFrance.dangerComment" class="mb-2">{{ meteoFrance.dangerComment }}</p>

      <ul v-if="problems.length" class="problems mb-2">
        <li v-for="(problem, i) of problems" :key="i" class="problem">
          <div class="is-flex is-align-items-center">
            <problem-icon :type="problem.problemType" :size="40" class="problem-icon" />
            <span class="tag is-warning is-light problem-name">{{ problemName(problem.problemType) }}</span>
            <!-- where: on the next line when the name is long, rather than wider than a narrow column -->
            <span class="problem-where">
              <span class="is-size-7">
                {{ elevationText(problem.elevation) }}
                <template v-if="problem.validTimePeriod === 'earlier'">({{ $gettext('morning') }})</template>
                <template v-if="problem.validTimePeriod === 'later'">({{ $gettext('afternoon') }})</template>
              </span>
              <input-orientation
                v-if="problem.aspects?.length"
                disabled
                :model-value="problem.aspects"
                :size="44"
                class="problem-aspects"
              />
            </span>
          </div>
          <!-- SLF gives the same comment to the problems of a group -->
          <p
            v-if="!compact && problem.comment && problem.comment !== problems[i - 1]?.comment"
            class="text is-size-7 mt-1"
          >
            {{ plainText(problem.comment) }}
          </p>
        </li>
      </ul>

      <!-- the digest of a narrow column: the rest of the bulletin on demand -->
      <button v-if="compact" type="button" class="button is-small is-fullwidth mt-2" @click="emit('more')">
        <fa-icon icon="expand" />
        <span class="ml-1" v-translate>More details</span>
      </button>
      <template v-else>
        <dl class="mb-3">
          <template v-if="meteoFrance.naturalAvalanches">
            <dt v-translate>Natural avalanches</dt>
            <dd>{{ meteoFrance.naturalAvalanches }}</dd>
          </template>
          <template v-if="meteoFrance.triggeredAvalanches">
            <dt v-translate>Triggered avalanches</dt>
            <dd>{{ meteoFrance.triggeredAvalanches }}</dd>
          </template>
        </dl>

        <details v-if="bulletin.avalancheActivity" open>
          <summary v-translate>Snowpack stability</summary>
          <p v-if="bulletin.avalancheActivity.highlights" class="has-text-weight-bold">
            {{ plainText(bulletin.avalancheActivity.highlights) }}
          </p>
          <p class="text">{{ plainText(bulletin.avalancheActivity.comment) }}</p>
        </details>

        <!-- the snow depth and the fresh snow of Météo-France, drawn from their figures, side by side when it fits -->
        <div v-if="snowCover?.levels?.length || snowLimits || newSnowDays.length" class="snow-charts mt-3">
          <snow-cover-chart v-if="snowCover?.levels?.length" :snow-cover="snowCover" />
          <!-- no depth to draw: the limits of the continuous snow cover alone, as text -->
          <p v-else-if="snowLimits" class="is-size-7">{{ snowLimits }}</p>
          <new-snow-chart v-if="newSnowDays.length" :new-snow="meteoFrance.newSnow!" :published="published" />
        </div>

        <details v-if="bulletin.snowpackStructure">
          <summary v-translate>Snow quality and snow cover</summary>
          <p class="text">{{ plainText(bulletin.snowpackStructure.comment) }}</p>
        </details>

        <details v-if="bulletin.weatherForecast || bulletin.weatherReview || forecasts.length">
          <summary v-translate>Weather</summary>
          <p v-if="bulletin.weatherForecast" class="text">{{ plainText(bulletin.weatherForecast.comment) }}</p>
          <p v-if="bulletin.weatherReview" class="text">
            <strong v-translate>Past days</strong><br />{{ plainText(bulletin.weatherReview.comment) }}
          </p>
          <div v-if="forecasts.length" class="table-container mt-2">
            <table class="table is-narrow is-size-7">
              <thead>
                <tr>
                  <th></th>
                  <th v-for="(elevation, i) of windElevations" :key="i">
                    <span v-translate>Wind</span> {{ elevation ? `${elevation} m` : '' }}
                  </th>
                  <th v-translate>0 °C isotherm</th>
                  <th v-translate>Rain-snow limit</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="forecast of forecasts" :key="forecast.time">
                  <td>{{ formatDate(forecast.time, 'ddd HH:mm') }}</td>
                  <td v-for="(wind, i) of forecast.wind" :key="i">
                    <template v-if="wind.speed !== undefined">{{ wind.direction }} {{ wind.speed }} km/h</template>
                  </td>
                  <td>{{ meters(forecast.freezingLevel) }}</td>
                  <td>{{ meters(forecast.rainSnowLimit) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>

        <details v-if="tendency" open>
          <summary>
            <span v-translate>Trend</span>
            <fa-icon v-if="tendencyIcon" :icon="tendencyIcon" class="ml-2" />
          </summary>
          <p v-if="tendency.highlights" class="has-text-weight-bold">{{ plainText(tendency.highlights) }}</p>
          <p v-if="tendency.comment" class="text">{{ plainText(tendency.comment) }}</p>
        </details>
      </template>

      <p class="is-size-7 mt-3 bulletin-source">
        <strong>©{{ bulletin.source?.provider?.name }}</strong>
        <span v-if="bulletin.publicationTime">, {{ formatDate(bulletin.publicationTime) }}</span>
        <br />
        <!-- embedded: the page has its own link -->
        <a v-if="officialUrl && !embedded" :href="officialUrl" target="_blank" rel="noopener">
          <fa-icon icon="external-link-alt" />
          <span class="ml-1" v-translate>Full bulletin</span>
        </a>
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue';

import ProblemIcon from '@/components/generics/icons/ProblemIcon.vue';
import DangerLevel from '@/components/yeti/DangerLevel.vue';
import NewSnowChart from '@/components/yeti/NewSnowChart.vue';
import SnowCoverChart from '@/components/yeti/SnowCoverChart.vue';
import SubPanelTitle from '@/components/yeti/SubPanelTitle.vue';
import {
  formatMeters,
  plainText,
  problemLabel,
  snowLimitsText,
  toDangerLevel,
} from '@/components/yeti/avalanche-bulletin';
import type { SelectedBulletin } from '@/components/yeti/yetix-types';
import avalancheBulletins, { type AvalancheBulletin, type Elevation } from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { httpUrl } from '@/js/http-url';

const props = defineProps({
  selected: {
    type: Object as PropType<SelectedBulletin>,
    required: true,
  },
  // the bulletins of the region, already fetched (the avalanche box of a route): none fetched here. null while they
  // are fetched
  bulletins: {
    type: Array as PropType<AvalancheBulletin[] | null>,
    default: undefined,
  },
  // the given bulletins could not be fetched
  failed: {
    type: Boolean,
    default: false,
  },
  // in a box of a page: no title nor close button of the YETI panel
  embedded: {
    type: Boolean,
    default: false,
  },
  // the bulletin of a past day (an outing): expired by nature, not flagged
  historical: {
    type: Boolean,
    default: false,
  },
  // the time of a page that stays open: the bulletin is flagged once over. Else read when the bulletin changes
  now: {
    type: Number,
    default: undefined,
  },
  // a digest for a narrow column: the danger and the problems, the rest on demand (more)
  compact: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['close', 'more']);

const { $dateUtils, $gettext, $language } = useGlobalProperties();

const given = computed(() => props.bulletins !== undefined);
const fetched = ref<AvalancheBulletin | null>(null);
const fetching = ref(false);
const fetchFailed = ref(false);
const bulletin = computed(() => (given.value ? (props.bulletins?.[0] ?? null) : fetched.value));
const loading = computed(() => (given.value ? props.bulletins === null && !props.failed : fetching.value));
const failed = computed(() => (given.value ? props.failed : fetchFailed.value));
// a link may give the region alone (YETI opened from a route page)
const regionName = computed(
  () =>
    props.selected.name ||
    bulletin.value?.regions.find((region) => region.regionID === props.selected.regionId)?.name ||
    props.selected.regionId
);

const meteoFrance = computed(() => bulletin.value?.customData?.MeteoFrance ?? {});
const danger = computed(() => toDangerLevel(bulletin.value?.dangerRatings));
const aspects = computed(() => meteoFrance.value.avalancheProneLocation?.aspects ?? []);
const snowCover = computed(() => meteoFrance.value.snowCover);
const snowLimits = computed(() =>
  snowLimitsText(
    $gettext,
    (elevation) => formatMeters(elevation, $language.current),
    snowCover.value?.limitNorth,
    snowCover.value?.limitSouth
  )
);
const newSnowDays = computed(() => meteoFrance.value.newSnow?.days ?? []);
const windElevations = computed(() => meteoFrance.value.weather?.windElevations ?? []);
const forecasts = computed(() => meteoFrance.value.weather?.forecasts ?? []);
// the days after the publication are forecasts, the others observations
const published = computed(() => bulletin.value?.validTime?.startTime?.slice(0, 10));
// the first of a list, or the one object Slovakia sends; none without anything to show (an empty one of ICGC)
const tendency = computed(() => {
  const value = bulletin.value?.tendency;
  const first = Array.isArray(value) ? value[0] : value;
  return first?.tendencyType || first?.highlights || first?.comment ? first : undefined;
});
// the PDF of Météo-France, else the website of the service
const officialUrl = computed(() =>
  props.selected.regionId.startsWith('FR-')
    ? avalancheBulletins.pdfUrl(props.selected.regionId)
    : httpUrl(bulletin.value?.source?.provider?.website)
);
const expired = computed(() => {
  const end = bulletin.value?.validTime?.endTime;
  return !props.historical && !!end && (props.now ?? Date.now()) > new Date(end).getTime();
});

const problems = computed(() => bulletin.value?.avalancheProblems ?? []);

function problemName(type: string) {
  return problemLabel($gettext, type);
}

// an elevation band of a problem: '2200' (m) or 'treeline'
function elevationText(elevation?: Elevation) {
  const bound = (value: string) => (value === 'treeline' ? $gettext('treeline') : `${value} m`);
  if (elevation?.lowerBound && elevation.upperBound) {
    return `${bound(elevation.lowerBound)} – ${bound(elevation.upperBound)}`;
  }
  if (elevation?.lowerBound) {
    return $gettext('above %{elevation}', { elevation: bound(elevation.lowerBound) });
  }
  if (elevation?.upperBound) {
    return $gettext('below %{elevation}', { elevation: bound(elevation.upperBound) });
  }
  return '';
}

const tendencyIcon = computed(() => {
  switch (tendency.value?.tendencyType) {
    case 'increasing':
      return 'arrow-up';
    case 'decreasing':
      return 'arrow-down';
    case 'steady':
      return 'arrow-right';
    default:
      return null;
  }
});

function formatDate(date?: string, format = 'DD/MM/YYYY HH:mm') {
  return date ? $dateUtils.toLocalizedString(new Date(date), format) : '';
}

function meters(value?: number) {
  return value === undefined ? '' : `${value} m`;
}

function close() {
  emit('close');
}

watch(
  () => [props.selected.regionId, $language.current] as const,
  async ([regionId, lang]) => {
    if (given.value) return;
    fetched.value = null;
    fetchFailed.value = false;
    fetching.value = true;
    try {
      const bulletins = await avalancheBulletins.getBulletins(regionId, 'latest', lang);
      // another massif may have been opened meanwhile
      if (regionId === props.selected.regionId) {
        fetched.value = bulletins[0] ?? null;
      }
    } catch {
      if (regionId === props.selected.regionId) {
        fetchFailed.value = true;
      }
    } finally {
      if (regionId === props.selected.regionId) {
        fetching.value = false;
      }
    }
  },
  { immediate: true }
);
</script>

<style scoped>
@import '@/assets/css/media.css';

details {
  margin-top: 0.75rem;
  border-top: 1px solid var(--c2c-grey-lighter);
  padding-top: 0.5rem;
}

summary {
  cursor: pointer;
  font-weight: bold;
}

details > p,
details > table,
details > .table-container {
  margin-top: 0.5rem;
}

.text {
  white-space: pre-line;
}

/* each chart takes the width it needs to be read, two to a row when the column is wide enough */
.snow-charts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 0.75rem;
}

dt {
  font-weight: bold;
}

dd + dt {
  margin-top: 0.5rem;
}

.problem > div {
  flex-wrap: wrap;
  row-gap: 0.25rem;
}

/* a long name wraps in its tag */
.problem-name {
  white-space: normal;
  height: auto;
}

.problem-icon {
  flex: none;
  margin-right: 0.4rem;
}

.problem-where {
  flex: 1 1 9rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  margin-left: 0.5rem;
}

/* a narrow column: the where under the name, always */
.is-compact .problem-where {
  flex-basis: 100%;
  margin-left: 0;
}

/* the problems side by side when the width allows (two to a row in the popup), one under the other in a narrow column */
.problems {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.5rem 1.5rem;
}

.problem {
  flex: 1 1 18rem;
  min-width: 0;
}

.is-compact .problem {
  flex-basis: 100%;
}

/* smaller pictograms where the problems share a row; the digest of a narrow column and the phones keep their 40 px */
.bulletin-detail:not(.is-compact) .problem-icon {
  width: 32px;
  height: 32px;
}

/* the class lands on the wrapper div of input-orientation, size its svg */
.bulletin-detail :deep(.problem-aspects) {
  flex: none;
  margin-left: auto;
  padding-left: 0.5rem;
}

.bulletin-detail :deep(.problem-aspects .input-orientation) {
  display: block;
  width: 44px;
  height: 44px;
}

@media screen and (--c2c-mobile) {
  .bulletin-detail:not(.is-compact) .problem-icon {
    width: 40px;
    height: 40px;
  }
}

.bulletin-source {
  border-top: 1px solid var(--c2c-grey-lighter);
  padding-top: 0.5rem;
}

.bulletin-detail :deep(.input-orientation) {
  width: 70px;
  height: 70px;
}
</style>
