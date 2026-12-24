<template>
  <div
    v-if="areas.length || swiss"
    id="sensitive-areas"
    class="notification is-info is-light protection-area-info no-print"
  >
    <strong v-translate>Sensitive areas</strong>
    <template v-if="areas.length">
      <p>{{ intro }}</p>
      <!-- several areas: the signs of all of them once, then one line per area, unfolded on demand -->
      <template v-if="several && allRules.length">
        <ul class="protection-area-rules">
          <li v-for="rule of allRules" :key="rule.code">
            <button
              type="button"
              class="protection-area-rule"
              :class="{ 'is-active': isActive(SUMMARY, rule) }"
              :aria-label="biodivRuleName(rule)"
              :aria-pressed="isActive(SUMMARY, rule)"
              @mouseenter="activate(SUMMARY, rule)"
              @focus="activate(SUMMARY, rule)"
              @click="activate(SUMMARY, rule)"
            >
              <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
              <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
            </button>
          </li>
        </ul>
        <p class="protection-area-rule-tip" aria-live="polite">
          <template v-if="activeRule(SUMMARY, allRules)">
            <strong>{{ biodivRuleName(activeRule(SUMMARY, allRules)!) }}</strong>
            · {{ ruleAreasLabel(activeRule(SUMMARY, allRules)!) }}
            <template v-if="ruleTip(activeRule(SUMMARY, allRules)!, $gettext)">
              · {{ ruleTip(activeRule(SUMMARY, allRules)!, $gettext) }}</template
            >
          </template>
          <span v-else class="protection-area-rule-hint" v-translate>Point at or tap a sign to see what it means.</span>
        </p>
      </template>
      <component :is="several ? 'details' : 'div'" v-for="area of sortedAreas" :key="area.id" class="protection-area">
        <component :is="several ? 'summary' : 'p'" class="protection-area-header">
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
          <!-- folded: its signs in small -->
          <span v-if="several && area.rules.length" class="protection-area-mini-rules" aria-hidden="true">
            <template v-for="rule of area.rules" :key="rule.code">
              <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
              <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
            </template>
          </span>
        </component>
        <p class="protection-area-advice">{{ areaAdvice(area, $gettext) }}</p>
        <template v-if="area.rules.length">
          <ul class="protection-area-rules">
            <li v-for="rule of area.rules" :key="rule.code">
              <button
                type="button"
                class="protection-area-rule"
                :class="{ 'is-active': isActive(area.id, rule) }"
                :aria-label="biodivRuleName(rule)"
                :aria-pressed="isActive(area.id, rule)"
                @mouseenter="activate(area.id, rule)"
                @focus="activate(area.id, rule)"
                @click="activate(area.id, rule)"
              >
                <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
                <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
              </button>
            </li>
          </ul>
          <!-- what the sign under the pointer, or the last tapped, means: under the signs, never cut by the edge -->
          <p class="protection-area-rule-tip" aria-live="polite">
            <template v-if="activeRule(area.id, area.rules)">
              <strong>{{ biodivRuleName(activeRule(area.id, area.rules)!) }}</strong>
              <template v-if="ruleTip(activeRule(area.id, area.rules)!, $gettext)">
                · {{ ruleTip(activeRule(area.id, area.rules)!, $gettext) }}</template
              >
            </template>
            <span v-else class="protection-area-rule-hint" v-translate
              >Point at or tap a sign to see what it means.</span
            >
          </p>
        </template>
        <!-- several areas: a line unfolded shows it all, one click; one area: folded under "Learn more" -->
        <component
          :is="several ? 'div' : 'details'"
          v-if="descriptionParagraphs(area.description).length || area.infoUrl"
          class="protection-area-more"
        >
          <summary v-if="!several" v-translate>Learn more</summary>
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
        </component>
      </component>
      <p v-translate>Please refer to the map.</p>
    </template>
    <p v-else>{{ genericLabel }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, type PropType } from 'vue';

import {
  descriptionParagraphs,
  areaAdvice,
  isRegulatedArea,
  ruleFallbackIcon,
  rulePictogram,
  ruleTip,
  sortRules,
} from '@/components/map/biodiv-advice';
import { biodivKindOf, biodivRuleName, type BiodivRule } from '@/components/map/biodiv-areas';
import type { CrossedArea } from '@/components/map/protection-crossing';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  // the type of the document: a route or an outing crosses the areas, a waypoint, an image or an incident is in them
  documentType: {
    type: String,
    default: 'r',
  },
  areas: {
    type: Array as PropType<CrossedArea[]>,
    default: () => [],
  },
  // the activities of the document: the regulations that matter most to them first
  activities: {
    type: Array as PropType<string[] | null>,
    default: null,
  },
  // a Swiss area, which comes without detail: the generic sentence
  swiss: {
    type: Boolean,
    default: false,
  },
});

const { $gettext, $ngettext, $dateUtils } = useGlobalProperties();

