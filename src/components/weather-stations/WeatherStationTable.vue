<template>
  <!-- the weather stations in one table: their latest values, and under a row once clicked, all the station says. On the
       page of the snow stations (massif by massif, its filters in the header) and in a massif of the conditions -->
  <div
    class="station-table-wrap"
    :class="{ 'is-sticky': $slots.filters, 'has-headings': headings, 'has-precipitation': hasPrecipitation }"
  >
    <table class="station-table">
      <caption class="is-sr-only">
        {{
          $gettext('Weather stations')
        }}
      </caption>
      <!-- the widths of the columns: the first row, the filters, spans them all -->
      <colgroup>
        <col />
        <col class="st-col-value" />
        <col class="st-col-change" />
        <col class="st-col-value" :span="hasPrecipitation ? 2 : 1" />
        <col class="st-col-wind" />
      </colgroup>
      <thead>
        <tr v-if="$slots.filters" class="st-filters">
          <th :colspan="columns"><slot name="filters" /></th>
        </tr>
        <tr class="st-columns">
          <th scope="col" class="st-name">{{ $gettext('Station', 'weather station') }}</th>
          <th scope="col" class="st-value">{{ $gettext('Snow depth') }}</th>
          <th scope="col" class="st-value">{{ changeLabel }}</th>
          <th scope="col" class="st-value">{{ $gettext('Temperature') }}</th>
          <th v-if="hasPrecipitation" scope="col" class="st-value">{{ $gettext('Precipitation, 24 h') }}</th>
          <th scope="col" class="st-wind">{{ $gettext('Wind') }}</th>
        </tr>
      </thead>
      <tbody
        v-for="massif of massifs"
        :key="massif.key"
        :data-massif="massif.key"
        :class="{ 'is-closed': !isShown(massif) }"
      >
        <tr v-if="headings" class="st-massif" @click="onHeading($event, massif.key)">
          <th scope="colgroup" :colspan="columns">
            <div class="st-massif-line">
              <star-button
                v-if="massif.regionId"
                :starred="!!starred?.has(massif.regionId)"
                :name="massif.name"
                @click="emit('star', massif.regionId)"
              />
              <h2 class="st-massif-name">
                <!-- its click is the one of the heading -->
                <button type="button" class="st-massif-toggle" :aria-expanded="isShown(massif)">
                  <fa-icon :icon="isShown(massif) ? 'chevron-down' : 'chevron-right'" fixed-width />
                  <span>{{ massif.name }}</span>
                </button>
              </h2>
              <abbr v-if="massif.country" class="st-country" :title="massif.countryName">{{ massif.country }}</abbr>
              <span class="st-count">{{ $ngettext('%{n} station', '%{n} stations', massif.stations.length) }}</span>
            </div>
          </th>
        </tr>
        <template v-for="row of isShown(massif) ? rowsOf(massif) : []" :key="row.station.id">
          <tr
            class="st-row"
            :class="{ 'is-open': open.has(row.station.id) }"
            :data-station="row.station.id"
            @click="toggle($event, row.station.id)"
          >
            <th scope="row" class="st-name">
              <!-- its click is the one of the row -->
              <button
                type="button"
                class="st-toggle"
                :aria-expanded="open.has(row.station.id)"
                :aria-controls="open.has(row.station.id) ? panelId(row.station.id) : undefined"
              >
                <fa-icon :icon="open.has(row.station.id) ? 'chevron-down' : 'chevron-right'" fixed-width />
                <span class="st-station-name">{{ row.station.name }}</span>
              </button>
              <!-- the link beside the elevation: the column of the names has no room for it -->
              <span v-if="row.place || stationLinks" class="st-place">
                {{ row.place }}
                <router-link
                  v-if="stationLinks"
                  class="st-station-link"
                  :to="stationRoute(row.station.id)"
                  :title="$gettext('Open %{name} on the weather stations page', { name: row.station.name })"
                  :aria-label="$gettext('Open %{name} on the weather stations page', { name: row.station.name })"
                >
                  <fa-icon icon="arrow-right" />
                </router-link>
              </span>
            </th>
            <td
              v-for="cell of row.cells"
              :key="cell.key"
              :class="[cell.key === 'wind' ? 'st-wind' : 'st-value', `st-${cell.key}`, { 'is-stale': cell.stale }]"
              :data-label="cell.label"
            >
              <template v-if="cell.value">
                <span class="st-figure">{{ cell.value }}</span>
                <span v-if="cell.note" class="st-note">{{ cell.note }}</span>
                <span v-if="cell.stale" class="st-note st-old" :title="$gettext('Old value')">
                  <fa-icon :icon="['far', 'clock']" /> {{ cell.date }}
                  <span class="is-sr-only">{{ $gettext('Old value') }}</span>
                </span>
              </template>
              <missing-value v-else />
            </td>
          </tr>
          <tr v-if="open.has(row.station.id)" :id="panelId(row.station.id)" class="st-report">
            <td :colspan="columns">
              <div class="st-panel">
                <weather-station-report :station-id="row.station.id" :station="row.station" />
                <div class="buttons st-actions">
                  <router-link class="button is-small" :to="mapRoute(row.station)" data-test="show-on-map">
                    <fa-icon icon="map" />
                    <span class="ml-1">{{ $gettext('Show on map') }}</span>
                  </router-link>
                  <router-link
                    v-if="!stationLinks"
                    class="button is-small"
                    :to="stationRoute(row.station.id)"
                    data-test="station-link"
                  >
                    <fa-icon icon="link" />
                    <span class="ml-1">{{ $gettext('Link to this station') }}</span>
                  </router-link>
                </div>
              </div>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <p v-if="credits.length" class="st-credit">
      <translated-parts :message="$gettext('Data: %{credit}')">
        <template #credit>
          <template v-for="(station, i) of credits" :key="station.id"
            >{{ i ? ', ' : '' }}<station-credit :station="station"
          /></template>
        </template>
      </translated-parts>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, useId, watch } from 'vue';

