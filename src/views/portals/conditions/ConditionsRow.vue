<template>
  <tr class="conditions-row" :class="{ 'is-open': open }" :data-row="group.key">
    <td class="col-star">
      <star-button v-if="!isGroup" :starred="starred.has(lead.id)" :name="lead.name" @click="emit('star', lead.id)" />
      <!-- a group is not starred: its regions are, one by one, in the unfolded row -->
      <button
        v-else
        type="button"
        class="group-star"
        :class="{ 'is-starred': hasStar }"
        :title="$gettext('Choose a region of the group to keep in my massifs')"
        @click="emit('toggle')"
      >
        <fa-icon icon="star" />
        <span class="is-sr-only">{{ $gettext('Choose a region of the group to keep in my massifs') }}</span>
      </button>
    </td>

    <th scope="row" class="col-region">
      <button
        type="button"
        class="row-toggle"
        :aria-expanded="open"
        :aria-controls="open ? panelId : undefined"
        @click="emit('toggle')"
      >
        <fa-icon :icon="open ? 'chevron-down' : 'chevron-right'" fixed-width class="chevron" />
        <!-- the country follows the name, on the same lines -->
        <span>
          <span class="region-name">{{ lead.name }}</span>
          <abbr v-if="lead.country" class="country" :title="lead.countryName">{{ lead.country }}</abbr>
        </span>
      </button>
      <!-- every name is in the page, for the search of the browser too -->
      <span v-if="isGroup" class="other-names" :class="{ 'is-clamped': !unclamped }">
        {{ otherNames }}
      </span>
    </th>

    <td class="col-danger">
      <danger-cell :row="lead" :common-date="commonDate" />
    </td>

    <td v-if="columns.trend" class="col-trend" :class="{ 'is-muted': isExpired }">
      <span v-if="trend" :title="trendTitle">
        <fa-icon :icon="TREND_ICONS[trend]" />
        <span class="is-sr-only">{{ trendTitle }}</span>
      </span>
      <missing-value v-else />
    </td>

    <td v-if="columns.problems" class="col-problems" :class="{ 'is-muted': isExpired }">
      <div v-if="problems.length" class="problem-list">
        <problem-icon
          v-for="problem of problems"
          :key="problem"
          :type="problem"
          :size="26"
          :title="problemLabel($gettext, problem)"
        />
      </div>
      <missing-value v-else />
    </td>

    <td v-if="columns.aspects" class="col-aspects" :class="{ 'is-muted': isExpired }">
      <aspect-rose v-if="aspects.length" :aspects="aspects" />
      <missing-value v-else />
    </td>

    <td class="col-snow">
      <span v-if="snow === 'differs'" class="note" :title="differsTitle">{{ $gettext('varies') }}</span>
      <missing-value v-else-if="!snow" />
      <span v-else class="figure-cell" :title="windowTitle">
        <span class="figure">{{ range(snow.min, snow.max) }}&nbsp;cm</span>
        <span v-if="snow.covered < snow.window" class="note">
          {{ $ngettext('%{covered} of %{n} day', '%{covered} of %{n} days', snow.window, { covered: snow.covered }) }}
        </span>
        <span v-if="snowElevation" class="note">{{ snowElevation }}</span>
      </span>
    </td>

    <template v-if="columns.depth">
      <td v-for="side of SIDES" :key="side" class="col-depth" :class="`is-${side}`">
        <span v-if="depth === 'differs'" class="note" :title="differsTitle">{{ $gettext('varies') }}</span>
        <missing-value v-else-if="!depth?.[side]" />
        <span v-else class="figure-cell">
          <span class="figure">{{ depth[side]!.value }}</span>
          <span v-if="depth[side]!.elevation !== altitude" class="note">{{ depth[side]!.elevation }}&nbsp;m</span>
        </span>
      </td>
    </template>

    <template v-if="columns.line">
      <td v-for="side of SIDES" :key="side" class="col-line" :class="`is-${side}`">
        <span v-if="line === 'differs'" class="note" :title="differsTitle">{{ $gettext('varies') }}</span>
        <missing-value v-else-if="line?.[side] === null || line?.[side] === undefined" />
        <span v-else class="figure">{{ line[side] }}</span>
      </td>
    </template>

    <td v-if="columns.distance" class="col-distance">
      <span v-if="distance" class="figure">{{ Math.round(distance.km) }}&nbsp;km</span>
      <missing-value v-else />
    </td>

    <td v-if="columns.links" class="col-links">
      <bulletin-link v-if="!isGroup || !lead.region?.hasPdf" :row="lead" icon-only />
    </td>
  </tr>

  <tr v-if="open" class="detail-row">
    <td :colspan="columns.count">
      <!-- its content does not widen the table -->
      <div :id="panelId" class="detail-panel">
        <conditions-detail :group="group" :starred="starred" :now="now" @star="emit('star', $event)" />
      </div>
    </td>
  </tr>
