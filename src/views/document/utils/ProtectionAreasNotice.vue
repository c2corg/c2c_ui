<template>
  <div
    v-if="areas.length || swiss"
    id="sensitive-areas"
    class="notification is-info is-light protection-area-info no-print"
  >
    <strong v-translate>Sensitive areas</strong>
    <template v-if="areas.length">
      <p>{{ intro }}</p>
      <!-- how to behave all along: the regulations of all the areas, each once; none when some are missing -->
      <protection-area-rules v-if="several && allRules.length && isComplete" :rules="allRules" :places="rulePlaces" />
      <p v-if="several" class="protection-area-hint" v-translate>
        Click on each area to learn more about its features and its rules or recommendations
      </p>
      <!-- one area: unfolded when the document is in it or almost, a line when it is only close; several: a line each, only
           the one set by law unfolded when there is one -->
      <component
        :is="folded ? 'details' : 'div'"
        v-for="area of sortedAreas"
        :key="area.id"
        class="protection-area"
        :open="folded && isOpen(area) ? true : undefined"
      >
        <component :is="folded ? 'summary' : 'p'" class="protection-area-header">
          <span class="protection-area-name">
            <!-- a dot stays at the end of a line, before what goes to the next -->
            <strong>{{ area.title }}</strong><template v-for="detail of details(area)" :key="detail.name"
              >&nbsp;·
              <component
                :is="detail.strong ? 'strong' : 'span'"
                :class="`protection-area-detail protection-area-${detail.name}`"
                :title="detail.title"
                >{{ detail.text }}</component
              ></template
            >
          </span>
          <!-- not heard by the page: the map closes its card at a click outside it -->
          <button
            type="button"
            class="protection-area-show"
            :class="{ button: $screen.isMobile }"
            :title="$gettext('Show on the map')"
            :aria-label="$gettext('Show on the map')"
            @click.stop="$emit('show-on-map', area.ids)"
          >
            <fa-icon icon="map-marker-alt" />
            <!-- on a phone, the text would take half of the line -->
            <span v-if="!$screen.isMobile" v-translate>Show on the map</span>
          </button>
          <!-- folded: its signs in small, on one line; unfolded, they are larger, with what they mean -->
          <span v-if="folded && area.rules.length" class="protection-area-mini-rules" aria-hidden="true">
            <span v-for="rule of area.rules" :key="rule.code" :title="biodivRuleName(rule)">
              <protection-area-sign :rule="rule" />
            </span>
          </span>
        </component>
        <protection-area-rules v-if="area.rules.length" :rules="area.rules" />
        <p
          v-if="!isRegulated(area)"
          class="protection-area-status"
          :title="$gettext('Advice to protect wildlife')"
          v-translate
        >
          Area agreed with the local stakeholders
        </p>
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

import ProtectionAreaRules from './ProtectionAreaRules.vue';
import ProtectionAreaSign from './ProtectionAreaSign.vue';

import { areaText, isRegulatedArea, sortRules, textExcerpt } from '@/components/map/biodiv-advice';
import { biodivKindOf, biodivRuleName, type BiodivRule } from '@/components/map/biodiv-areas';
import type { CrossedArea } from '@/components/map/protection-crossing';
import { useGlobalProperties } from '@/js/composables/global-properties';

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
      if (area.position !== undefined) same.position = Math.min(same.position ?? Infinity, area.position);
      if (area.distance !== null) same.distance = Math.min(same.distance ?? Infinity, area.distance);
    } else {
      areas.set(key, { ...area, ids: [area.id], rules: sortRules(area.rules, props.activities) });
    }
  }
  return [...areas.values()];
});

