<template>
  <!-- the departures of a stop as they are posted at the stop: line by line, the days that have the same times together -->
  <ul class="transport-departures">
    <li v-for="(line, lineIndex) of lines" :key="lineIndex">
      <div class="transport-departures-line">
        <transport-badge :label="line.code ?? ''" :mode="severalModes ? line.mode : undefined" :colour="line.colour" />
        <span v-if="line.direction">
          <fa-icon icon="arrow-right" /> {{ line.direction.town ?? line.direction.name }}
          <small v-if="line.direction.town && line.direction.town !== line.direction.name">{{
            line.direction.name
          }}</small>
        </span>
      </div>
      <dl>
        <div v-for="group of line.groups" :key="group.key">
          <dt>{{ daysLabel(group.days) }}</dt>
          <dd>
            <button
              v-if="group.items.length > MANY && !unfolded.has(`${lineIndex}:${group.key}`)"
              type="button"
              @click="unfolded.add(`${lineIndex}:${group.key}`)"
            >
              {{ group.items[0].time }} – {{ group.items.at(-1)!.time }} ·
              {{ $gettext('%{n} departures', { n: group.items.length }) }}
            </button>
            <template v-else>
              <span
                v-for="(departure, index) of group.items"
                :key="index"
                class="transport-time"
                :class="{ 'is-on-demand': departure.on_demand }"
                >{{ departure.time }}<fa-icon v-if="departure.on_demand" icon="phone" :title="$gettext('On demand')"
              /></span>
            </template>
          </dd>
        </div>
      </dl>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';

import TransportBadge from './TransportBadge.vue';

import type { StopSchedules } from '@/js/apis/transport-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatWeekdays, normalizeColour, sameTimesByDays, splitTown } from '@/js/transport-utils';

// the departures of a day that are shown at once: a line in town has more than a hundred
const MANY = 24;

const props = defineProps<{
  schedule: StopSchedules;
  /** Only the departures of a day of the week (1 for Monday) */
  day?: number | null;
}>();
const { $gettext, $language } = useGlobalProperties();

const daysLabel = (days: number[]) => formatWeekdays(days, $language.current) ?? $gettext('Every day');

const lines = computed(() =>
  props.schedule.lines
    .map((line) => ({
      ...line,
      departures: line.departures.filter(({ days }) => !props.day || days.includes(props.day)),
    }))
    .filter((line) => line.departures.length)
    .map((line) => ({
      code: line.code,
      direction: line.direction ? splitTown(line.direction) : null,
      // Navitia calls the buses of the long distance coaches
      mode: (line.mode ?? '').toLowerCase().replace('coach', 'bus'),
      colour: normalizeColour(line.color ? `#${line.color}` : '', '#4a5568'),
      groups: props.day
        ? [{ key: 'day', days: [props.day], items: line.departures }]
        : sameTimesByDays(line.departures),
    }))
);

// said by the title of the card, when there is only one
const severalModes = computed(() => new Set(lines.value.map((line) => line.mode)).size > 1);

const unfolded = reactive(new Set<string>());
watch(
  () => [props.schedule, props.day],
  () => unfolded.clear()
);
</script>

<style scoped>
.transport-departures > li + li {
  margin-top: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--app-border);
}

.transport-departures-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.25rem;
  font-weight: bold;
}

.transport-departures-line small {
  margin-left: 0.25rem;
  color: var(--panel-muted);
  font-weight: normal;
}

.transport-departures dl > div {
  display: flex;
  gap: 0.5rem;
  padding: 0.1rem 0.25rem;
}

.transport-departures dt {
  flex: 0 0 7.5rem;
  color: var(--panel-muted);
}

.transport-departures dd {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0 0.75rem;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}

.transport-departures button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-primary-text);
  font: inherit;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.transport-time.is-on-demand {
  font-style: italic;

  :deep(svg) {
    margin-left: 0.2rem;
    color: var(--panel-muted);
    font-size: 0.7em;
  }
}
</style>