</template>

<script setup lang="ts">
import { computed, useId, type PropType } from 'vue';

import AspectRose from './AspectRose.vue';
import BulletinLink from './BulletinLink.vue';
import ConditionsDetail from './ConditionsDetail.vue';
import DangerCell from './DangerCell.vue';
import MissingValue from './MissingValue.vue';
import StarButton from './StarButton.vue';
import type { Columns } from './columns';
import { groupDistance, sharedFigure, type Group } from './conditions';
import { range, shortDay, TREND_ICONS, trendLabel } from './conditions-format';

import ProblemIcon from '@/components/generics/icons/ProblemIcon.vue';
import { problemLabel } from '@/components/yeti/avalanche-bulletin';
import { useGlobalProperties } from '@/js/composables/global-properties';

const SIDES = ['north', 'south'] as const;

const props = defineProps({
  group: {
    type: Object as PropType<Group>,
    required: true,
  },
  columns: {
    type: Object as PropType<Columns>,
    required: true,
  },
  open: {
    type: Boolean,
    default: false,
  },
  commonDate: {
    type: String as PropType<string | null>,
    default: null,
  },
  starred: {
    type: Object as PropType<ReadonlySet<string>>,
    required: true,
  },
  // the altitude chosen
  altitude: {
    type: Number,
    required: true,
  },
  // the other names of a group in full: a text filter may be matching one of them
  unclamped: {
    type: Boolean,
    default: false,
  },
  now: {
    type: Number,
    required: true,
  },
});

const emit = defineEmits<{ toggle: []; star: [id: string] }>();

const { $gettext, $language } = useGlobalProperties();

const panelId = useId();

const lead = computed(() => props.group.regions[0]);
const isGroup = computed(() => props.group.regions.length > 1);
const hasStar = computed(() => props.group.regions.some((row) => props.starred.has(row.id)));
const otherNames = computed(() =>
  props.group.regions
    .slice(1)
    .map((row) => row.name)
    .join(', ')
);

const isExpired = computed(() => lead.value.status === 'expired');
const danger = computed(() => lead.value.day?.danger);
const problems = computed(() => danger.value?.problems ?? []);
const aspects = computed(() => danger.value?.aspects ?? []);
const trend = computed(() => danger.value?.trend ?? null);
const trendTitle = computed(() =>
  trend.value
    ? $gettext('After %{date}: %{trend}', {
        date: shortDay(lead.value.day!.date, $language.current),
        trend: trendLabel($gettext, trend.value),
      })
    : ''
);

const snow = computed(() => sharedFigure(props.group, 'newSnow'));
const depth = computed(() => sharedFigure(props.group, 'depth'));
const line = computed(() => sharedFigure(props.group, 'line'));
const distance = computed(() => groupDistance(props.group));
const differsTitle = computed(() => $gettext('Differs between the regions: unfold the row'));

const windowTitle = computed(() => {
  const value = snow.value;
  return value && value !== 'differs'
    ? $gettext('From %{from} to %{to}', {
        from: shortDay(value.from, $language.current),
        to: shortDay(value.to, $language.current),
      })
    : undefined;
});

// the altitude of the new snow, when it is not the one chosen (France: 1800 m)
const snowElevation = computed(() => {
  const value = snow.value;
  if (!value || value === 'differs' || value.elevations.every((elevation) => elevation === props.altitude)) {
    return null;
  }
  return `${value.elevations.join(' / ')} m`;
});
</script>

<style scoped>
.row-toggle {
  display: inline-flex;
  align-items: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: bold;
  text-align: left;
  cursor: pointer;
}

.row-toggle:hover .region-name {
  text-decoration: underline;
}

/* in the middle of the first line of the name (line height: 1.4) */
.chevron {
  flex: none;
  height: 1em;
  margin-top: 0.2em;
  color: var(--app-text-muted);
}

.country {
  margin-left: 0.4rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  font-weight: normal;
  text-decoration: none;
}

.other-names {
  display: block;
  padding-left: 1.25em;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
  font-weight: normal;
  line-height: 1.35;
}

.other-names.is-clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

/* up to four side by side */
.problem-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.2rem;
  width: max-content;
  max-width: 7.5rem;
  margin: 0 auto;
}

.figure-cell {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.figure {
  white-space: nowrap;
}

.note {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.group-star {
  padding: 0.25rem;
  border: 0;
  background: none;
  color: var(--app-control-border);
  font: inherit;
  cursor: pointer;
  opacity: 0.6;
}

.group-star.is-starred {
  color: var(--c2c-secondary);
  opacity: 1;
}
</style>