const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// the areas, one polygon cut in several by Biodiv'Sports once (same name, kind, months and regulations: the grouse
// areas of a valley), their regulations those that matter most to the practice first
const shownAreas = computed(() => {
  const areas = new Map<string, CrossedArea>();
  for (const area of props.areas) {
    const key = JSON.stringify([
      area.title,
      area.kind,
      area.period,
      area.aerial,
      area.rules.map(({ code }) => code).sort(),
    ]);
    const same = areas.get(key);
    if (same) {
      same.description ||= area.description;
      same.infoUrl ||= area.infoUrl;
    } else {
      areas.set(key, { ...area, rules: sortRules(area.rules, props.activities) });
    }
  }
  return [...areas.values()];
});

const several = computed(() => shownAreas.value.length > 1);

// one area: where the document is; several: how many, how many by law, how many this month
const intro = computed(() => {
  const count = shownAreas.value.length;
  if (count === 1) {
    switch (props.documentType) {
      case 'r':
        return $gettext('This route crosses a sensitive area:');
      case 'o':
        return $gettext('This outing crosses a sensitive area:');
      case 'w':
        return $gettext('This waypoint is in a sensitive area:');
      default:
        return $gettext('This place is in a sensitive area:');
    }
  }
  const parts = [countLabel(count)];
  const regulated = shownAreas.value.filter((area) => isRegulatedArea(area.kind, area.rules)).length;
  if (regulated) {
    parts.push($ngettext('%{n} regulated', '%{n} regulated', regulated));
  }
  const now = shownAreas.value.filter((area) => inForce(area.period)).length;
  if (now) {
    parts.push($ngettext('%{n} in force this month', '%{n} in force this month', now));
  }
  return parts.join(' · ');
});

// "This route crosses 3 sensitive areas"
function countLabel(count: number): string {
  switch (props.documentType) {
    case 'r':
      return $ngettext('This route crosses %{n} sensitive area', 'This route crosses %{n} sensitive areas', count);
    case 'o':
      return $ngettext('This outing crosses %{n} sensitive area', 'This outing crosses %{n} sensitive areas', count);
    case 'w':
      return $ngettext('This waypoint is in %{n} sensitive area', 'This waypoint is in %{n} sensitive areas', count);
    default:
      return $ngettext('This place is in %{n} sensitive area', 'This place is in %{n} sensitive areas', count);
  }
}

// the generic sentence, for a Swiss area: it comes without detail
const genericLabel = computed(() => {
  switch (props.documentType) {
    case 'r':
      return $gettext('There are sensitive areas on this route. Please refer to the map.');
    case 'o':
      return $gettext('There are sensitive areas on this outing. Please refer to the map.');
    default:
      return $gettext('There are sensitive areas around this place. Please refer to the map.');
  }
});

// those in force this month first, then those set by law
const sortedAreas = computed(() =>
  shownAreas.value
    .map((area, index) => ({ area, index }))
    .sort(
      (a, b) =>
        Number(inForce(b.area.period)) - Number(inForce(a.area.period)) ||
        Number(isRegulatedArea(b.area.kind, b.area.rules)) - Number(isRegulatedArea(a.area.kind, a.area.rules)) ||
        a.index - b.index
    )
    .map(({ area }) => area)
);

// the rules of all the areas, each once, those that matter most to the practice first
const allRules = computed(() => {
  const rules = new Map<string, BiodivRule>();
  for (const area of sortedAreas.value) {
    for (const rule of area.rules) {
      if (!rules.has(rule.code)) rules.set(rule.code, rule);
    }
  }
  return sortRules([...rules.values()], props.activities);
});

// "2 areas": how many areas set a rule
const ruleAreasLabel = (rule: BiodivRule) => {
  const count = shownAreas.value.filter((area) => area.rules.some(({ code }) => code === rule.code)).length;
  return $ngettext('%{n} area', '%{n} areas', count);
};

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

// the sign shown under the signs of the summary and of each area, by the id of the area
const SUMMARY = 0;
const activeRules = reactive(new Map<number, string>());
const activate = (key: number, rule: BiodivRule) => activeRules.set(key, rule.code);
const isActive = (key: number, rule: BiodivRule) => activeRules.get(key) === rule.code;
const activeRule = (key: number, rules: BiodivRule[]) => rules.find((rule) => isActive(key, rule));

// does the area apply this month?
const inForce = (period: boolean[] | null) => !!period?.[new Date().getMonth()];
</script>

<style scoped>
.protection-area-info {
  overflow: hidden;
  margin-bottom: 1.5rem;
}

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
  margin: 0;
  flex-wrap: wrap;
  gap: 0.375rem;
  align-items: center;
}

/* folded, a line: the marker of the details before the tag */
summary.protection-area-header {
  cursor: pointer;
  list-style: none;
}

summary.protection-area-header::-webkit-details-marker {
  display: none;
}

summary.protection-area-header::before {
  content: '▸';
  color: var(--c2c-link-text);
  transition: transform 0.15s;
}

details[open] > summary.protection-area-header::before {
  transform: rotate(90deg);
}

details.protection-area[open] > summary.protection-area-header {
  margin-bottom: 0.375rem;
}

/* its signs in small, at the end of the line */
.protection-area-mini-rules {
  display: inline-flex;
  gap: 0.25rem;
  margin-left: auto;
}

.protection-area-mini-rules img,
.protection-area-mini-rules .protection-area-rule-fallback {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 3px;
  font-size: 0.8rem;
}

details[open] > summary .protection-area-mini-rules {
  display: none;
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
