<template>
  <!-- the timetable of a line as its operator prints it: the stops one under the other, a column per trip, the trips
       that run on the same days together -->
  <div>
    <div v-if="directions.length > 1" class="transport-directions" role="group" :aria-label="$gettext('Directions')">
      <button
        v-for="(item, index) of directions"
        :key="index"
        type="button"
        class="transport-direction"
        :class="{ 'is-active': item === direction }"
        :aria-pressed="item === direction"
        @click="selected = index"
      >
        <fa-icon icon="arrow-right" /> {{ directionNames[index] }}
      </button>
    </div>
    <p v-else-if="direction?.direction" class="transport-only-direction">
      <fa-icon icon="arrow-right" /> {{ directionNames[0] }}
    </p>

    <div v-if="direction" class="transport-scroll" tabindex="0" role="region" :aria-label="$gettext('Timetable')">
      <table class="transport-trips">
        <thead>
          <!-- a day alone is said by the filter -->
          <tr v-if="!day">
            <th scope="col">{{ $gettext('Stops', 'Public transport') }}</th>
            <th
              v-for="group of groups"
              :key="group.key"
              :colspan="group.items.length"
              scope="colgroup"
              class="is-group-start"
            >
              <span class="transport-days">{{ daysLabel(group.days) }}</span>
            </th>
          </tr>
          <tr v-if="onDemand">
            <td />
            <template v-for="group of groups" :key="group.key">
              <td v-for="(trip, index) of group.items" :key="index" :class="{ 'is-group-start': !index }">
                <fa-icon v-if="trip.on_demand" icon="phone" :title="$gettext('On demand')" />
              </td>
            </template>
          </tr>
        </thead>
        <tbody>
          <template v-for="(row, rowIndex) of shownRows" :key="row.index">
            <tr v-if="!condensed && row.town && row.town !== shownRows[rowIndex - 1]?.town" class="transport-town">
              <th scope="rowgroup">{{ row.town }}</th>
              <td :colspan="trips.length" />
            </tr>
            <tr>
              <th scope="row">
                <template v-if="condensed && row.town">{{ row.town }}</template>
                <small v-if="condensed && row.town">{{ row.name }}</small>
                <template v-else>{{ row.name }}</template>
              </th>
              <template v-for="group of groups" :key="group.key">
                <td
                  v-for="(trip, index) of group.items"
                  :key="index"
                  :class="{
                    'is-group-start': !index,
                    'is-on-demand': trip.on_demand,
                    'is-skipped': !trip.times[row.index],
                  }"
                >
                  {{ trip.times[row.index] ?? '–' }}
                </td>
              </template>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <button v-if="canCondense" type="button" class="transport-all-stops" @click="allStops = !allStops">
      {{ allStops ? $gettext('Show one stop per town') : $gettext('Show the %{n} stops', { n: rows.length }) }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import type { LineSchedules } from '@/js/apis/transport-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatWeekdays, groupByDays, splitTown } from '@/js/transport-utils';

const props = defineProps<{
  schedule: LineSchedules;
  /** Only the trips of a day of the week (1 for Monday) */
  day?: number | null;
}>();
const { $gettext, $language } = useGlobalProperties();

const daysLabel = (days: number[]) => formatWeekdays(days, $language.current) ?? $gettext('Every day');

// the trips of a day alone, all of them otherwise
const tripsOf = (direction: LineSchedules['directions'][number] | undefined) =>
  (direction?.trips ?? []).filter((trip) => !props.day || trip.days.includes(props.day));

const directions = computed(() => props.schedule.directions.filter((direction) => direction.trips.length));
const selected = ref(0);
const allStops = ref(false);
// the same direction from a week to the next, but not from a line to another
watch(
  () => props.schedule.line.line_id,
  () => {
    selected.value = 0;
    allStops.value = false;
  }
);
const direction = computed(() => directions.value[selected.value] ?? directions.value[0]);
// the town alone, unless the directions end in the same one
const directionNames = computed(() => {
  const ends = directions.value.map((item) => splitTown(item.direction));
  const towns = ends.map(({ name, town }) => town ?? name);
  return ends.map(({ name, town }, index) =>
    town && towns.filter((other) => other === towns[index]).length > 1 ? `${town}, ${name}` : towns[index]
  );
});

const trips = computed(() => tripsOf(direction.value));
const groups = computed(() =>
  props.day ? [{ key: 'day', days: [props.day], items: trips.value }] : groupByDays(trips.value)
);
const onDemand = computed(() => trips.value.some((trip) => trip.on_demand));

// without the stops where no trip calls
const rows = computed(() =>
  (direction.value?.stops ?? [])
    .map((stop, index) => ({
      ...splitTown(stop.label ?? stop.name),
      index,
      calls: trips.value.filter((trip) => trip.times[index]).length,
    }))
    .filter(({ calls }) => calls)
);

// a stop per town, as a line crosses a valley: the two ends, and where most of the trips call in between
const townRows = computed(() => {
  const towns: (typeof rows.value)[] = [];
  for (const row of rows.value) {
    const town = towns.at(-1);
    if (row.town && town?.[0].town === row.town) town.push(row);
    else towns.push([row]);
  }
  return towns.map((town, index) => {
    if (index === 0) return town[0];
    if (index === towns.length - 1) return town.at(-1)!;
    return town.reduce((best, row) => (row.calls > best.calls ? row : best));
  });
});
// a line in one town, or with a few stops, is shown whole
const canCondense = computed(() => townRows.value.length > 2 && rows.value.length - townRows.value.length > 3);
const condensed = computed(() => canCondense.value && !allStops.value);
const shownRows = computed(() => (condensed.value ? townRows.value : rows.value));
</script>

<style scoped>
.transport-directions {
  display: flex;
  gap: 0.25rem;
  margin-bottom: 0.5rem;
}

.transport-direction {
  flex: 1;
  min-width: 0;
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--app-border);
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;

  &:hover {
    background: var(--c2c-hover-background);
  }

  &.is-active {
    border-color: var(--c2c-primary);
    color: var(--c2c-primary-text);
    font-weight: bold;
  }
}

