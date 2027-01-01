<template>
  <!-- a public transport line or stop clicked on the map (transport-overlay.ts), in the sheet of the documents
       (DocumentSheet.vue): what OpenStreetMap says of it, its planned timetable of a week, and the documents it leads to,
       in sections as those of the panel of /map (MapPanelSection.vue) -->
  <document-sheet class="map-document-sheet transport-sheet" :title="title" @close="$emit('close')">
    <template #icon><span class="transport-mode" :style="{ maskImage: modeMask }" /></template>
    <template #subtitle>
      <transport-badge v-if="isLine && feature.ref" :label="feature.ref" :colour="lineColour" />
      <span v-if="networks.length" class="transport-networks">
        <template v-for="(network, index) of networks" :key="network.name">
          <template v-if="index"> · </template>
          <a v-if="network.url" :href="network.url" target="_blank" rel="noopener">{{ network.name }}</a>
          <template v-else>{{ network.name }}</template>
        </template>
      </span>
      <span v-else>{{ modeLabel }}</span>
      <!-- the documents are under the timetable, that may be long -->
      <span v-if="!isLine && shortcuts.length" class="transport-shortcuts">
        <button v-for="{ type, label } of shortcuts" :key="type" type="button" @click="showSection(type)">
          {{ label }} <fa-icon icon="arrow-down" />
        </button>
      </span>
    </template>

    <dl v-if="facts.length" class="transport-facts">
      <div v-for="fact of facts" :key="fact.label">
        <dt>{{ fact.label }}</dt>
        <dd>{{ fact.value }}</dd>
      </div>
    </dl>

    <div class="transport-sections">
      <map-panel-section class="transport-schedule">
        <template #title>
          <span class="transport-schedule-title">{{ $gettext('Timetable') }}</span>
          <transport-week-navigation v-if="hasTimetable" v-model="date" :period="period" />
        </template>

        <p v-if="!hasTimetable" class="transport-message">{{ unknownTimetable }}</p>
        <p v-else-if="loading" class="transport-message">{{ $gettext('Loading...') }}</p>
        <p v-else-if="error" class="transport-message has-text-danger" role="alert">{{ error }}</p>
        <template v-else-if="answer">
          <p v-if="!answer.published" class="transport-message">{{ unknownTimetable }}</p>
          <p v-else-if="!hasService" class="transport-message">
            {{ $gettext('No service this week.') }}
            <button v-if="answer.next_date" type="button" class="transport-next" @click="date = answer.next_date">
              {{ $gettext('Next service:') }} {{ formatTimetableDay(answer.next_date, $language.current) }}
            </button>
            <span v-else-if="nextSearched">{{ $gettext('None in the next 30 days.') }}</span>
            <button v-else type="button" class="transport-next" @click="load(true)">
              {{ $gettext('Find the next day of service') }}
            </button>
          </p>
          <template v-else>
            <transport-day-filter
              v-if="serviceDays.size > 1"
              :model-value="shownDay"
              :days="serviceDays"
              @update:model-value="day = $event"
            />
            <transport-stop-table v-if="stopSchedule" :schedule="stopSchedule" :day="shownDay" />
            <transport-line-table v-if="lineSchedule" :schedule="lineSchedule" :day="shownDay" />
            <p v-if="hasOnDemand" class="transport-source">
              <fa-icon icon="phone" />
              {{ $gettext('On demand: usually to be booked beforehand, check with the operator.') }}
            </p>
            <p v-if="isCut" class="transport-source">
              {{ $gettext('Too many departures: only the first days are shown.') }}
            </p>
          </template>
        </template>

        <p class="transport-links">
          <a v-if="website" :href="website" target="_blank" rel="noopener">
            {{ $gettext('Official timetable') }} <fa-icon icon="external-link-alt" />
          </a>
          <!-- eslint-disable-next-line vue/singleline-html-element-content-newline -->
          <span>
            {{ $gettext('Sources:') }}
            <template v-if="hasTimetable"
              ><a href="https://www.navitia.io" target="_blank" rel="noopener" :title="navitiaLine">Navitia</a>
              {{ $gettext('(planned timetable)') }},
            </template>
            <a :href="openStreetMapUrl" target="_blank" rel="noopener">OpenStreetMap</a>
          </span>
        </p>
      </map-panel-section>

      <transport-linked-documents
        v-for="section of sections"
        :id="`transport-${section.type}`"
        :key="section.type"
        :type="section.type"
        :title="section.title"
        :items="section.items"
        :all="section.all"
        :all-label="section.allLabel"
      />
    </div>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import MapPanelSection from './MapPanelSection.vue';
