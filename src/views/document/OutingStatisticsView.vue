<template>
  <!-- the page fills the screen (App.vue): the panel under the map has the height it needs, the map takes the rest -->
  <div class="outing-statistics fills-window">
    <html-header :title="title" />
    <loading-notification :promise="promise" />

    <template v-if="document">
      <!-- the map of the outing page (C2cMap), with the layers kept on this device and in the URL (map-url-state) -->
      <div class="outing-statistics-map no-print">
        <c2c-map
          :documents="[document]"
          :snow-overlays="hasWinterActivity(document.activities)"
          remember-settings
          overlay-scope="outing-statistics"
          show3d
        />
      </div>

      <div class="section outing-statistics-panel">
        <!-- on a phone, the title and the chart fill the screen under the map, the rest scrolling under them -->
        <div class="outing-statistics-head">
          <h1 class="title is-5">
            <router-link :to="outingLink">
              <icon-outing />
              {{ documentTitle }}
            </router-link>
            <span class="has-text-grey"> · {{ $gettext('Statistics') }}</span>
          </h1>

          <p v-if="!profile" v-translate>This outing has no GPS track.</p>
          <statistics-chart v-else-if="$screen.isMobile" v-bind="chartProps" />
        </div>

        <template v-if="profile">
          <div class="key-figures">
            <div v-for="figure of figures" :key="figure.label" class="key-figure">
              <div class="key-figure-value">{{ figure.value }}</div>
              <div class="key-figure-label">{{ figure.label }}</div>
            </div>
          </div>

          <div class="chart-settings">
            <dropdown-button v-if="$screen.isMobile" class="is-right">
              <template #button>
                <button class="button is-small" :aria-label="$gettext('Settings')" :title="$gettext('Settings')">
                  <fa-icon icon="gear" />
                </button>
              </template>
              <div class="dropdown-item chart-settings-menu">
                <chart-settings-fields />
              </div>
            </dropdown-button>
            <chart-settings-fields v-else />
          </div>

          <statistics-chart v-if="!$screen.isMobile" v-bind="chartProps" />
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
// The statistics of the GPS track of an outing (/outings/:id/statistics): its map on the top half, the same as on the
// outing page, and its key figures and chart below; the cursor of the chart moves a marker on the map (#5427)
import { computed, defineComponent, h, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import StatisticsChart from './utils/statistics/StatisticsChart.vue';
import {
  SERIES_COLORS,
  SERIES_KEYS,
  TIME_SERIES,
  X_MODES,
  formatDuration,
  loadChartSettings,
  storeChartSettings,
  type SeriesKey,
  type XMode,
} from './utils/statistics/statistics-series';

import C2cMap from '@/components/map/C2cMap.vue';
import { sampleTerrain } from '@/components/map/map-3d-terrain';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { Outing } from '@/js/apis/c2c/schemas';
import { isEditable } from '@/js/composables/editable';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useNoRobots } from '@/js/composables/head';
import { DEM_ELEVATION_MESSAGE, DEM_ZOOM, fixGeometryElevations, lacksMostElevations } from '@/js/geo/elevation';
import { lineCoordinates } from '@/js/geo/geometry';
import {
  computeKeyFigures,
  computeProfile,
  smoothArray,
  terrainSamplePoints,
  terrainSlopes,
  SMOOTHING_RADIUS,
  type TrackProfile,
} from '@/js/geo/track-statistics';
import { linesWithSeconds } from '@/js/geo/track-time';
import { formatNumber } from '@/js/length-format';
import { hasWinterActivity } from '@/js/winter-activities';

useNoRobots();

const route = useRoute();
const { $gettext, $language, $documentUtils, $screen, $user } = useGlobalProperties();

const promise = ref<any>({});
const document = computed<Outing | undefined>(() => promise.value?.data);

const documentId = computed(() => parseInt(String(route.params.id), 10));
const lang = computed(() => String(route.params.lang || $language.current));