const isRegulated = (area: ShownArea) => isRegulatedArea(area.kind, area.rules);
// the only area set by law is unfolded from the start; several would be too much to read
const isOpen = (area: ShownArea) => isRegulated(area) && shownAreas.value.filter(isRegulated).length === 1;
const several = computed(() => shownAreas.value.length > 1);
// a line per area, unfolded on demand: several areas, or one the document is only close to
const folded = computed(
  () => several.value || shownAreas.value.some((area) => !isIn(area) && (area.distance ?? 0) >= TRACK_ACCURACY)
);
// the areas whose long text was asked for, by id
const wholeTexts = reactive(new Set<number>());
// (never that of a regulated area without its regulations: its text is the only place that tells them, often at its end)
const isShortened = (area: ShownArea) =>
  (!folded.value || isOpen(area)) &&
  !wholeTexts.has(area.id) &&
  (!!area.rules.length || !isRegulated(area)) &&
  !!textExcerpt(areaText(area, $gettext));
const shownText = (area: ShownArea) => {
  const text = areaText(area, $gettext);
  return (isShortened(area) && textExcerpt(text)) || text;
};
// a route or an outing without a track
const unknownRelation = computed(() => !isPlace.value && shownAreas.value.some((area) => area.distance === null));

// how close the document is: in the area, right beside it (or in it for less than the accuracy of the GPS), or near it
const CROSSED = 0;
const VERY_CLOSE = 1;
const CLOSE = 2;
const closeness = (area: ShownArea) => {
  if (isIn(area)) return CROSSED;
  return area.distance !== null && area.distance < TRACK_ACCURACY ? VERY_CLOSE : CLOSE;
};

// "very close", "close"; null for an area the document is in (the summary counts them) or when it is not known
function relationLabel(area: ShownArea): string | null {
  if (isIn(area) || area.distance === null) return null;
  return closeness(area) === VERY_CLOSE
    ? $gettext('very close', 'sensitive area')
    : $gettext('close', 'sensitive area');
}

// what follows the name of an area: whether it is set by law, its period (in bold when the area is in force), how close
// it is
interface Detail {
  name: string;
  text: string | null;
  strong?: boolean;
  title?: string;
}
const details = (area: ShownArea) => {
  const all: Detail[] = [
    {
      name: 'regulated',
      text: isRegulated(area) ? $gettext('Regulated area') : null,
      strong: true,
      title: $gettext('Rules set by law: they must be followed'),
    },
    {
      name: 'period',
      text: periodLabel(area.period),
      strong: inForce(area.period),
      title: inForce(area.period) ? inForceTitle.value : undefined,
    },
    { name: 'relation', text: relationLabel(area) },
  ];
  return all.filter(({ text }) => text);
};

// one area: where the document is; several: how many it crosses and how many are around it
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
  const counts = [CROSSED, VERY_CLOSE, CLOSE].map(
    (level) => shownAreas.value.filter((area) => closeness(area) === level).length
  );
  const parts = [
    isPlace.value
      ? $ngettext('%{n} at this very place', '%{n} at this very place', counts[CROSSED]!)
      : $ngettext('%{n} crossed', '%{n} crossed', counts[CROSSED]!),
    $ngettext('%{n} very close', '%{n} very close', counts[VERY_CLOSE]!),
    $ngettext('%{n} close', '%{n} close', counts[CLOSE]!),
  ].filter((_, level) => counts[level]);
  // Intl wants zh-CN, the UI language is zh_CN
  const locale = $language.current.replace('_', '-');
  return `${countLabel(count)} ${new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts)}`;
});

