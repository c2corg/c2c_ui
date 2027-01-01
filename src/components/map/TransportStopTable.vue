<template>
  <!-- the departures of a stop as they are posted at the stop: line by line, the days that have the same times together.
       With many lines, a row for each: its first and last departures, and its times when it is opened -->
  <ul class="transport-departures" :class="{ 'is-compact': compact }">
    <li v-for="(line, lineIndex) of shownLines" :key="line.key">
      <component
        :is="line.few ? 'div' : 'button'"
        v-if="compact"
        :type="line.few ? undefined : 'button'"
        class="transport-departures-row"
        :aria-expanded="line.few ? undefined : opened.has(line.key)"
        @click="!line.few && toggle(line.key)"
      >
        <transport-badge :label="line.code ?? ''" :mode="severalModes ? line.mode : undefined" :colour="line.colour" />
        <span class="transport-departures-direction">
          <template v-if="line.direction">
            <fa-icon icon="arrow-right" /> {{ line.direction.town ?? line.direction.name }}
          </template>
        </span>
        <span class="transport-departures-summary">
          {{ line.summary }}
          <small v-if="!day">{{ daysLabel(line.days) }}</small>
        </span>
        <fa-icon
          :icon="opened.has(line.key) ? 'chevron-down' : 'chevron-right'"
          fixed-width
          :class="{ 'has-nothing-to-open': line.few }"
        />
      </component>
      <div v-else class="transport-departures-line">
        <transport-badge :label="line.code ?? ''" :mode="severalModes ? line.mode : undefined" :colour="line.colour" />
        <span v-if="line.direction">
          <fa-icon icon="arrow-right" /> {{ line.direction.town ?? line.direction.name }}
          <small v-if="line.direction.town && line.direction.town !== line.direction.name">{{
            line.direction.name
          }}</small>
        </span>
      </div>
      <dl v-if="!compact || (opened.has(line.key) && !line.few)">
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
  <button v-if="compact && lines.length > ROWS" type="button" class="transport-more-lines" @click="all = !all">
    {{ all ? $gettext('Show fewer') : $gettext('%{n} more…', { n: lines.length - ROWS }) }}
  </button>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';

import TransportBadge from './TransportBadge.vue';

import type { StopSchedules } from '@/js/apis/transport-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatWeekdays, normalizeColour, sameTimesByDays, splitTown } from '@/js/transport-utils';

// the departures of a day that are shown at once: a line in town has more than a hundred
const MANY = 24;
// the lines (each way) whose times are all shown at once: beyond, the documents under them would be out of reach
const OPEN_LINES = 3;
const ROWS = 6;
// the departures of a day that hold in the row of a line
const FEW = 3;

const props = defineProps<{
  schedule: StopSchedules;
  /** Only the departures of a day of the week (1 for Monday) */
  day?: number | null;
}>();
const { $gettext, $language } = useGlobalProperties();

const daysLabel = (days: number[]) => formatWeekdays(days, $language.current) ?? $gettext('Every day');

type Departures = StopSchedules['lines'][number]['departures'];
// all in the row: nothing more to open
const isFew = (departures: Departures) =>
  !!props.day && departures.length <= FEW && !departures.some(({ on_demand }) => on_demand);
const summary = (departures: Departures) =>
  isFew(departures)
    ? departures.map(({ time }) => time).join('  ')
    : [...new Set([departures[0].time, departures.at(-1)!.time])].join(' – ');

const lines = computed(() =>
  props.schedule.lines
    .map((line) => ({
      ...line,
      departures: line.departures.filter(({ days }) => !props.day || days.includes(props.day)),
    }))
    .filter((line) => line.departures.length)
    .map((line) => ({
      key: `${line.code}|${line.direction}`,
      departures: line.departures,
      few: isFew(line.departures),
      summary: summary(line.departures),
      days: [...new Set(line.departures.flatMap(({ days }) => days))].sort(),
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

// of the stop, not of the day: the rows do not change when the day does
const compact = computed(() => props.schedule.lines.length > OPEN_LINES);
const all = ref(false);
const shownLines = computed(() => (compact.value && !all.value ? lines.value.slice(0, ROWS) : lines.value));

// several at once, to compare them; still open on another day or another week
const opened = reactive(new Set<string>());
const toggle = (key: string) => (opened.has(key) ? opened.delete(key) : opened.add(key));
watch(
  () => props.schedule.stop_area?.id,
  () => {
    opened.clear();
    all.value = false;
  }
);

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

.transport-departures.is-compact > li + li {
  margin-top: 0;
  padding-top: 0;
}

.transport-departures .transport-departures-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 2.6rem;
  color: inherit;
  text-align: left;

  &:is(button):hover {
    background: var(--c2c-white-ter);
    text-decoration: none;
  }

  > svg {
    color: var(--panel-muted);
    font-size: 0.75em;
  }
}

.transport-departures-row > .has-nothing-to-open {
  visibility: hidden;
}

.transport-departures-direction {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: bold;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transport-departures-summary {
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  text-align: right;
  white-space: pre;

  small {
    display: block;
    color: var(--panel-muted);
  }
}

.is-compact dl {
  padding-bottom: 0.5rem;
}

.transport-more-lines {
  margin-top: 0.25rem;
}

.transport-more-lines,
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