import TransportBadge from './TransportBadge.vue';
import TransportDayFilter from './TransportDayFilter.vue';
import TransportLineTable from './TransportLineTable.vue';
import TransportLinkedDocuments from './TransportLinkedDocuments.vue';
import TransportStopTable from './TransportStopTable.vue';
import TransportWeekNavigation from './TransportWeekNavigation.vue';
import { transportLineColour, type TransportFeature } from './transport';

import { HttpError } from '@/js/apis/http';
import transportService, { type LineSchedules, type StopSchedules } from '@/js/apis/transport-service';
import { assetUrl } from '@/js/asset-urls';
import { formatDay } from '@/js/calendar-date';
import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  addDays,
  formatInterval,
  formatTimetableDay,
  isoDate,
  lineTitle,
  modeIcon,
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

// the icons are grey: drawn in the colour of the icons of the sheets
const modeMask = computed(() => `url("${assetUrl('boxes', `${modeIcon(modes.value[0])}.svg`)}")`);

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
    (isLine.value ? lineTitle(props.feature) : props.feature.name) ||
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
    { label: $gettext('Season', 'Public transport'), value: season && seasons[season] },
    // as OpenStreetMap writes them ("Mo-Fr 08:35-20:05"): the timetable says more, when there is one
    {
      label: $gettext('Opening hours', 'Public transport'),
      value: hasTimetable.value ? null : feature.opening_hours,
    },
    { label: $gettext('Frequency', 'Public transport'), value: formatInterval(feature.interval) },
    { label: $gettext('Service', 'Public transport'), value: services[feature.service ?? ''] },
    {
      label: $gettext('Lines', 'Public transport'),
      // the timetable has them, when there is one
      value: isLine.value || hasTimetable.value ? null : splitLines(feature.lines).join(', '),
    },
  ].filter((fact) => fact.value);
});

// the network, with its site, then the company that runs the line for it
const networks = computed(() => {
  const { network, operator, network_website: site } = props.feature;
  return [
    { name: network, url: safeWebsite(site) },
    { name: operator, url: network ? null : safeWebsite(site) },
  ].filter(({ name }, index) => name && !(index && name === network)) as { name: string; url: string | null }[];
});
const website = computed(() => safeWebsite(props.feature.website));
const openStreetMapUrl = computed(() => {
  const relation = splitLines(props.feature.rels)[0];
  return isLine.value && /^\d+$/.test(relation ?? '')
    ? `https://www.openstreetmap.org/relation/${relation}`
    : 'https://www.openstreetmap.org/copyright';
});

// --- the timetable ---

const date = ref(isoDate(new Date()));
const loading = ref(false);
const error = ref<string | null>(null);
const stopSchedule = shallowRef<StopSchedules | null>(null);
const lineSchedule = shallowRef<LineSchedules | null>(null);
const answer = computed(() => lineSchedule.value ?? stopSchedule.value);

const period = computed((): [string, string] | null =>
  answer.value ? [answer.value.first_day, answer.value.last_day] : null
);
// the API stops at the last day it has whole
const isCut = computed(() => !!period.value && period.value[1] < addDays(period.value[0], 6));

// the whole week, or a day of it: kept from a week, a line or a stop to another, where it has a service
const day = ref<number | null>(null);
const trips = computed((): { days: number[]; on_demand: boolean }[] => [
  ...(lineSchedule.value?.directions.flatMap((direction) => direction.trips) ?? []),
  ...(stopSchedule.value?.lines.flatMap((line) => line.departures) ?? []),
]);
const serviceDays = computed(() => new Set(trips.value.flatMap(({ days }) => days)));
const shownDay = computed(() => (day.value && serviceDays.value.has(day.value) ? day.value : null));

const nextSearched = ref(false);

// the tiles give the id of those that Navitia has: nothing is asked for the others
const hasTimetable = computed(() => !!props.feature.navitia_id);
// not the same as no service: Navitia does not have the line or the stop, or not that week yet
const unknownTimetable = computed(() => $gettext('Unknown timetable'));
// whose timetable it is: to notice a line that is not the one of the map
const navitiaLine = computed(() => {
  const line = lineSchedule.value?.line;
  return line ? [line.network, line.code, line.name].filter(Boolean).join(' · ') : '';
});