const documentTitle = computed(() =>
  document.value ? $documentUtils.getDocumentTitle(document.value, lang.value) : ''
);
const title = computed(() => [$gettext('Statistics'), documentTitle.value].filter(Boolean).join(' - '));
const outingLink = computed(() => ({
  name: 'outing',
  params: { id: documentId.value, lang: lang.value },
  // the settings of the map go back with it
  query: route.query,
}));

// the profile of the track, and its coordinates (EPSG:3857) for the map
const profile = shallowRef<TrackProfile | null>(null);
const coords = shallowRef<number[][]>([]);
/** The slope of the terrain under each point, from the terrain tiles of the 3D view; null until there, or without */
const rawTerrainSlopes = shallowRef<(number | null)[] | null>(null);
const terrainSlopeSeries = computed(() =>
  rawTerrainSlopes.value ? smoothArray(rawTerrainSlopes.value, SMOOTHING_RADIUS) : null
);

function load() {
  profile.value = null;
  rawTerrainSlopes.value = null;
  const request = (c2c.outing as DocumentService).getCooked(documentId.value, lang.value);
  promise.value = request;
  promise.value.then((response: { data?: Outing }) => {
    // the answer for another outing, asked before this one
    if (promise.value !== request) return;
    const geomDetail = response.data?.geometry?.geom_detail;
    if (!geomDetail) return;
    const geometry = JSON.parse(geomDetail) as Track;
    const lines = linesOf(geometry);
    if (lines.flat().length < 2) return;
    showProfile(lines);
    // a track with few elevations or none: those of the terrain model, kept with the outing when the user may edit it
    if (lacksMostElevations(lines)) void backfillElevations(geometry, geomDetail);
  });
}

type Track = { type: string; coordinates: number[][] | number[][][] };

// the lines of a track, without the empty ones
function linesOf(track: Track) {
  return lineCoordinates(track).filter((line) => line.length);
}

function showProfile(rawLines: number[][][]) {
  // the times in seconds (some tracks have milliseconds, some points 0)
  const lines = linesWithSeconds(rawLines) ?? rawLines;
  coords.value = lines.flat();
  const computed = computeProfile(lines);
  profile.value = computed;
  void loadTerrainSlopes(computed);
}

/**
 * The elevations of the terrain model under the track, as the edition form fills them (fixGeometryElevations, at
 * DEM_ZOOM): shown, and saved if the user may edit the outing, with DEM_ELEVATION_MESSAGE in its history
 */
async function backfillElevations(geometry: Track, loaded: string) {
  const outing = document.value!;
  try {
    const { coordinates } = await fixGeometryElevations(geometry.coordinates, (points) =>
      sampleTerrain(points, DEM_ZOOM)
    );
    if (document.value !== outing) return;
    const filled = { ...geometry, coordinates };
    showProfile(linesOf(filled));

    if (!$user.isLogged || !isEditable(outing, 'outing', $user, true)) return;
    const service = c2c.outing as DocumentService;
    // the outing as the edition form gets it: it is saved as it is
    const { data } = await service.get(outing.document_id!, lang.value);
    const saved = data as Outing & { document_id: number };
    // the track changed since the page read it: it is not replaced by the former one
    if (saved.geometry!.geom_detail !== loaded) return;
    saved.geometry!.geom_detail = JSON.stringify(filled);
    await service.save(saved, DEM_ELEVATION_MESSAGE);
  } catch (error) {
    // no terrain tiles, or not saved: the elevations are only shown
    console.warn('Elevations of the terrain model not saved:', error);
  }
}

async function loadTerrainSlopes(forProfile: TrackProfile) {
  try {
    const samples = await sampleTerrain(terrainSamplePoints(forProfile.positions));
    if (profile.value !== forProfile) return;
    const slopes = terrainSlopes(samples);
    // the terrain tiles could not be read: no terrain slope
    rawTerrainSlopes.value = slopes.some((slope) => slope !== null) ? slopes : null;
  } catch {
    rawTerrainSlopes.value = null;
  }
}

