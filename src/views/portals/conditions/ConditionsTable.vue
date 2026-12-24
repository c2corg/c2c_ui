<template>
  <table class="conditions-table">
    <caption class="is-sr-only">
      {{
        $gettext('Avalanche danger and snow by region')
      }}
    </caption>
    <thead>
      <tr>
        <th scope="col" rowspan="2" class="col-star">
          <span class="is-sr-only">{{ $gettext('My massifs') }}</span>
        </th>
        <sort-header v-bind="header('name')" rowspan="2" class="col-region">{{ labels.name }}</sort-header>
        <sort-header v-bind="header('danger')" rowspan="2" class="col-danger">{{ labels.danger }}</sort-header>
        <sort-header
          v-if="columns.trend"
          v-bind="header('trend')"
          rowspan="2"
          class="col-trend"
          :title="$gettext('Evolution of the danger after the day of the bulletin')"
        >
          {{ labels.trend }}
        </sort-header>
        <sort-header v-if="columns.problems" v-bind="header('problems')" rowspan="2" class="col-problems">
          {{ labels.problems }}
        </sort-header>
        <sort-header v-if="columns.aspects" v-bind="header('aspects')" rowspan="2" class="col-aspects">
          {{ labels.aspects }}
        </sort-header>
        <sort-header v-bind="header('snow')" rowspan="2" class="col-snow">
          {{ labels.snow }}
          <span class="unit">{{ $ngettext('%{n} day', '%{n} days', days) }}</span>
        </sort-header>
        <th v-if="columns.depth" scope="colgroup" colspan="2" class="col-group">
          {{ $gettext('Snow depth') }} <span class="unit">(cm)</span>
        </th>
        <th v-if="columns.line" scope="colgroup" colspan="2" class="col-group">
          {{ $gettext('Snow line', 'lower limit of the snow cover') }} <span class="unit">(m)</span>
        </th>
        <sort-header v-if="columns.distance" v-bind="header('distance')" rowspan="2" class="col-distance">
          {{ labels.distance }}
        </sort-header>
        <th v-if="columns.links" scope="col" rowspan="2" class="col-links">
          <span class="is-sr-only">{{ $gettext('Official bulletin') }}</span>
        </th>
      </tr>
      <tr>
        <template v-if="columns.depth">
          <sort-header v-bind="header('depthN')" class="col-depth" :title="labels.depthN">N</sort-header>
          <sort-header v-bind="header('depthS')" class="col-depth" :title="labels.depthS">S</sort-header>
        </template>
        <template v-if="columns.line">
          <sort-header v-bind="header('lineN')" class="col-line" :title="labels.lineN">N</sort-header>
          <sort-header v-bind="header('lineS')" class="col-line" :title="labels.lineS">S</sort-header>
        </template>
      </tr>
    </thead>

    <tbody v-for="section of sections" :key="section.key" :data-section="section.key">
      <tr class="section-row">
        <th scope="colgroup" :colspan="columns.count">
          {{ section.title }}
          <span v-if="section.count" class="section-count">{{ section.count }}</span>
        </th>
      </tr>
      <conditions-row
        v-for="group of section.groups"
        :key="stableKey(group)"
        :group="group"
        :columns="columns"
        :open="openRows.has(`${section.key}/${stableKey(group)}`)"
        :common-date="commonDate"
        :starred="starred"
        :altitude="altitude"
        :unclamped="unclamped"
        :now="now"
        @toggle="emit('toggle', `${section.key}/${stableKey(group)}`)"
        @star="emit('star', $event)"
      />
      <tr v-if="!section.groups.length">
        <td :colspan="columns.count" class="no-row">
          {{ $gettext('No region matches these filters') }}
          <button type="button" class="button is-small ml-2" data-test="clear-filters" @click="emit('clear')">
            {{ $gettext('Clear the filters') }}
          </button>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import ConditionsRow from './ConditionsRow.vue';
import SortHeader from './SortHeader.vue';
import type { Columns } from './columns';
import { stableKey, type Group, type SortDirection, type SortKey } from './conditions';
import { sortLabels } from './sort-labels';

import { useGlobalProperties } from '@/js/composables/global-properties';