.transport-only-direction {
  margin-bottom: 0.35rem;
}

/* the days and the names of the stops stay in sight while the times scroll */
.transport-scroll {
  max-height: min(24rem, 50vh);
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--app-border);
  border-radius: 6px;
}

.transport-trips {
  /* sticky cells lose their borders when they are collapsed */
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;

  th,
  td {
    padding: 0.25rem 0.45rem;
    background: var(--app-surface);
  }

  td {
    text-align: center;
    white-space: nowrap;
  }

  thead {
    position: sticky;
    z-index: 2;
    top: 0;

    th,
    td {
      background: var(--c2c-white-ter);
    }

    td {
      padding-top: 0;
      color: var(--c2c-grey-dark);
      font-size: 0.75rem;
    }
  }

  tr > :first-child {
    position: sticky;
    z-index: 1;
    left: 0;
    min-width: 7rem;
    max-width: 11rem;
    font-weight: normal;
    line-height: 1.25;
    text-align: left;
    overflow-wrap: break-word;
  }

  thead th {
    font-weight: bold;
    text-align: center;
    vertical-align: bottom;
  }

  tbody tr:hover > * {
    background: var(--c2c-hover-background);
  }

  .is-group-start {
    border-left: 1px solid var(--app-border);
  }

  .is-on-demand {
    font-style: italic;
  }

  .is-skipped {
    color: var(--c2c-grey-light);
  }
}

.transport-trips small {
  display: block;
  color: var(--panel-muted);
  font-size: 0.75rem;
}

.transport-trips .transport-town > * {
  padding-top: 0.5rem;
  font-weight: bold;
}

.transport-all-stops {
  padding: 0.25rem 0;
  border: 0;
  background: none;
  color: var(--c2c-primary-text);
  font: inherit;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

/* of a group wider than the view, the days stay in sight too */
.transport-days {
  position: sticky;
  left: 7.5rem;
  display: inline-block;
  color: var(--c2c-primary-text);
}
</style>