watch(documentId, load, { immediate: true });

// --- the key figures ---

const format = (value: number, digits = 0) =>
  formatNumber(value, $language.current, { maximumFractionDigits: digits, minimumFractionDigits: digits });

const figures = computed(() => {
  if (!profile.value) return [];
  const f = computeKeyFigures(profile.value);
  // of the smoothed slopes, as on the chart: a point of the track a few metres off, beside a cliff, is no slope it took
  const maxTerrainSlope = terrainSlopeSeries.value
    ? Math.max(...terrainSlopeSeries.value.filter((slope): slope is number => slope !== null))
    : null;
  const list: { label: string; value: string }[] = [
    { label: $gettext('Distance'), value: `${format(f.distance, 1)} km` },
  ];
  if (f.totalTime !== null) {
    list.push(
      { label: $gettext('Total time'), value: formatDuration(f.totalTime) },
      { label: $gettext('Moving time'), value: formatDuration(f.movingTime!) },
      {
        label: $gettext('Pauses (> 5 min)'),
        value: f.pauseCount ? `${f.pauseCount} · ${formatDuration(f.pauseTime!)}` : '0',
      }
    );
  }
  list.push({
    label: $gettext('Elevation gain / loss'),
    value: `+${format(f.heightDiffUp)} / −${format(f.heightDiffDown)} m`,
  });
  if (f.totalTime !== null) {
    list.push(
      { label: $gettext('Climb rate'), value: f.climbRate !== null ? `${format(f.climbRate)} m/h` : '–' },
      { label: $gettext('Descent rate'), value: f.descentRate !== null ? `${format(f.descentRate)} m/h` : '–' }
    );
  }
  list.push({
    label: $gettext('Max terrain slope'),
    value: maxTerrainSlope !== null ? `${format(maxTerrainSlope)}°` : '–',
  });
  return list;
});

// --- the settings of the chart, kept on this device ---

const settings = reactive(loadChartSettings());
watch(settings, () => storeChartSettings({ series: { ...settings.series }, xMode: settings.xMode }), { deep: true });

// the chart, under the title on a phone and under the settings on a computer
const chartProps = computed(() => ({
  profile: profile.value!,
  coords: coords.value,
  terrainSlopes: terrainSlopeSeries.value,
  series: settings.series,
  xMode: settings.xMode,
  // the longest pauses only: all of them are unreadable
  maxPauses: $screen.isMobile ? 5 : 15,
}));

const seriesLabels = computed<Record<SeriesKey, string>>(() => ({
  elevation: $gettext('Elevation'),
  slope: $gettext('Track slope'),
  terrainSlope: $gettext('Terrain slope'),
  speed: $gettext('Speed'),
  verticalSpeed: $gettext('Vertical speed'),
  pauses: $gettext('Pauses'),
}));
const xModeLabels = computed<Record<XMode, string>>(() => ({
  distance: $gettext('Distance'),
  time: $gettext('Duration'),
  moving: $gettext('Moving time'),
}));

// the series this track can show: those of the time need timestamps, the terrain slope the terrain tiles
const availableSeries = computed(() =>
  SERIES_KEYS.filter(
    (key) =>
      (profile.value?.hasTime || !TIME_SERIES.includes(key)) && (key !== 'terrainSlope' || rawTerrainSlopes.value)
  )
);