import StationCredit from './StationCredit.vue';
import WeatherStationReport from './WeatherStationReport.vue';
import type { ListedStation, Massif } from './station-table';
import {
  compassLabels,
  formatNumber,
  formatPrecipitation,
  formatShortDay,
  formatSnowChange,
  formatSnowChanges,
  formatSnowDepth,
  formatTemperature,
  formatWindSpeed,
  isStale,
  precipitationTime,
  stationHash,
  windFrom,
} from './weather-stations';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { bboxAround } from '@/js/geo-bbox';
import MissingValue from '@/views/portals/conditions/MissingValue.vue';
import StarButton from '@/views/portals/conditions/StarButton.vue';

const props = withDefaults(
  defineProps<{
    massifs: Massif[];
    /** A heading for each massif, with its star */
    headings?: boolean;
    starred?: ReadonlySet<string>;
    /** Metres from the user, by station id */
    distances?: ReadonlyMap<string, number>;
    /** With headings, the keys of the massifs whose stations are shown */
    openMassifs?: ReadonlySet<string>;
    /** A link on each row to the station on the page of the snow stations: not on that page */
    stationLinks?: boolean;
    /** The id of the station a link is for: its report is open */
    linkedStation?: string;
  }>(),
  {
    headings: false,
    starred: undefined,
    distances: undefined,
    openMassifs: undefined,
    stationLinks: false,
    linkedStation: undefined,
  }
);

const emit = defineEmits<{ star: [regionId: string]; 'toggle-massif': [key: string] }>();

const { $gettext, $ngettext, $language } = useGlobalProperties();

const open = reactive(new Set<string>());
watch(
  () => props.linkedStation,
  (id) => id && open.add(id),
  { immediate: true }
);
const toggle = (event: MouseEvent, id: string) => {
  // the link of the row goes its own way
  if ((event.target as Element).closest('a')) return;
  // selecting a text of the row is not a click on it; its button always opens
  const selection = window.getSelection();
  const selected =
    !!selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(event.currentTarget as Node);
  if (selected && !(event.target as Element).closest('button')) return;
  if (!open.delete(id)) open.add(id);
};

const isShown = (massif: Massif) => !props.headings || !!props.openMassifs?.has(massif.key);
const onHeading = (event: MouseEvent, key: string) => {
  if (!(event.target as Element).closest('.star-button')) emit('toggle-massif', key);
};
const stationRoute = (id: string) => ({ name: 'snow-stations', hash: stationHash(id) });
// the map around the station, with the layer of the weather stations
const mapRoute = ({ lon, lat }: ListedStation) => ({
  name: 'waypoints-map',
  query: { bbox: bboxAround(lon, lat, 2), overlays: 'nivoses' },
});

// each column has something only when a station of the table has: an older API gives neither
const someStation = (has: (station: ListedStation) => boolean) =>
  props.massifs.some((massif) => massif.stations.some(has));
