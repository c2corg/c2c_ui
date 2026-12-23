<template>
  <!-- a sensitive area clicked or tapped in the map, in the sheet of the documents (DocumentSheet.vue): below a low map
       (the box of a document page), from the bottom of a large one; it hides neither the area nor the map. Biodiv'Sports
       has no name for some areas in English or Italian: their kind instead -->
  <document-sheet
    class="map-document-sheet protection-sheet"
    :title="data.title || $gettext(kind.label)"
    @close="$emit('close')"
  >
    <!-- its status, in its colour on the map: regulated (red) or recommended (yellow) -->
    <template #icon><span class="biodiv-kind-color" :style="{ backgroundColor: status.color }" /></template>
    <!-- the kinds of biodiv-areas.ts: $gettext('Nature reserve') $gettext('Biotope protection order')
         $gettext('Wildlife quiet zone') $gettext('Hunting reserve or research area') $gettext('Grouse and ptarmigan')
         $gettext('Birds of prey and cliff birds') $gettext('Ibex, chamois and bats') $gettext('Other sensitive area') -->
    <template #subtitle>
      <!-- $gettext('Regulated area') $gettext('Recommended area') -->
      <span class="area-header">{{ $gettext(status.label) }}</span>
      <span class="biodiv-kind">{{ $gettext(kind.label) }}</span>
    </template>
    <div class="area-card">
      <!-- the months of the year, those of the sensitive period marked -->
      <p v-if="data.period" class="biodiv-months" role="img" :aria-label="period" :title="period">
        <fa-icon icon="calendar" class="mr-1" />
        <span
          v-for="(sensitive, index) of months"
          :key="index"
          class="biodiv-month"
          :class="{ 'is-sensitive': sensitive }"
          :title="monthTitle(index, sensitive)"
        >
          {{ monthLetter(index) }}
        </span>
      </p>

      <p v-if="aerial" class="biodiv-aerial">
        <strong v-if="data.elevation != null">
          {{ $gettext('Concerns flying: minimum overflight height') }} {{ data.elevation }}&nbsp;m
        </strong>
        <strong v-else v-translate>Concerns flying</strong>
      </p>
      <ul v-if="aerialRules.length" class="biodiv-aerial-rules">
        <li v-for="rule of aerialRules" :key="rule.code">{{ biodivRuleName(rule) }}</li>
      </ul>
      <details v-if="rules.length">
        <summary v-translate>Regulations</summary>
        <ul>
          <li v-for="rule of rules" :key="rule.code">{{ biodivRuleName(rule) }}</li>
        </ul>
      </details>

      <!-- content formatting done with DOM parser to decode html entities -->
      <div v-if="descriptionParagraphs.length" class="area-description">
        <p v-for="(descPar, i) of descriptionParagraphs" :key="i">{{ descPar }}</p>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -- a fragment of Biodiv'Sports, sanitized -->
      <p v-if="contact" class="area-contact" v-html="contact"></p>
      <p class="area-links">
        <a v-if="data.infoUrl" :href="data.infoUrl" class="external-link" target="_blank" rel="noopener">
          <span v-translate>Learn more</span>
        </a>
        <span v-if="data.infoUrl && data.kmlUrl"> | </span>
        <a v-if="data.kmlUrl" :href="data.kmlUrl" target="_blank" rel="noopener">KML</a>
      </p>
    </div>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import {
  BIODIV_STATUSES,
  biodivKindOf,
  biodivRuleName,
  biodivStatus,
  isAerialArea,
  isAerialRule,
  type BiodivRule,
} from './biodiv-areas';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { sanitizeHtml } from '@/js/sanitize-html';
import utils from '@/js/utils';

const props = defineProps({
  data: {
    type: Object,
    required: true,
  },
});
defineEmits<{ close: [] }>();

const { $dateUtils, $gettext } = useGlobalProperties();

// keep line breaks for better readability, and decode html entities
const descriptionParagraphs = computed(() =>
  ((props.data.description as string | undefined) ?? '')
    .split(/<br ?\/?>/)
    .map((paragraph) => utils.decodeHtmlEntities(paragraph))
);

// its kind (nature reserve, grouse...), and its status, in its colour on the map
const kind = computed(() => biodivKindOf(props.data.kind as string | undefined));
const status = computed(() =>
  props.data.status
    ? BIODIV_STATUSES[props.data.status === 'regulated' ? 'regulated' : 'recommended']
    : BIODIV_STATUSES[biodivStatus(props.data.kind as string | undefined, props.data.rules as BiodivRule[] | undefined)]
);

// whether the area concerns flying (Biodiv'Sports practice "Aerial"), and its regulations, those about flying first
const aerial = computed(() => isAerialArea(props.data.practices as number[] | undefined));
const rules = computed(() => {
  const all = (props.data.rules as BiodivRule[] | undefined) ?? [];
  return [...all.filter(isAerialRule), ...all.filter((rule) => !isAerialRule(rule))];
});
// shown outside of the folded list, for the pilots
const aerialRules = computed(() => rules.value.filter(isAerialRule));

// the contact of the area: a fragment of HTML of Biodiv'Sports
const contact = computed(() =>
  props.data.contact ? sanitizeHtml((props.data.contact as string).replaceAll('<br /><br />', '<br />')) : ''
);

const months = computed(() => (props.data.period as boolean[] | undefined) ?? []);
const monthLetter = (index: number) => $dateUtils.month(index).toUpperCase()[0];
const monthTitle = (index: number, sensitive: boolean) => {
  const name = $dateUtils.month(index);
  return `${name.toUpperCase()[0]}${name.slice(1)}: ${sensitive ? $gettext('Sensitive period') : $gettext('Non sensitive period')}`;
};

const period = computed(() => {
  const months = props.data.period as boolean[];
  if (months.every((month) => !!month)) {
    return $gettext('whole year', 'period');
  }
  if ($dateUtils.hasSinglePeriod(months)) {
    let start, end;
    if (months[0] && months[11]) {
      start = months.lastIndexOf(false) + 1;
      end = months.indexOf(false) - 1;
    } else {
      start = months.indexOf(true);
      end = months.lastIndexOf(true);
    }
    return $gettext('%{start} to %{end}', 'period', { start: $dateUtils.month(start), end: $dateUtils.month(end) });
  }

  // default case, enumerate months
  return months
    .map((included, index) => (included ? $dateUtils.month(index) : undefined))
    .filter((month) => !!month)
    .join(', ');
});
</script>

<style scoped>
.area-card {
  font-size: 0.9em;
  text-align: left;

  p {
    margin-bottom: 0.4rem;
  }
}

/* the colour of the kind, on a neutral circle rather than the orange one of the documents */
.protection-sheet :deep(.document-sheet-icon) {
  background: var(--c2c-grey-lighter);
}

.biodiv-kind-color {
  width: 1.1rem;
  height: 1.1rem;
  border: 1px solid rgb(128, 42, 66);
  border-radius: 3px;
  opacity: 0.8;
}

.biodiv-months {
  display: flex;
  align-items: center;
  font-size: 0.929em;
}

.biodiv-month {
  display: inline-block;
  padding: 0 0.2em;

  &.is-sensitive {
    background: var(--c2c-yellow);
  }
}

.biodiv-aerial {
  margin-bottom: 0.25rem;
}

.biodiv-aerial-rules,
details ul {
  padding-left: 1.25rem;
  list-style: disc;
}

.biodiv-aerial-rules,
details {
  margin-bottom: 0.75rem;
}

.area-description {
  margin-bottom: 0.4rem;
}

.area-contact {
  font-size: 0.857em;
}

.area-links {
  margin-bottom: 0;
}
</style>
