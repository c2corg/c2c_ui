<template>
  <div
    v-if="areas.length || swiss"
    id="sensitive-areas"
    class="notification is-info is-light protection-area-info no-print"
  >
    <strong v-translate>Sensitive areas</strong>
    <template v-if="areas.length">
      <p>{{ intro }}</p>
      <!-- one area: unfolded when the document is in it or almost, a line when it is only close -->
      <component :is="folded ? 'details' : 'div'" v-for="area of sortedAreas" :key="area.id" class="protection-area">
        <component :is="folded ? 'summary' : 'p'" class="protection-area-header">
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
          <span v-if="relationLabel(area)" class="protection-area-relation">· {{ relationLabel(area) }}</span>
          <span v-if="periodLabel(area.period)" class="protection-area-period">
            · {{ periodLabel(area.period) }}
            <span v-if="inForce(area.period)" class="tag is-warning">{{ inForceTag }}</span>
          </span>
          <!-- not heard by the page: the map closes its card at a click outside it -->
          <button type="button" class="protection-area-show" @click.stop="$emit('show-on-map', area.ids)">
            <fa-icon icon="map-marker-alt" />
            <span v-translate>Show on the map</span>
          </button>
          <!-- folded: its signs in small -->
          <span v-if="folded && area.rules.length" class="protection-area-mini-rules" aria-hidden="true">
            <template v-for="rule of area.rules" :key="rule.code">
              <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
              <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
            </template>
          </span>
        </component>
        <!-- all there is to know once a line is unfolded; an area unfolded from the start only begins a long text -->
        <p v-for="(paragraph, i) of shownText(area)" :key="i" class="protection-area-description">
          {{ paragraph }}
        </p>
        <button
          v-if="isShortened(area)"
          type="button"
          class="protection-area-more"
          @click="wholeTexts.add(area.id)"
          v-translate
        >
          Learn more
        </button>
        <!-- the signs side by side, and under them what one means: the one that matters most to the practice, then the
             one under the pointer or tapped -->
        <template v-if="area.rules.length">
          <ul class="protection-area-rules">
            <li v-for="rule of area.rules" :key="rule.code">
              <button
                type="button"
                class="protection-area-rule"
                :class="{ 'is-active': rule === activeRule(area) }"
                :aria-label="biodivRuleName(rule)"
                :aria-pressed="rule === activeRule(area)"
                @mouseenter="activeCodes.set(area.id, rule.code)"
                @focus="activeCodes.set(area.id, rule.code)"
                @click="activeCodes.set(area.id, rule.code)"
              >
                <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
                <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
              </button>
            </li>
          </ul>
          <p class="protection-area-rule-tip" aria-live="polite">
            <strong>{{ biodivRuleName(activeRule(area)) }}</strong>
            <template v-if="ruleTip(activeRule(area), $gettext)"> · {{ ruleTip(activeRule(area), $gettext) }}</template>
          </p>
        </template>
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
      <p v-if="unknownRelation" class="protection-area-no-track" v-translate>
        Without a track, the exact passage is not known.
      </p>
    </template>
    <p v-else>{{ genericLabel }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, type PropType } from 'vue';

import {
  areaText,
  isRegulatedArea,
  ruleFallbackIcon,
  rulePictogram,
  ruleTip,
  sortRules,
  textExcerpt,
} from '@/components/map/biodiv-advice';
import { biodivKindOf, biodivRuleName, type BiodivRule } from '@/components/map/biodiv-areas';
import type { CrossedArea } from '@/components/map/protection-crossing';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatDistance } from '@/js/length-format';

const props = defineProps({
  // the type of the document: a route or an outing crosses the areas, a waypoint, an image or an incident is in them;
  // any of them may also be close to them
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
  // the days of an outing (YYYY-MM-DD): the areas in force then, not in the month the page is read
  dateStart: {
    type: String as PropType<string | null>,
    default: null,
  },
  dateEnd: {
    type: String as PropType<string | null>,
    default: null,
  },
});

// "Show on the map": the areas of a line, by id
defineEmits<{ 'show-on-map': [ids: number[]] }>();

const { $gettext, $ngettext, $dateUtils, $language } = useGlobalProperties();

const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// closer than this, in metres, a track of a GPS does not tell whether it is in the area or beside it
const TRACK_ACCURACY = 20;

// a line of the notice: an area, with the ids of all its parts
type ShownArea = CrossedArea & { ids: number[] };

const isPlace = computed(() => !['r', 'o'].includes(props.documentType));
// is the document in the area? With a track, one inside for longer than the accuracy of the GPS
const isIn = (area: CrossedArea) => (area.crossed ?? 0) >= TRACK_ACCURACY || (isPlace.value && area.distance === 0);

// the areas, one polygon cut in several by Biodiv'Sports once (same name, kind, months and regulations: the grouse
// areas of a valley), their regulations those that matter most to the practice first
const shownAreas = computed(() => {
  const areas = new Map<string, ShownArea>();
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
      same.ids.push(area.id);
      if (area.crossed !== null) same.crossed = (same.crossed ?? 0) + area.crossed;
      if (area.distance !== null) same.distance = Math.min(same.distance ?? Infinity, area.distance);
    } else {
      areas.set(key, { ...area, ids: [area.id], rules: sortRules(area.rules, props.activities) });
    }
  }
  return [...areas.values()];
});

