<template>
  <!-- the journey found by the check of the route: its steps, to see it on the map or to change it on the route page -->
  <div v-if="steps" class="card-itinevert-journey">
    <p v-for="leg of legs" :key="leg.name" class="card-itinevert-journey-leg">
      <span class="card-itinevert-journey-name">{{ leg.name }}</span>
      <span class="card-itinevert-journey-time">{{ formatMinutes(leg.start) }}</span>
      <span class="card-itinevert-journey-steps">
        <template v-for="(step, index) of leg.steps" :key="index">
          <span
            v-if="step.kind === 'walk'"
            class="card-itinevert-journey-walk"
            :title="$gettext('%{minutes} min of walk', { minutes: String(step.minutes) })"
          >
            <fa-icon icon="person-walking" aria-hidden="true" />
            <span>{{ step.minutes }}′</span>
          </span>
          <span
            v-else
            class="card-itinevert-journey-line"
            :style="{ backgroundColor: step.color, color: step.textColor }"
            :title="lineTitle(step)"
            >{{ step.label }}</span
          >
        </template>
      </span>
      <span class="card-itinevert-journey-time">{{ formatMinutes(leg.end) }}</span>
    </p>
    <span class="card-itinevert-journey-actions">
      <button
        type="button"
        class="button is-small is-info"
        :class="{ 'is-light': !isShown }"
        @click.prevent.stop="showJourneyOnMap(documentId!)"
      >
        <fa-icon icon="map-marked-alt" aria-hidden="true" />
        <span>{{ $gettext('See on the map') }}</span>
      </button>
      <button type="button" class="button is-small is-info is-light" @click.prevent.stop="openTrip">
        <fa-icon icon="route" aria-hidden="true" />
        <span>{{ $gettext('See the trip') }}</span>
      </button>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { checkSteps, type JourneyStep } from '@/js/itinevert-journey';
import { formatMinutes } from '@/js/itinevert-search';
import { tripQueryValue, TRIP_QUERY_KEY, TRIP_STATE_KEY } from '@/js/trip-prefill';

const props = defineProps<{ documentId?: number }>();

const { $gettext } = useGlobalProperties();
const router = useRouter();
const { routeCheck, shownRoute, showJourneyOnMap } = useItinevertSearch();

const answer = computed(() => routeCheck(props.documentId)?.answer ?? null);
const steps = computed(() => {
  const found = answer.value && checkSteps(answer.value);
  return found?.outbound ? found : null;
});
const isShown = computed(() => shownRoute.value === props.documentId);

/** The outbound and the return: from the address to the access waypoint, and back */
const legs = computed(() => {
  const check = answer.value;
  if (!check || !steps.value) {
    return [];
  }
  const legs = [
    { name: $gettext('Outbound'), start: check.outbound!.departure, end: check.arrival!, steps: steps.value.outbound! },
  ];
  if (steps.value.return && check.return && check.departure !== null) {
    legs.push({
      name: $gettext('Return'),
      start: check.departure,
      end: check.return.arrival,
      steps: steps.value.return,
    });
  }
  return legs;
});

function lineTitle(step: Extract<JourneyStep, { kind: 'line' }>): string {
  const line = [step.mode, step.label].filter(Boolean).join(' ');
  const towards = step.direction ? ` (${$gettext('towards')} ${step.direction})` : '';
  return `${line}${towards}: ${formatMinutes(step.departure)} ${step.from ?? ''} → ${formatMinutes(step.arrival)} ${step.to ?? ''}`;
}

/** The route page, its trip planner filled with the address, the date, the access and the time of this journey */
function openTrip() {
  const check = answer.value;
  if (!check?.outbound || props.documentId === undefined) {
    return;
  }
  void router.push({
    name: 'route',
    params: { id: props.documentId },
    query: {
      [TRIP_QUERY_KEY]: tripQueryValue({
        lon: check.lon,
        lat: check.lat,
        date: check.date,
        time: check.outbound.departure,
        waypoint: check.waypoint,
      }),
    },
    hash: '#public-transport',
    // the journeys found: the planner shows them, without asking them again (a copy: the state is cloned)
    state: { [TRIP_STATE_KEY]: JSON.parse(JSON.stringify(check)) as never },
  });
}
</script>

<style scoped>
/* the outbound and the return in columns: the name, the departure, the steps, the arrival; then the buttons, centred */
.card-itinevert-journey {
  display: grid;
  grid-template-columns: max-content max-content 1fr max-content;
  align-items: center;
  gap: 0.35rem 0.6rem;
  width: 100%;
  white-space: normal;
  font-variant-numeric: tabular-nums;
}

.card-itinevert-journey-leg {
  display: contents;
}

.card-itinevert-journey-name {
  color: var(--app-text-muted);
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.card-itinevert-journey-time {
  font-weight: 600;
}

.card-itinevert-journey-steps {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.4rem;
}

.card-itinevert-journey-walk {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--app-text-muted);
  font-size: 0.8rem;
}

/* the code of the line in its colours, as on the signs of the networks */
.card-itinevert-journey-line {
  padding: 0 0.4rem;
  border-radius: 3px;
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.6;
}

.card-itinevert-journey-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
  grid-column: 1 / -1;
  margin-top: 0.15rem;

  .button {
    gap: 0.35rem;
  }
}
</style>
