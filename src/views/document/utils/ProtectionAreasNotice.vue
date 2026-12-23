<template>
  <div v-if="areas.length || swiss" class="notification is-info protection-area-info no-print">
    <strong v-translate>Sensitive areas</strong>
    <template v-if="areas.length">
      <p>{{ intro }}</p>
      <ul>
        <li v-for="area of areas" :key="area.id">
          <a v-if="area.infoUrl" :href="area.infoUrl" target="_blank" rel="noopener">{{ area.title }}</a>
          <span v-else>{{ area.title }}</span>
          <span class="protection-area-kind">, {{ $gettext(biodivKindOf(area.kind).label) }}</span>
          <span v-if="periodLabel(area.period)" class="protection-area-period">
            · {{ periodLabel(area.period) }}
            <span v-if="inForce(area.period)" class="tag is-warning is-light" v-translate>now</span>
          </span>
          <span v-if="area.rules.length" class="protection-area-rules">
            · {{ area.rules.map(biodivRuleName).join(', ') }}
          </span>
        </li>
      </ul>
      <p v-translate>Please refer to the map.</p>
    </template>
    <p v-else v-translate>There are sensitive areas on this route. Please refer to the map.</p>
  </div>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import { biodivKindOf, biodivRuleName } from '@/components/map/biodiv-areas';
import type { CrossedArea } from '@/components/map/protection-crossing';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  // a waypoint is in the areas, a route crosses them
  isWaypoint: {
    type: Boolean,
    default: false,
  },
  areas: {
    type: Array as PropType<CrossedArea[]>,
    default: () => [],
  },
  // a Swiss area, which comes without detail: the generic sentence
  swiss: {
    type: Boolean,
    default: false,
  },
});

const { $gettext, $ngettext, $dateUtils } = useGlobalProperties();

const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const intro = computed(() =>
  props.isWaypoint
    ? $ngettext('This waypoint is in a sensitive area:', 'This waypoint is in sensitive areas:', props.areas.length)
    : $ngettext('This route crosses a sensitive area:', 'This route crosses sensitive areas:', props.areas.length)
);

// "whole year", "March to July", "November to April"; null without period
function periodLabel(period: boolean[] | null): string | null {
  if (!period?.length || !period.some(Boolean)) {
    return null;
  }
  if (period.every(Boolean)) {
    return $gettext('whole year', 'period');
  }
  // one month, or months apart: their names
  if (!$dateUtils.hasSinglePeriod(period)) {
    return MONTHS.filter((month) => period[month])
      .map((month) => $dateUtils.month(month))
      .join(', ');
  }
  // the first month of the period: one that applies after one that does not (the period may run over the new year)
  const start = period.findIndex((on, month) => on && !period[(month + 11) % 12]);
  let end = start;
  while (period[(end + 1) % 12] && (end + 1) % 12 !== start) {
    end = (end + 1) % 12;
  }
  return $gettext('%{start} to %{end}', 'period', { start: $dateUtils.month(start), end: $dateUtils.month(end) });
}

// does the area apply this month?
const inForce = (period: boolean[] | null) => !!period?.[new Date().getMonth()];
</script>

<style scoped>
.protection-area-info ul {
  margin: 0.25rem 0 0.5rem 1.25rem;
  list-style: disc;
}

.protection-area-kind,
.protection-area-period,
.protection-area-rules {
  font-size: 0.875rem;
}
</style>
