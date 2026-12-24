<template>
  <form class="conditions-controls" role="search" @submit.prevent>
    <div class="control-row">
      <label class="control-field search-field">
        <span class="control-label">{{ $gettext('Filter by name') }}</span>
        <input
          class="input is-small"
          type="search"
          data-test="text-filter"
          :value="state.text"
          @input="set({ text: ($event.target as HTMLInputElement).value })"
        />
      </label>
      <button
        type="button"
        class="button is-small options-toggle"
        data-test="options-toggle"
        :aria-expanded="optionsShown"
        @click="optionsShown = !optionsShown"
      >
        <fa-icon icon="filter" />
        <span class="ml-1">{{ $gettext('Options') }}</span>
        <span v-if="filterCount" class="tag is-primary ml-1">{{ filterCount }}</span>
      </button>
    </div>

    <div class="options" :class="{ 'is-shown': optionsShown }">
      <fieldset class="group-fields">
        <legend class="is-sr-only">{{ $gettext('Filters') }}</legend>
        <label class="control-field">
          <span class="control-label">{{ $gettext('Country') }}</span>
          <span class="select is-small">
            <select data-test="country" :value="state.country" @change="set({ country: value($event) })">
              <option value="">{{ $gettext('All') }}</option>
              <option v-for="country of countries" :key="country.code" :value="country.code">{{ country.name }}</option>
            </select>
          </span>
        </label>
        <label class="control-field">
          <span class="control-label">{{ $gettext('Maximum danger') }}</span>
          <span class="select is-small">
            <select data-test="max-danger" :value="state.maxDanger ?? ''" @change="set({ maxDanger: number($event) })">
              <option value="">{{ $gettext('Any') }}</option>
              <option v-for="level of 5" :key="level" :value="level">{{ level }}</option>
            </select>
          </span>
        </label>
        <label class="control-field">
          <span class="control-label">{{ $gettext('Minimum new snow (cm)') }}</span>
          <input
            class="input is-small number-input"
            type="number"
            min="1"
            step="5"
            inputmode="numeric"
            data-test="min-snow"
            :value="state.minSnow ?? ''"
            @change="set({ minSnow: positive($event, 1000) })"
          />
        </label>
        <label class="control-field">
          <span class="control-label">{{ $gettext('Within (km)') }}</span>
          <input
            class="input is-small number-input"
            type="number"
            min="1"
            step="10"
            inputmode="numeric"
            data-test="max-km"
            :value="state.maxKm ?? ''"
            :aria-describedby="needsPosition ? positionNoteId : undefined"
            @change="set({ maxKm: positive($event, 10000) })"
          />
        </label>
      </fieldset>

      <fieldset class="group-fields">
        <legend class="is-sr-only">{{ $gettext('Snow figures') }}</legend>
        <label class="control-field">
          <span class="control-label">{{ $gettext('New snow over', 'number of days') }}</span>
          <span class="select is-small">
            <select data-test="window" :value="state.window" @change="set({ window: Number(value($event)) })">
              <option v-for="n of MAX_WINDOW" :key="n" :value="n">{{ $ngettext('%{n} day', '%{n} days', n) }}</option>
            </select>
          </span>
        </label>
        <label class="control-field">
          <span class="control-label">{{ $gettext('Comparison altitude') }}</span>
          <span class="select is-small">
            <select data-test="altitude" :value="state.altitude" @change="set({ altitude: Number(value($event)) })">
              <option v-for="altitude of ALTITUDES" :key="altitude" :value="altitude">{{ altitude }} m</option>
            </select>
          </span>
        </label>
      </fieldset>

      <!-- the columns that are not in the table of a narrow screen are still sorted by -->
      <div v-if="showSort" class="group-fields">
        <label class="control-field">
          <span class="control-label">{{ $gettext('Sort by') }}</span>
          <span class="select is-small">
            <select data-test="sort" :value="state.sort" @change="sortSelected">
              <option v-for="key of SORT_KEYS" :key="key" :value="key">{{ labels[key] }}</option>
            </select>
          </span>
        </label>
        <button
          type="button"
          class="button is-small"
          data-test="direction"
          :title="directionLabel"
          @click="set({ direction: state.direction === 'asc' ? 'desc' : 'asc' })"
        >
          <fa-icon :icon="state.direction === 'asc' ? 'sort-amount-down-alt' : 'sort-amount-down'" />
          <span class="is-sr-only">{{ directionLabel }}</span>
        </button>
      </div>

      <div class="group-fields">
        <span class="check-field">
          <input
            id="conditions-grouped"
            class="switch is-rounded is-info is-small"
            type="checkbox"
            data-test="grouped"
            :checked="state.grouped"
            @change="set({ grouped: ($event.target as HTMLInputElement).checked })"
          />
          <label for="conditions-grouped">{{ $gettext('Group regions sharing a bulletin') }}</label>
        </span>
        <button
          v-if="!hasPosition"
          type="button"
          class="button is-small"
          data-test="position"
          @click="emit('position')"
        >
          <fa-icon icon="location-crosshairs" />
          <span class="ml-1">{{ $gettext('Use my position') }}</span>
        </button>
      </div>
    </div>

    <p v-if="needsPosition" :id="positionNoteId" class="is-size-7 position-note" data-test="needs-position">
      {{ $gettext('The distance needs your position: it is not applied without it.') }}
    </p>
    <p v-if="positionError" class="is-size-7 has-text-danger" role="alert">{{ positionError }}</p>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, useId, type PropType } from 'vue';

