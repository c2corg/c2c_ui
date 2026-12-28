<template>
  <!-- a public transport line or stop clicked on the map (transport-overlay.ts), in the sheet of the documents
       (DocumentSheet.vue): what OpenStreetMap says of it, its planned timetable of a day, and the documents it leads to -->
  <document-sheet class="map-document-sheet transport-sheet" :title="title" @close="$emit('close')">
    <template #icon><img :src="assetUrl('boxes', `${modeIcon(modes[0])}.svg`)" alt="" /></template>
    <template #subtitle>
      <transport-badge v-if="isLine && feature.ref" :label="feature.ref" :mode="feature.mode" :colour="lineColour" />
      <span>{{ modeLabel }}</span>
    </template>

    <dl v-if="facts.length" class="transport-facts">
      <div v-for="fact of facts" :key="fact.label">
        <dt>{{ fact.label }}</dt>
        <dd>{{ fact.value }}</dd>
      </div>
    </dl>

    <p v-if="!hasTimetable" class="transport-schedule transport-message">{{ unknownTimetable }}</p>
    <section v-else class="transport-schedule">
      <transport-day-navigation v-model="date" />

      <p v-if="loading" class="transport-message">{{ $gettext('Loading...') }}</p>
      <p v-else-if="error" class="transport-message has-text-danger" role="alert">{{ error }}</p>
      <template v-else-if="answer">
        <p v-if="!answer.published" class="transport-message">{{ unknownTimetable }}</p>
        <p v-else-if="!hasService" class="transport-message">
          {{ $gettext('No service this day.') }}
          <button v-if="answer.next_date" type="button" class="transport-next" @click="date = answer.next_date">
            {{ $gettext('Next service:') }} {{ formatTimetableDay(answer.next_date, $language.current) }}
          </button>
          <span v-else-if="nextSearched">{{ $gettext('None in the next 30 days.') }}</span>
          <button v-else type="button" class="transport-next" @click="load(true)">
            {{ $gettext('Find the next day of service') }}
          </button>
        </p>

        <div v-if="stopSchedule?.lines.length" class="transport-scroll">
          <table class="transport-departures">
            <thead>
              <tr>
                <th>{{ $gettext('Line', 'Public transport') }}</th>
                <th>{{ $gettext('Direction', 'Public transport') }}</th>
                <th>{{ $gettext('Departures') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(line, index) of stopSchedule.lines" :key="line.route_id ?? line.line_id ?? index">
                <td>
                  <transport-badge :label="line.code ?? ''" :mode="navitiaMode(line)" :colour="navitiaColour(line)" />
                </td>
                <td>{{ line.direction }}</td>
                <td>
                  <span
                    v-for="(time, timeIndex) of line.departures"
                    :key="timeIndex"
                    class="transport-time"
                    :class="{ 'is-on-demand': line.on_demand?.includes(time) }"
                    :title="line.on_demand?.includes(time) ? $gettext('On demand') : undefined"
                    >{{ time }}</span
                  >
                  <template v-if="!line.departures.length">–</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-for="(direction, index) of lineSchedule?.directions" :key="index" class="transport-direction">
          <h3 v-if="direction.direction">→ {{ direction.direction }}</h3>
          <div v-if="direction.trips.length" class="transport-scroll">
            <table class="transport-trips">
              <thead v-if="direction.trips.some((trip) => trip.on_demand)">
                <tr>
                  <td></td>
                  <td v-for="(trip, tripIndex) of direction.trips" :key="tripIndex">
                    <small v-if="trip.on_demand">{{ $gettext('On demand') }}</small>
                  </td>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(stop, stopIndex) of direction.stops" :key="stopIndex">
                  <th scope="row">{{ stop.name }}</th>
                  <td v-for="(trip, tripIndex) of direction.trips" :key="tripIndex">{{ trip.times[stopIndex] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div v-for="section of sections" :key="section.type" class="transport-linked">
          <h3>{{ section.title }}</h3>
          <ul>
            <li v-for="item of section.items" :key="item.document_id">
              <router-link :to="{ name: section.type, params: { id: item.document_id } }">{{
                item.title || `#${item.document_id}`
              }}</router-link>
              <small v-if="item.note"> · {{ item.note }}</small>
            </li>
          </ul>
          <router-link v-if="section.all" :to="section.all" class="transport-all">{{ section.allLabel }}</router-link>
        </div>

        <p v-if="hasOnDemand" class="transport-source">
          {{ $gettext('On-demand trips usually have to be booked beforehand: check with the operator.') }}
        </p>
        <p class="transport-source">
          {{ $gettext('Planned timetable, from Navitia.') }}
          <template v-if="navitiaLine">{{ navitiaLine }}</template>
        </p>
      </template>
    </section>

    <template v-if="website || openStreetMapUrl" #actions>
      <a v-if="website" class="button" :href="website" target="_blank" rel="noopener">
        {{ $gettext('Website') }} <fa-icon class="ml-2" icon="external-link-alt" />
      </a>
      <a v-if="openStreetMapUrl" class="button" :href="openStreetMapUrl" target="_blank" rel="noopener">
        {{ $gettext('See on OpenStreetMap') }} <fa-icon class="ml-2" icon="external-link-alt" />
      </a>
    </template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import TransportBadge from './TransportBadge.vue';
import TransportDayNavigation from './TransportDayNavigation.vue';
import { transportLineColour, type TransportFeature } from './transport';

import { HttpError } from '@/js/apis/http';
import transportService, { type LineSchedules, type StopSchedules } from '@/js/apis/transport-service';
import { assetUrl } from '@/js/asset-urls';
import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  formatInterval,
  formatTimetableDay,
  isoDate,
  modeIcon,
  normalizeColour,
  safeWebsite,
  seasonalKind,
  splitLines,
} from '@/js/transport-utils';

const props = defineProps<{ feature: TransportFeature }>();
const emit = defineEmits<{
  close: [];
  /** The card is gone, closed by the user or replaced by another one */
  closed: [];
}>();

const { $gettext, $language } = useGlobalProperties();

const isLine = computed(() => props.feature.kind === 'line');
const lineColour = computed(() => transportLineColour(props.feature));
const modes = computed(() => splitLines(isLine.value ? props.feature.mode : props.feature.modes));

const modeLabel = computed(() => {
  const labels: Record<string, string> = {
    bus: $gettext('Bus', 'Transport mode'),
    trolleybus: $gettext('Trolleybus', 'Transport mode'),
    tram: $gettext('Tram', 'Transport mode'),
    light_rail: $gettext('Light rail', 'Transport mode'),
    subway: $gettext('Subway', 'Transport mode'),
    train: $gettext('Train', 'Transport mode'),
    monorail: $gettext('Monorail', 'Transport mode'),
    funicular: $gettext('Funicular', 'Transport mode'),
    ferry: $gettext('Ferry', 'Transport mode'),
    aerialway: $gettext('Cable car', 'Transport mode'),
  };
  return modes.value
    .map((mode) => labels[mode])
    .filter(Boolean)
    .join(', ');
});

const title = computed(
  () =>
    props.feature.name ||
    props.feature.ref ||
    (isLine.value ? $gettext('Public transport line') : $gettext('Public transport stop'))
);

const facts = computed(() => {
  const { feature } = props;
  const season = seasonalKind(feature.seasonal);
  const seasons = {
    summer: $gettext('Summer only', 'Transport season'),
    winter: $gettext('Winter only', 'Transport season'),
    both: $gettext('Summer and winter', 'Transport season'),
    seasonal: $gettext('Seasonal', 'Transport season'),
  };
  const services: Record<string, string> = {
    high_speed: $gettext('High speed', 'Transport service'),
    long_distance: $gettext('Long distance', 'Transport service'),
    regional: $gettext('Regional', 'Transport service'),
    commuter: $gettext('Commuter', 'Transport service'),
    night: $gettext('Night', 'Transport service'),
    tourism: $gettext('Tourism', 'Transport service'),
  };
  return [
    { label: $gettext('Network', 'Public transport'), value: feature.network },
    { label: $gettext('Operator', 'Public transport'), value: feature.operator },
    {
      label: $gettext('Itinerary', 'Public transport'),
      value: isLine.value ? [feature.from, feature.to].filter(Boolean).join(' → ') : null,
    },
    { label: $gettext('Season', 'Public transport'), value: season && seasons[season] },
    { label: $gettext('Opening hours', 'Public transport'), value: feature.opening_hours },
    { label: $gettext('Frequency', 'Public transport'), value: formatInterval(feature.interval) },
    { label: $gettext('Service', 'Public transport'), value: services[feature.service ?? ''] },
    {
      label: $gettext('Lines', 'Public transport'),
      value: isLine.value ? null : splitLines(feature.lines).join(', '),
    },
  ].filter((fact) => fact.value);
});

const website = computed(() => safeWebsite(props.feature.website));
const openStreetMapUrl = computed(() => {
  const relation = splitLines(props.feature.rels)[0];
  return isLine.value && /^\d+$/.test(relation ?? '') ? `https://www.openstreetmap.org/relation/${relation}` : null;
});

// --- the timetable ---

const date = ref(isoDate(new Date()));
const loading = ref(false);
const error = ref<string | null>(null);
const stopSchedule = shallowRef<StopSchedules | null>(null);
const lineSchedule = shallowRef<LineSchedules | null>(null);
const answer = computed(() => lineSchedule.value ?? stopSchedule.value);

const nextSearched = ref(false);

// the tiles give the id of those that Navitia has: nothing is asked for the others
const hasTimetable = computed(() => !!props.feature.navitia_id);
// not the same as no service: Navitia does not have the line or the stop, or not that day yet
const unknownTimetable = computed(() => $gettext('Unknown timetable'));
// whose timetable it is: to notice a line that is not the one of the map
const navitiaLine = computed(() => {
  const line = lineSchedule.value?.line;
  return line ? [line.network, line.code, line.name].filter(Boolean).join(' · ') : '';
});

const hasService = computed(
  () =>
    !!lineSchedule.value?.directions.some((direction) => direction.trips.length) ||
    !!stopSchedule.value?.lines.some((line) => line.departures.length)
);
const hasOnDemand = computed(
  () =>
    !!lineSchedule.value?.directions.some((direction) => direction.trips.some((trip) => trip.on_demand)) ||
    !!stopSchedule.value?.lines.some((line) => line.on_demand?.length)
);

function errorMessage(reason: unknown) {
  const response = reason instanceof HttpError ? reason.response : undefined;
  const code = (response?.data as { errors?: { description?: string }[] } | undefined)?.errors?.[0]?.description;
  // the timetables are paid per call: a limit per visitor, and one for the whole site
  if (code === 'too_many_timetables') {
    return $gettext('You have looked up a lot of timetables and reached the daily limit. Please try again tomorrow.');
  }
  if (code === 'daily_budget_reached' || code === 'navitia_budget_exceeded') {
    return $gettext('Camptocamp has reached its daily limit of timetables. Please try again tomorrow.');
  }
  switch (response?.status) {
    case 404:
      return unknownTimetable.value;
    case 429:
      return $gettext('Too many requests, please try again in a moment.');
    default:
      return $gettext('The timetable is not available right now.');
  }
}

// only the answer of the last request counts
let lastRequest = 0;
async function load(searchNext = false) {
  const request = ++lastRequest;
  stopSchedule.value = lineSchedule.value = error.value = null;
  nextSearched.value = searchNext;
  const { navitia_id: navitiaId } = props.feature;
  loading.value = !!navitiaId;
  if (!navitiaId) return;
  const query = {
    navitia_id: navitiaId,
    date: date.value,
    lang: $language.current,
    ...(searchNext && { search_next: true as const }),
  };
  try {
    if (isLine.value) {
      const schedule = await transportService.getLineSchedules(query);
      if (request === lastRequest) lineSchedule.value = schedule;
    } else {
      const schedule = await transportService.getStopSchedules(query);
      if (request === lastRequest) stopSchedule.value = schedule;
    }
  } catch (reason) {
    if (request === lastRequest) error.value = errorMessage(reason);
  } finally {
    if (request === lastRequest) loading.value = false;
  }
}
// another line or stop in the same card: the timetable of today again
watch(
  () => props.feature,
  () => (date.value = isoDate(new Date()))
);
watch([() => props.feature, date], () => load(), { immediate: true });
onBeforeUnmount(() => {
  lastRequest++;
  emit('closed');
});

type NavitiaLine = StopSchedules['lines'][number];
// Navitia calls the buses of the long distance coaches
const navitiaMode = ({ mode }: NavitiaLine) => (mode ?? '').toLowerCase().replace('coach', 'bus');
const navitiaColour = ({ color }: NavitiaLine) => normalizeColour(color ? `#${color}` : '', '#4a5568');

// --- the documents the stops lead to ---

const sections = computed(() => {
  const linked = answer.value?.associations;
  if (!linked) return [];
  // the lists of routes and outings filter on the waypoints near the stops
  const query = { w: linked.waypoint_ids.join(',') };
  const list = (name: string) => (linked.waypoint_ids.length ? { name, query } : null);
  return [
    {
      type: 'waypoint',
      title: $gettext('Waypoints near a stop'),
      items: linked.waypoints.map((item) => ({ ...item, note: `${item.distance} km` })),
      all: null,
      allLabel: '',
    },
    {
      type: 'route',
      title: $gettext('Routes you can reach'),
      items: linked.routes.map((item) => ({ ...item, note: '' })),
      all: list('routes'),
      allLabel: $gettext('See all routes'),
    },
    {
      type: 'outing',
      title: $gettext('Recent outings'),
      items: linked.outings.map((item) => ({ ...item, note: item.date_end })),
      all: list('outings'),
      allLabel: $gettext('See all outings'),
    },
  ].filter((section) => section.items.length);
});
</script>

<style scoped>
.transport-sheet :deep(.document-sheet-icon) {
  background: var(--c2c-grey-lighter);

  img {
    height: 1.25rem;
  }
}

.transport-sheet :deep(.document-sheet-subtitle) {
  display: flex;
  gap: 0.5em;
  align-items: center;
}

.transport-facts {
  margin: 0;
  font-size: 0.9em;
  text-align: left;

  div {
    display: flex;
    gap: 0.5em;
  }

  dt {
    flex: none;
    font-weight: bold;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
}

.transport-schedule {
  margin-top: 0.75rem;
  font-size: 0.9em;
  text-align: left;

  h3 {
    margin: 0.75rem 0 0.25rem;
    font-weight: bold;
  }
}

.transport-message {
  margin-bottom: 0.75rem;
  text-align: center;
}

.transport-next {
  display: block;
  margin: 0 auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-link-text);
  cursor: pointer;
  font: inherit;
}

.transport-scroll {
  overflow-x: auto;
}

.transport-departures {
  width: 100%;

  th,
  td {
    padding: 0.3em 0.6em 0.3em 0;
    vertical-align: top;
  }

  tbody tr + tr > td {
    border-top: 1px solid var(--app-border);
  }
}

.transport-time {
  display: inline-block;
  margin: 0 0.6em 0.2em 0;
  font-variant-numeric: tabular-nums;

  &.is-on-demand {
    border-bottom: 1px dashed currentcolor;
    font-style: italic;
  }
}

.transport-trips {
  font-variant-numeric: tabular-nums;

  /* the names of the stops stay while the trips scroll */
  th {
    position: sticky;
    left: 0;
    padding-right: 0.8em;
    background: var(--app-surface);
    font-weight: normal;
    white-space: nowrap;
  }

  td {
    padding: 0 0.5em;
    text-align: center;
  }
}

.transport-linked ul {
  padding-left: 1.2em;
  list-style: disc;
}

.transport-all {
  font-weight: bold;
}

.transport-source {
  margin-top: 0.75rem;
  font-size: 0.857em;
}
</style>