const hasService = computed(() => trips.value.length > 0);
const hasOnDemand = computed(() =>
  trips.value.some(({ on_demand, days }) => on_demand && (!shownDay.value || days.includes(shownDay.value)))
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
// another line or stop in the same card: the timetable of this week again
watch(
  () => props.feature,
  () => (date.value = isoDate(new Date()))
);
watch([() => props.feature, date], () => load(), { immediate: true });
onBeforeUnmount(() => {
  lastRequest++;
  emit('closed');
});

// --- the documents the stops lead to ---

const sections = computed(() => {
  const linked = answer.value?.associations;
  if (!linked) return [];
  // the lists of routes and outings filter on the waypoints near the stops
  const query = { w: linked.waypoint_ids.join(',') };
  const list = (name: string) => (linked.waypoint_ids.length ? { name, query } : null);
  return [
    {
      type: 'waypoint' as const,
      title: isLine.value ? $gettext('Waypoints linked to this line') : $gettext('Waypoints linked to this stop'),
      items: linked.waypoints.map((item) => ({
        ...item,
        note: `${item.distance.toLocaleString($language.current?.replace('_', '-'))} km`,
      })),
      all: null,
      allLabel: '',
    },
    {
      type: 'route' as const,
      title: isLine.value
        ? $gettext('Routes you can reach from this line')
        : $gettext('Routes you can reach from this stop'),
      items: linked.routes,
      all: list('routes'),
      allLabel: $gettext('See all routes'),
    },
    {
      type: 'outing' as const,
      title: $gettext('Recent outings'),
      items: linked.outings.map((item) => ({
        ...item,
        note: formatDay(item.date_end, $language.current?.replace('_', '-')),
      })),
      all: list('outings'),
      allLabel: $gettext('See all outings'),
    },
  ].filter((section) => section.items.length);
});

const shortcuts = computed(() => {
  const labels = { waypoint: null, route: $gettext('Routes'), outing: $gettext('Outings') };
  return sections.value.flatMap(({ type }) => (labels[type] ? [{ type, label: labels[type] }] : []));
});
const showSection = (type: string) =>
  document.getElementById(`transport-${type}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
</script>

<style scoped>
.transport-sheet {
  /* the muted texts, as in the panel of /map */
  --panel-muted: var(--c2c-grey);
}

@media screen {
  html[data-theme='dark'] .transport-sheet {
    --panel-muted: var(--app-text-muted);
  }
}

.transport-mode {
  width: 1.25rem;
  height: 1.25rem;
  background: currentcolor;
  mask: center / contain no-repeat;
}

/* as the facts of the documents (DocumentSheet.vue), for longer values */
.transport-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.5rem;
  margin: 0;
  padding: 0.5rem 0.7rem;
  border-radius: 10px;
  background: var(--c2c-white-ter);

  div {
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-end;
  }

  dt {
    color: var(--c2c-grey-dark);
    font-size: 0.72rem;
    line-height: 1.2;
  }

  dd {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
}

.transport-sections {
  font-size: 0.9rem;
  text-align: left;

  .panel-section + .panel-section {
    margin-top: 0.75rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--c2c-grey-lighter);
  }
}

.transport-schedule-title {
  flex: 1;
}

.transport-message {
  padding: 0.5rem 0;
  color: var(--panel-muted);
  text-align: center;
}

.transport-next {
  display: block;
  margin: 0 auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-primary-text);
  cursor: pointer;
  font: inherit;

  &:hover {
    text-decoration: underline;
  }
}

.transport-networks a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--c2c-grey-light);

  &:hover {
    color: var(--c2c-link-text);
  }
}

.transport-shortcuts {
  display: inline-flex;
  gap: 0.75rem;
  margin-left: 0.75rem;

  button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    font: inherit;
    cursor: pointer;
  }

  svg {
    font-size: 0.7em;
  }
}

/* the operator's own timetable, and where this one comes from: in sight, and quiet */
.transport-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.1rem 1rem;
  margin-top: 0.5rem;

  svg {
    font-size: 0.7em;
  }

  span {
    color: var(--panel-muted);
    font-size: 0.8rem;
  }

  span a {
    color: inherit;
    text-decoration: underline;
  }
}

.transport-source {
  margin-top: 0.4rem;
  color: var(--panel-muted);
  font-size: 0.8rem;
}
</style>