import {
  ALTITUDE_STEP,
  FIRST_DIRECTION,
  MAX_ALTITUDE,
  MAX_WINDOW,
  MIN_ALTITUDE,
  SORT_KEYS,
  type SortKey,
} from './conditions';
import type { ViewState } from './conditions-query';
import { sortLabels } from './sort-labels';

import { useGlobalProperties } from '@/js/composables/global-properties';

const ALTITUDES = Array.from(
  { length: (MAX_ALTITUDE - MIN_ALTITUDE) / ALTITUDE_STEP + 1 },
  (_, i) => MIN_ALTITUDE + i * ALTITUDE_STEP
);

const props = defineProps({
  state: {
    type: Object as PropType<ViewState>,
    required: true,
  },
  countries: {
    type: Array as PropType<{ code: string; name: string }[]>,
    required: true,
  },
  hasPosition: {
    type: Boolean,
    default: false,
  },
  positionError: {
    type: String,
    default: undefined,
  },
  // columns are hidden: a list of them to sort by
  showSort: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits<{ update: [patch: Partial<ViewState>]; position: [] }>();

const { $gettext } = useGlobalProperties();

const set = (patch: Partial<ViewState>) => emit('update', patch);

const optionsShown = ref(false);
const positionNoteId = useId();

const labels = computed(() => sortLabels($gettext));
const directionLabel = computed(() =>
  props.state.direction === 'asc' ? $gettext('Ascending order') : $gettext('Descending order')
);

const needsPosition = computed(
  () => !props.hasPosition && (props.state.maxKm !== null || props.state.sort === 'distance')
);
const filterCount = computed(
  () =>
    [props.state.country, props.state.maxDanger, props.state.minSnow, props.state.maxKm].filter((filter) => !!filter)
      .length
);

const value = (event: Event) => (event.target as HTMLSelectElement | HTMLInputElement).value;
const number = (event: Event) => (value(event) ? Number(value(event)) : null);
// a positive whole number up to max, else no filter
function positive(event: Event, max: number) {
  const n = Math.round(Number(value(event)));
  return n >= 1 ? Math.min(n, max) : null;
}

function sortSelected(event: Event) {
  const sort = value(event) as SortKey;
  set({ sort, direction: FIRST_DIRECTION[sort] });
}
</script>

<style scoped>
@import '@/assets/css/media.css';

.conditions-controls {
  margin-bottom: 0.75rem;
}

.control-row,
.options,
.group-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem 0.75rem;
}

.options {
  margin-top: 0.5rem;
  column-gap: 2rem;
}

/* a fieldset has a border and a minimum width of its own */
fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.control-field {
  display: flex;
  flex-direction: column;
}

/* not as wide as its label: the arrow of the list stays on it */
.control-field .select {
  align-self: flex-start;
}

.control-label {
  font-size: var(--c2c-size-7);
  font-weight: bold;
}

.search-field {
  flex: 1 1 12rem;
  max-width: 20rem;
}

.number-input {
  width: 8.5rem;
}

.check-field {
  display: flex;
  align-items: center;
  min-height: 2.25em;
}

.position-note {
  color: var(--app-text-muted);
}

.options-toggle {
  display: none;
}

/* on a phone the options are behind a button, the table first */
@media screen and (--c2c-phone) {
  .options-toggle {
    display: inline-flex;
  }

  .options:not(.is-shown) {
    display: none;
  }

  .search-field {
    flex: 1;
  }
}
</style>