const several = computed(() => shownAreas.value.length > 1);
// a line per area, unfolded on demand: several areas, or one the document is only close to
const folded = computed(
  () => several.value || shownAreas.value.some((area) => !isIn(area) && (area.distance ?? 0) >= TRACK_ACCURACY)
);
// the areas whose long text was asked for, by id
const wholeTexts = reactive(new Set<number>());
// (never that of a regulated area without its regulations: its text is the only place that tells them, often at its end)
const isShortened = (area: ShownArea) =>
  !folded.value &&
  !wholeTexts.has(area.id) &&
  (!!area.rules.length || !isRegulatedArea(area.kind, area.rules)) &&
  !!textExcerpt(areaText(area, $gettext));
const shownText = (area: ShownArea) => {
  const text = areaText(area, $gettext);
  return (isShortened(area) && textExcerpt(text)) || text;
};
// the code of the sign whose meaning is shown, by the id of the area
const activeCodes = reactive(new Map<number, string>());
const activeRule = (area: ShownArea): BiodivRule =>
  area.rules.find(({ code }) => code === activeCodes.get(area.id)) ?? area.rules[0]!;
// a route or an outing without a track
const unknownRelation = computed(() => !isPlace.value && shownAreas.value.some((area) => area.distance === null));

// "crossed", "less than 20 m away", "40 m away"; null when it is not known, or in the sentence already
function relationLabel(area: ShownArea): string | null {
  if (isIn(area)) {
    return area.crossed ? $gettext('crossed', 'sensitive area') : null;
  }
  if (area.distance === null) return null;
  return area.distance < TRACK_ACCURACY
    ? $gettext('less than %{distance} away', { distance: formatDistance(TRACK_ACCURACY, $language.current) })
    : $gettext('%{distance} away', { distance: formatDistance(area.distance, $language.current) });
}

// one area: where the document is; several: how many crossed and how many nearby
const intro = computed(() => {
  const count = shownAreas.value.length;
  const inside = shownAreas.value.filter(isIn).length;
  if (count === 1 && !inside) {
    switch (props.documentType) {
      case 'r':
        return $gettext('This route passes close to a sensitive area:');
      case 'o':
        return $gettext('This outing passes close to a sensitive area:');
      case 'w':
        return $gettext('This waypoint is close to a sensitive area:');
      default:
        return $gettext('This place is close to a sensitive area:');
    }
  }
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
  const label = inside ? countLabel(inside) : nearbyLabel(count);
  return inside && inside < count ? `${label} · ${$ngettext('%{n} nearby', '%{n} nearby', count - inside)}` : label;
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

// "This route passes close to 3 sensitive areas"
function nearbyLabel(count: number): string {
  switch (props.documentType) {
    case 'r':
      return $ngettext(
        'This route passes close to %{n} sensitive area',
        'This route passes close to %{n} sensitive areas',
        count
      );
    case 'o':
      return $ngettext(
        'This outing passes close to %{n} sensitive area',
        'This outing passes close to %{n} sensitive areas',
        count
      );
    case 'w':
      return $ngettext(
        'This waypoint is close to %{n} sensitive area',
        'This waypoint is close to %{n} sensitive areas',
        count
      );
    default:
      return $ngettext(
        'This place is close to %{n} sensitive area',
        'This place is close to %{n} sensitive areas',
        count
      );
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

// those the document is in first, then those in force, then those set by law
const sortedAreas = computed(() =>
  shownAreas.value
    .map((area, index) => ({ area, index }))
    .sort(
      (a, b) =>
        Number(isIn(b.area)) - Number(isIn(a.area)) ||
        Number(inForce(b.area.period)) - Number(inForce(a.area.period)) ||
        Number(isRegulatedArea(b.area.kind, b.area.rules)) - Number(isRegulatedArea(a.area.kind, a.area.rules)) ||
        a.index - b.index
    )
    .map(({ area }) => area)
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

// the months (from 0) of the outing, or the current one
const months = computed(() => {
  // the month as written: a Date would move the first day of a month to the one before, west of Greenwich
  const monthOf = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  if (!props.dateStart) return [new Date().getMonth()];
  const start = monthOf(props.dateStart);
  const end = Math.max(start, props.dateEnd ? monthOf(props.dateEnd) : start);
  return Array.from({ length: Math.min(end - start + 1, 12) }, (_, i) => (start + i) % 12);
});
const inForceTag = computed(() => (props.dateStart ? $gettext('in force that month') : $gettext('now')));

// does the area apply then?
const inForce = (period: boolean[] | null) => months.value.some((month) => period?.[month]);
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

/* links, high enough for a finger */
.protection-area-more,
.protection-area-show {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  min-height: 1.75rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-link-text);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
}

.protection-area-more:hover,
.protection-area-show:hover {
  text-decoration: underline;
}

.protection-area-more:focus-visible,
.protection-area-show:focus-visible {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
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
.protection-area-relation,
.protection-area-no-track,
.protection-area-source {
  font-size: 0.875rem;
}

.protection-area-description {
  margin: 0.375rem 0;
  overflow-wrap: anywhere; /* the address of a decree, longer than the line of a phone */
}

/* the signs of the regulations, as the parks have them (a yellow sign on a green square) */
.protection-area-rules {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.5rem 0;
}

.protection-area-rule {
  display: block;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  cursor: help;
}

.protection-area-rule img,
.protection-area-rule .protection-area-rule-fallback {
  display: flex;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  font-size: 1.25rem;
}

.protection-area-rule:focus-visible,
.protection-area-rule.is-active {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
}

/* room for two lines: the page does not move from a sign to the next */
.protection-area-rule-tip {
  min-height: 3em;
  font-size: 0.875rem;
}

/* the colours of the pictograms of Biodiv'Sports */
.protection-area-rule-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(0, 113, 60);
  color: rgb(255, 221, 0);
}
</style>