const hasPrecipitation = computed(() => someStation((station) => typeof station.precipitation_24h === 'number'));
const hasDayChange = computed(() => someStation((station) => typeof station.snow_depth_change_24h === 'number'));
const columns = computed(() => (hasPrecipitation.value ? 6 : 5));
const changeLabel = computed(() =>
  hasDayChange.value ? $gettext('Snow change, 24 h / 7 days') : $gettext('Snow change, 7 days')
);

const prefix = useId();
const panelId = (id: string) => `${prefix}-${id}`;

const placeOf = ({ id, elevation }: ListedStation) => {
  const distance = props.distances?.get(id);
  return [
    typeof elevation === 'number' ? `${elevation}\u00a0m` : null,
    typeof distance === 'number'
      ? $gettext('%{distance} km away', {
          distance: formatNumber(distance / 1000, $language.current, distance < 10000 ? 1 : 0),
        })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

type Cell = { key: string; label: string; value?: string; note?: string; stale?: boolean; date?: string };

// the latest values, each with its own time
function cellsOf(station: ListedStation): Cell[] {
  const language = $language.current;
  const latest = station.latest ?? {};
  const cell = (key: string, label: string, time: string | undefined, value: string, note?: string): Cell => {
    if (time === undefined) return { key, label };
    const stale = isStale(time, station);
    return { key, label, value, note, stale, date: stale ? formatShortDay(time, language) : undefined };
  };

  const { snow_depth: depth, temperature, wind_speed: speed, wind_gust: gust, wind_direction: direction } = latest;
  const week = station.snow_depth_change_7d;
  const day = hasDayChange.value ? station.snow_depth_change_24h : undefined;
  const changes = typeof week === 'number' || typeof day === 'number';
  const changeText = () =>
    hasDayChange.value ? formatSnowChanges(day, week, language) : formatSnowChange(week!, language);
  const rain = station.precipitation_24h;

  // the mean wind, else the gust alone
  const wind = speed ?? gust;
  let windText = '';
  if (speed) {
    const from = windFrom(speed.value, direction?.time === speed.time ? direction.value : null);
    windText = formatWindSpeed(speed.value, language);
    if (from !== null) windText += ` ${compassLabels($gettext)[from]}`;
  }
  const gustText = gust ? $gettext('gusts %{speed}', { speed: formatWindSpeed(gust.value, language) }) : '';

  return [
    cell('snow', $gettext('Snow depth'), depth?.time, depth ? formatSnowDepth(depth.value, language) : ''),
    cell('change', changeLabel.value, changes ? depth?.time : undefined, changes ? changeText() : ''),
    cell(
      'temperature',
      $gettext('Temperature'),
      temperature?.time,
      temperature ? formatTemperature(temperature.value, language) : ''
    ),
    ...(hasPrecipitation.value
      ? [
          cell(
            'precipitation',
            $gettext('Precipitation, 24 h'),
            typeof rain === 'number' ? precipitationTime(station) : undefined,
            typeof rain === 'number' ? formatPrecipitation(rain, language) : ''
          ),
        ]
      : []),
    cell('wind', $gettext('Wind'), wind?.time, speed ? windText : gustText, speed && gust ? gustText : undefined),
  ];
}

const rowsOf = (massif: Massif) =>
  massif.stations.map((station) => ({ station, place: placeOf(station), cells: cellsOf(station) }));

// each provider has its own credit: one station for each, by the text of its credit
const credits = computed(() => {
  const byText = new Map(
    props.massifs.flatMap((massif) =>
      massif.stations.map((station) => [`${station.attribution} (${station.license})`, station] as const)
    )
  );
  return [...byText.keys()].sort().map((text) => byText.get(text)!);
});
</script>

<style scoped>
.station-table-wrap {
  container: station-table / inline-size;
}

/*
 * By default the narrow layout (a phone, a column, and iOS 15 without container queries): each station takes two lines,
 * its name, then its values with their labels. The table proper is in the container query at the end.
 * The selectors are doubled where a table around this one (the conditions) styles its cells.
 */
.station-table.station-table,
.station-table thead,
.station-table tbody {
  display: block;
}

.station-table.station-table {
  width: 100%;
  margin: 0;
  overflow: visible;
  color: var(--c2c-text);
  font-weight: normal;
  line-height: 1.35;
}

.station-table tr {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 1.45fr);
}

.station-table th,
.station-table td {
  padding: 0.2rem 0.35rem;
  border: 0;
  color: var(--c2c-text);
  font-weight: normal;
  text-align: left;
  vertical-align: top;
}

.station-table th.st-name,
.station-table .st-filters th,
.station-table .st-massif th,
.station-table .st-report > td {
  grid-column: 1 / -1;
}

/* the header of the page stays in view while the table scrolls with it */
.is-sticky .station-table thead {
  position: sticky;
  top: var(--c2c-header-height);
  z-index: 3;
  /* that of the page, which the header covers */
  background: var(--c2c-body-background-color);
}

.station-table thead {
  border-bottom: 2px solid var(--c2c-secondary);
}

.station-table .st-filters th {
  padding: 0.5rem 0 0.25rem;
}

/* still read by screen readers, the values have their own labels */
.station-table .st-columns {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

/* a block for each massif, under the one header */
.station-table.station-table tbody {
  overflow: hidden;
  border: 1px solid var(--app-border);
  border-radius: 8px;
  background: var(--app-surface);
}

/*
 * The gap between the blocks, smaller between closed ones. It depends on the block above only: opening a massif does
 * not move its own heading under the pointer
 */
.has-headings .station-table.station-table tbody {
  margin-top: 0.5rem;
}

.has-headings .station-table.station-table tbody:not(.is-closed) + tbody {
  margin-top: 0.9rem;
}

.station-table .st-massif {
  cursor: pointer;
}

.station-table .st-massif th {
  padding: 0.5rem 0.5rem 0.4rem;
  background-color: var(--app-surface);
  background-image: linear-gradient(var(--app-hover), var(--app-hover));
}

.station-table tbody:not(.is-closed) .st-massif th {
  border-bottom: 1px solid var(--app-border);
}

.st-massif-line {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.st-massif-name {
  min-width: 0;
  color: var(--c2c-text);
  font-size: var(--c2c-size-5);
  font-weight: bold;
  overflow-wrap: anywhere;
}

.st-country {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  text-decoration: none;
}

.st-count {
  margin-left: auto;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  white-space: nowrap;
}

.st-row {
  cursor: pointer;
}

.station-table .st-row > * {
  border-top: 1px solid var(--app-border);
}

.station-table .st-massif + .st-row > *,
.station-table tbody > .st-row:first-child > * {
  border-top: 0;
}

.station-table tbody > .st-row:hover > *,
.station-table tbody > .st-row.is-open > * {
  background-image: linear-gradient(var(--app-hover), var(--app-hover));
}

.station-table .st-row th.st-name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 0.5rem;
  padding-top: 0.45rem;
}

.st-station-link {
  flex: none;
  /* a target large enough for a finger, without growing the line */
  margin: -0.35rem 0;
  padding: 0.35rem 0.5rem;
  color: var(--app-text-muted);
}

.st-station-link:hover {
  color: var(--c2c-primary);
}

.st-actions {
  margin: 0.75rem 0 0;
}

.st-toggle,
.st-massif-toggle {
  display: flex;
  align-items: flex-start;
  gap: 0.15rem;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: bold;
  text-align: left;
  cursor: pointer;

  svg {
    flex: none;
    height: 1em;
    margin-top: 0.18em;
    color: var(--app-text-muted);
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
}

.st-place {
  display: block;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.st-figure,
.st-note {
  display: block;
  font-variant-numeric: tabular-nums;
}

.st-snow .st-figure {
  font-weight: bold;
}

.st-note {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.station-table td.is-stale,
.is-stale .st-figure {
  color: var(--app-text-muted);
  font-weight: normal;
}

.station-table .st-row > td {
  padding-bottom: 0.45rem;
  border-top: 0;

  &::before {
    display: block;
    color: var(--app-text-muted);
    font-size: 0.7rem;
    line-height: 1.2;
    content: attr(data-label);
  }
}

/* an empty alternative, the column headers being read already; Safari 17.4, Firefox 128 */
@supports (content: 'x' / 'y') {
  .station-table .st-row > td::before {
    content: attr(data-label) / '';
  }
}

.station-table .st-report > td {
  padding: 0.5rem;
  border-top: 1px solid var(--app-border);
}

.st-panel {
  contain: inline-size;
  max-width: 48rem;
}

.st-credit {
  margin-top: 0.75rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

/* five values in a narrow box: on two lines of three, the wind taking two */
.has-precipitation .station-table tr {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.has-precipitation .station-table .st-row > td.st-wind {
  grid-column: span 2;
}

/* where there is room: a table with its columns */
@container station-table (min-width: 34rem) {
  .station-table.station-table {
    display: table;
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
  }

  .station-table thead {
    display: table-header-group;
    border-bottom: 0;
  }

  .station-table.station-table tbody {
    display: table-row-group;
    overflow: visible;
    margin: 0;
    border: 0;
    background: none;
  }

  .station-table tr {
    display: table-row;
  }

  .station-table th,
  .station-table td {
    padding: 0.4rem 0.5rem;
    text-align: right;
  }

  .station-table th.st-name,
  .station-table .st-massif th,
  .station-table .st-report > td {
    text-align: left;
  }

  .station-table .st-filters th {
    padding: 0.5rem 0 0.25rem;
    text-align: left;
  }

  .station-table .st-columns {
    position: static;
    width: auto;
    height: auto;
    overflow: visible;
    clip-path: none;
  }

  .station-table .st-columns th {
    border-bottom: 2px solid var(--c2c-secondary);
    font-size: var(--c2c-size-7);
    font-weight: bold;
    vertical-align: bottom;
  }

  .st-col-value {
    width: 7rem;
  }

  .st-col-change {
    width: 7rem;
  }

  .st-col-wind {
    width: 9.5rem;
  }

  /* one column more: tighter and smaller, so that the names keep some room in the conditions of a massif */
  .has-precipitation .st-col-value {
    width: 4.75rem;
  }

  .has-precipitation .st-col-value:first-of-type {
    width: 4.25rem;
  }

  .has-precipitation .st-col-change {
    width: 6.5rem;
  }

  .has-precipitation .st-col-wind {
    width: 7.5rem;
  }

  .has-precipitation .station-table .st-columns th,
  .has-precipitation .station-table .st-row > * {
    padding-inline: 0.25rem;
    font-size: 0.8125rem;
  }

  .has-precipitation .station-table .st-columns th {
    font-size: 0.6875rem;
  }

  .station-table .st-row th.st-name {
    display: table-cell;
    padding-top: 0.4rem;
  }

  .st-place {
    padding-left: 1.4em;
  }

  .station-table .st-row > td {
    padding-bottom: 0.4rem;
    border-top: 1px solid var(--app-border);

    &::before {
      display: none;
    }
  }

  .station-table .st-massif + .st-row > td {
    border-top: 0;
  }

  .station-table .st-report > td {
    padding: 0.5rem 0.75rem 1rem;
  }

  /* the block of a massif: its borders are on the cells, rounded at the corners */
  .station-table tbody > tr > * {
    background-color: var(--app-surface);
    background-clip: padding-box;
  }

  .station-table tbody > tr > :first-child {
    border-left: 1px solid var(--app-border);
  }

  .station-table tbody > tr > :last-child {
    border-right: 1px solid var(--app-border);
  }

  .station-table tbody > tr:last-child > * {
    border-bottom: 1px solid var(--app-border);
  }

  .station-table tbody > tr:first-child > * {
    border-top: 1px solid var(--app-border);
  }

  .station-table tbody > tr:first-child > :first-child {
    border-top-left-radius: 8px;
  }

  .station-table tbody > tr:first-child > :last-child {
    border-top-right-radius: 8px;
  }

  .station-table tbody > tr:last-child > :first-child {
    border-bottom-left-radius: 8px;
  }

  .station-table tbody > tr:last-child > :last-child {
    border-bottom-right-radius: 8px;
  }

  /* the gap between the blocks */
  .has-headings .station-table tbody::before {
    display: table-row;
    height: 0.5rem;
    content: '';
  }

  .has-headings .station-table tbody:not(.is-closed) + tbody::before {
    height: 0.9rem;
  }
}

@container station-table (min-width: 50rem) {
  .has-precipitation .st-col-value,
  .has-precipitation .st-col-value:first-of-type {
    width: 6rem;
  }

  .has-precipitation .st-col-change {
    width: 8.5rem;
  }

  .has-precipitation .st-col-wind {
    width: 8.5rem;
  }

  .has-precipitation .station-table .st-columns th {
    padding-inline: 0.5rem;
    font-size: var(--c2c-size-7);
  }

  .has-precipitation .station-table .st-row > * {
    padding-inline: 0.5rem;
    font-size: inherit;
  }
}
</style>