// "3 areas concerned by this route:"
function countLabel(count: number): string {
  switch (props.documentType) {
    case 'r':
      return $ngettext('%{n} area concerned by this route:', '%{n} areas concerned by this route:', count);
    case 'o':
      return $ngettext('%{n} area concerned by this outing:', '%{n} areas concerned by this outing:', count);
    case 'w':
      return $ngettext('%{n} area concerned by this waypoint:', '%{n} areas concerned by this waypoint:', count);
    default:
      return $ngettext('%{n} area concerned by this place:', '%{n} areas concerned by this place:', count);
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

// in the direction of the track; without one, those the document is in first, then the closest, then those in force, then
// those set by law
const sortedAreas = computed(() =>
  shownAreas.value
    .map((area, index) => ({ area, index }))
    .sort(
      (a, b) =>
        (a.area.position ?? 0) - (b.area.position ?? 0) ||
        closeness(a.area) - closeness(b.area) ||
        Number(inForce(b.area.period)) - Number(inForce(a.area.period)) ||
        Number(isRegulated(b.area)) - Number(isRegulated(a.area)) ||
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
// why a period is in bold
const inForceTitle = computed(() => (props.dateStart ? $gettext('in force that month') : $gettext('now')));

// does the area apply then?
const inForce = (period: boolean[] | null) => months.value.some((month) => period?.[month]);

// the areas whose regulations are summed up: for an outing, not those out of their period on its days; for a route or a
// place, all of them (the page is read for another day)
const summedAreas = computed(() =>
  sortedAreas.value.filter(({ period }) => !props.dateStart || !period?.some(Boolean) || inForce(period))
);
// Biodiv'Sports does not list the regulations of every area set by law: a sum without them would mislead (dogs on a lead,
// where the next reserve forbids them)
const isComplete = computed(() => summedAreas.value.every((area) => !isRegulated(area) || !!area.rules.length));
const allRules = computed(() => {
  const rules = new Map<string, BiodivRule>();
  for (const rule of summedAreas.value.flatMap((area) => area.rules)) {
    if (!rules.has(rule.code)) rules.set(rule.code, rule);
  }
  return sortRules([...rules.values()], props.activities);
});
// where each one applies: "Réserve du Vercors (January to September), APPB des falaises"
const rulePlaces = computed(() => {
  const places: Record<string, string[]> = {};
  for (const { title, period, rules } of summedAreas.value) {
    const label = periodLabel(period);
    for (const { code } of rules) (places[code] ??= []).push(label ? `${title} (${label})` : title);
  }
  return Object.fromEntries(Object.entries(places).map(([code, names]) => [code, names.join(', ')]));
});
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
  align-items: flex-start;
}

/* the name, the period and how close it is; the link at the other end of the line */
.protection-area-name {
  flex: 1 1 10rem;
}

/* each whole on the next line rather than cut */
.protection-area-detail {
  display: inline-block;
  font-size: 0.875rem;
}

.protection-area-show {
  margin: -0.125rem 0 0 auto; /* higher than the line of the name: their texts side by side */
}

/* on a phone, a button as those of the filters of the lists */
.protection-area-show.button {
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  color: var(--c2c-link-text);
}

/* on one line, however many: they shrink */
.protection-area-mini-rules {
  display: flex;
  flex: 1 1 100%;
  gap: 0.25rem;
  min-width: 0;
}

.protection-area-mini-rules > span {
  flex: 0 1 1.5rem;
  min-width: 0;
  aspect-ratio: 1;
  font-size: 0.8rem;
}

details[open] > summary .protection-area-mini-rules {
  display: none;
}

/* folded, a line: the marker of the details before the name */
summary.protection-area-header {
  position: relative;
  padding-left: 1.125rem; /* the marker beside the name, also when it takes the whole line of a phone */
  cursor: pointer;
  list-style: none;
}

summary.protection-area-header::-webkit-details-marker {
  display: none;
}

summary.protection-area-header::before {
  content: '▸';
  position: absolute;
  top: 0;
  left: 0;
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
.protection-area-show:not(.button) {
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
.protection-area-show:not(.button):hover {
  text-decoration: underline;
}

.protection-area-more:focus-visible,
.protection-area-show:focus-visible {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
}

.protection-area-no-track,
.protection-area-hint,
.protection-area-source {
  font-size: 0.875rem;
}

.protection-area-status {
  margin: 0.375rem 0;
  font-size: 0.875rem;
  font-style: italic;
}

.protection-area-description {
  margin: 0.375rem 0;
  overflow-wrap: anywhere; /* the address of a decree, longer than the line of a phone */
}
</style>