// the checkboxes and the x axis: inline on a computer, in the menu of the gear button on a phone
const ChartSettingsFields = defineComponent({
  setup() {
    return () =>
      h('div', { class: 'chart-settings-fields' }, [
        h(
          'div',
          { class: 'chart-settings-series' },
          availableSeries.value.map((key) =>
            h('label', { class: 'checkbox', key }, [
              h('input', {
                type: 'checkbox',
                checked: settings.series[key],
                onChange: (event: Event) => (settings.series[key] = (event.target as HTMLInputElement).checked),
              }),
              h('span', { class: 'chart-settings-swatch', style: { background: SERIES_COLORS[key] } }),
              seriesLabels.value[key],
            ])
          )
        ),
        profile.value?.hasTime
          ? h('div', { class: 'chart-settings-x' }, [
              h('span', { class: 'has-text-grey' }, $gettext('X axis') + ' :'),
              ...X_MODES.map((mode) =>
                h('label', { class: 'radio', key: mode }, [
                  h('input', {
                    type: 'radio',
                    name: 'statistics-x-mode',
                    value: mode,
                    checked: settings.xMode === mode,
                    onChange: () => (settings.xMode = mode),
                  }),
                  xModeLabels.value[mode],
                ])
              ),
            ])
          : null,
      ]);
  },
});
</script>

<style scoped>
@import '@/assets/css/media.css';

/* the panel has the height it needs, the map takes the rest of the window (a low window scrolls) */
.outing-statistics {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

.outing-statistics-map {
  flex: 1 1 0;
  min-height: 240px;
  background: beige;
}

@media screen {
  html[data-theme='dark'] .outing-statistics-map {
    background: var(--app-dark-surface);
  }
}

.outing-statistics-panel {
  flex: none;
  padding-top: 1rem;
}

/* Bulma leaves it out on the last child of its box, which the title is on a computer */
.outing-statistics-head > .title {
  margin-bottom: 1.5rem;
}

.key-figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.key-figure {
  padding: 0.4rem 0.5rem;
  border-radius: 6px;
  background: var(--c2c-grey-lightest, #f5f5f5);
  text-align: center;
}

.key-figure-value {
  font-size: 1.15rem;
  font-weight: bold;
  white-space: nowrap;
}

.key-figure-label {
  font-size: 0.75rem;
  color: var(--c2c-grey-dark, #666);
}

.chart-settings {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 0.5rem;

  :deep(.chart-settings-fields) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    font-size: 0.85rem;
  }

  :deep(.chart-settings-series),
  :deep(.chart-settings-x) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    align-items: center;
  }

  :deep(label input) {
    margin-right: 0.25rem;
  }

  :deep(.radio + .radio) {
    margin-left: 0;
  }

  :deep(.chart-settings-swatch) {
    display: inline-block;
    width: 10px;
    height: 3px;
    margin-right: 0.25rem;
    vertical-align: middle;
  }
}

/* on a phone, the menu of the gear button: one field a line */
.chart-settings-menu :deep(.chart-settings-fields),
.chart-settings-menu :deep(.chart-settings-series),
.chart-settings-menu :deep(.chart-settings-x) {
  flex-direction: column;
  align-items: flex-start;
}

/* On a phone the page fills the screen (.fills-window): the map on the top, and under it the title and the chart fill
   the rest of the screen, the buttons and the key figures under them, scrolling: the finger on the chart moves its marker
   on the map, both in sight */
@media (--c2c-mobile) {
  .outing-statistics-map {
    flex: none;
    height: 40%;
    min-height: 0;
  }

  .outing-statistics-panel {
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    padding: 0.75rem;

    /* the title, as long as it is, and the chart fill the screen under the map: the padding of the panel at its
       bottom shows only scrolled down */
    > .outing-statistics-head {
      flex: none;
      display: flex;
      flex-direction: column;
      height: calc(100% + 0.75rem);
      min-height: 200px;

      > .title {
        flex: none;
        margin-bottom: 0.25rem;
      }

      > .statistics-chart {
        flex: 1 1 0;
        min-height: 0;
        --statistics-chart-height: 100%;
      }
    }

    > .chart-settings {
      order: 1;
      flex: none;
      margin-top: 0.5rem;
    }

    > .key-figures {
      order: 2;
      flex: none;
    }
  }

  /* the 8 key figures in 2 columns of 4 */
  .key-figures {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
