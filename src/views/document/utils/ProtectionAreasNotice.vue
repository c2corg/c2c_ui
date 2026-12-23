<template>
  <div v-if="areas.length || swiss" class="notification is-info is-light protection-area-info no-print">
    <strong v-translate>Sensitive areas</strong>
    <template v-if="areas.length">
      <p>{{ intro }}</p>
      <div v-for="area of areas" :key="area.id" class="protection-area">
        <p class="protection-area-header">
          <span
            v-if="isRegulatedArea(area.kind, area.rules)"
            class="tag is-danger"
            :title="$gettext('Rules set by law: they must be followed')"
            v-translate
            >Regulated</span
          >
          <span v-else class="tag is-info" :title="$gettext('Advice to protect wildlife')" v-translate
            >Recommended</span
          >
          <strong>{{ area.title }}</strong>
          <span v-if="periodLabel(area.period)" class="protection-area-period">
            · {{ periodLabel(area.period) }}
            <span v-if="inForce(area.period)" class="tag is-warning" v-translate>now</span>
          </span>
        </p>
        <p class="protection-area-advice">{{ kindAdvice(area.kind, $gettext) }}</p>
        <template v-if="area.rules.length">
          <ul class="protection-area-rules">
            <li v-for="rule of area.rules" :key="rule.code">
              <button
                type="button"
                class="protection-area-rule"
                :class="{ 'is-active': isActive(area, rule) }"
                :aria-label="biodivRuleName(rule)"
                :aria-pressed="isActive(area, rule)"
                @mouseenter="activate(area, rule)"
                @focus="activate(area, rule)"
                @click="activate(area, rule)"
              >
                <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
                <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
              </button>
            </li>
          </ul>
          <!-- what the sign under the pointer, or the last tapped, means: under the signs, never cut by the edge -->
          <p class="protection-area-rule-tip" aria-live="polite">
            <template v-if="activeRule(area)">
              <strong>{{ biodivRuleName(activeRule(area)!) }}</strong>
              <template v-if="ruleTip(activeRule(area)!, $gettext)">
                · {{ ruleTip(activeRule(area)!, $gettext) }}</template
              >
            </template>
            <span v-else class="protection-area-rule-hint" v-translate
              >Point at or tap a sign to see what it means.</span
            >
          </p>
        </template>
        <details v-if="descriptionParagraphs(area.description).length || area.infoUrl" class="protection-area-more">
          <summary v-translate>Learn more</summary>
          <p v-for="(paragraph, i) of descriptionParagraphs(area.description)" :key="i">{{ paragraph }}</p>
          <p class="protection-area-source">
            {{ $gettext(biodivKindOf(area.kind).label) }}
            <template v-if="area.infoUrl">
              ·
              <a :href="area.infoUrl" class="external-link" target="_blank" rel="noopener" v-translate
                >Official information</a
              >
            </template>
          </p>
        </details>
      </div>
      <p v-translate>Please refer to the map.</p>
    </template>
    <p v-else v-translate>There are sensitive areas on this route. Please refer to the map.</p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, type PropType } from 'vue';

import {
  descriptionParagraphs,
  isRegulatedArea,
  kindAdvice,
  ruleFallbackIcon,
  rulePictogram,
  ruleTip,
} from '@/components/map/biodiv-advice';
import { biodivKindOf, biodivRuleName, type BiodivRule } from '@/components/map/biodiv-areas';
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

// the sign shown under the signs of each area, by the id of the area
const activeRules = reactive(new Map<number, string>());
const activate = (area: CrossedArea, rule: BiodivRule) => activeRules.set(area.id, rule.code);
const isActive = (area: CrossedArea, rule: BiodivRule) => activeRules.get(area.id) === rule.code;
const activeRule = (area: CrossedArea) => area.rules.find((rule) => isActive(area, rule));

// does the area apply this month?
const inForce = (period: boolean[] | null) => !!period?.[new Date().getMonth()];
</script>

<style scoped>
.protection-area-info a:not(.button) {
  color: var(--c2c-link-text);
  text-decoration: none;
}

.protection-area-info a:not(.button):hover {
  text-decoration: underline;
}

/* the text in the colour of the site, the title of the notice in that of the notice */
.protection-area-info p,
.protection-area-info .protection-area {
  color: var(--c2c-text);
}

.protection-area {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
}

.protection-area-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  align-items: center;
}

.protection-area-period,
.protection-area-source,
.protection-area-more {
  font-size: 0.875rem;
}

.protection-area-advice {
  margin: 0.375rem 0;
}

.protection-area-rules {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.5rem 0;
}

/* the pictogram of a regulation, a sign of the parks (a yellow sign on a green square); its meaning over it, on hover
   or on a tap (focus) */
.protection-area-rule {
  position: relative;
  display: block;
  width: 3rem;
  height: 3rem;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  cursor: help;
}

.protection-area-rule img,
.protection-area-rule-fallback {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 4px;
}

/* the colours of the pictograms of Biodiv'Sports */
.protection-area-rule-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(0, 113, 60);
  color: rgb(255, 221, 0);
  font-size: 1.5rem;
}

.protection-area-rule:focus-visible,
.protection-area-rule.is-active {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
}

.protection-area-rule-tip {
  min-height: 1.5em;
  font-size: 0.875rem;
}

.protection-area-rule-hint {
  color: var(--app-text-muted);
}

.protection-area-more summary {
  color: var(--c2c-link-text);
  cursor: pointer;
}

.protection-area-more p {
  margin-top: 0.375rem;
}
</style>