export type Section = { key: 'starred' | 'nearest' | 'all'; title: string; count?: string; groups: Group[] };

const props = defineProps({
  sections: {
    type: Array as PropType<Section[]>,
    required: true,
  },
  columns: {
    type: Object as PropType<Columns>,
    required: true,
  },
  sort: {
    type: String as PropType<SortKey>,
    required: true,
  },
  direction: {
    type: String as PropType<SortDirection>,
    required: true,
  },
  // the days of the new snow
  days: {
    type: Number,
    required: true,
  },
  altitude: {
    type: Number,
    required: true,
  },
  commonDate: {
    type: String as PropType<string | null>,
    default: null,
  },
  starred: {
    type: Object as PropType<ReadonlySet<string>>,
    required: true,
  },
  // the unfolded rows, as "section/row"
  openRows: {
    type: Object as PropType<ReadonlySet<string>>,
    required: true,
  },
  unclamped: {
    type: Boolean,
    default: false,
  },
  now: {
    type: Number,
    required: true,
  },
});

const emit = defineEmits<{ sort: [column: SortKey]; toggle: [row: string]; star: [id: string]; clear: [] }>();

const { $gettext } = useGlobalProperties();

const labels = computed(() => sortLabels($gettext));

const header = (column: SortKey) => ({
  column,
  sort: props.sort,
  direction: props.direction,
  onSort: (key: SortKey) => emit('sort', key),
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.conditions-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  color: var(--c2c-text);
  line-height: 1.4;
}

/* the header stays in view while the table scrolls with the page */
thead {
  position: sticky;
  top: var(--c2c-header-height);
  z-index: 2;
}

thead :deep(th) {
  padding: 0.3rem 0.35rem;
  background: var(--app-surface);
  color: var(--c2c-text);
  font-size: var(--c2c-size-7);
  font-weight: bold;
  text-align: center;
  vertical-align: bottom;
}

thead tr:last-child :deep(th),
thead tr:first-child :deep(th[rowspan]) {
  border-bottom: 2px solid var(--c2c-secondary);
}

thead :deep(.col-group) {
  border-bottom: 1px solid var(--app-border);
}

thead :deep(.col-region) {
  text-align: left;
}

.unit {
  display: block;
  color: var(--app-text-muted);
  font-weight: normal;
}

.col-group .unit {
  display: inline;
}

tbody :deep(td),
tbody :deep(th) {
  padding: 0.25rem 0.35rem;
  border-bottom: 1px solid var(--app-border);
  text-align: center;
  vertical-align: middle;
}

tbody :deep(th.col-region) {
  text-align: left;
}

/* the names, long ones and those of the groups, take the most room */
:deep(th.col-region) {
  width: 40%;
}

tbody :deep(.col-star) {
  width: 1.8rem;
  padding: 0.25rem 0.1rem;
}

tbody :deep(.conditions-row:hover > *) {
  background: var(--app-hover);
}

tbody :deep(.conditions-row.is-open > *) {
  border-bottom-color: transparent;
  background: var(--app-hover);
}

tbody :deep(.is-muted) {
  opacity: 0.45;
}

tbody :deep(.detail-row > td) {
  padding: 0.25rem 0.75rem;
  text-align: left;
  border-bottom: 2px solid var(--app-border);
}

tbody :deep(.detail-panel) {
  contain: inline-size;
}

tbody .section-row th {
  padding: 0.9rem 0.35rem 0.25rem;
  border-bottom: 2px solid var(--app-border);
  font-size: var(--c2c-size-5);
  text-align: left;
}

.section-count {
  margin-left: 0.5rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  font-weight: normal;
}

tbody .no-row {
  padding: 1rem;
  font-style: italic;
}

@media screen and (--c2c-mobile) {
  :deep(th.col-region) {
    width: 60%;
  }

  thead :deep(th),
  tbody :deep(td),
  tbody :deep(th) {
    padding-left: 0.2rem;
    padding-right: 0.2rem;
  }

  tbody :deep(.detail-row > td) {
    padding-left: 0.25rem;
    padding-right: 0.25rem;
  }
}
</style>
