<template>
  <modal-window ref="modal">
    <template #header>
      <div class="has-text-centered">
        <span v-translate>Sensitive area:</span>
        <!-- Biodiv'Sports has no name for some areas in English or Italian: their kind instead -->
        <span>
          {{ data.title || $gettext(kind.label) }}
        </span>
      </div>
    </template>

    <!-- the kinds of biodiv-areas.ts: $gettext('Nature reserve') $gettext('Biotope protection order')
         $gettext('Wildlife quiet zone') $gettext('Hunting reserve or research area') $gettext('Grouse and ptarmigan')
         $gettext('Birds of prey and cliff birds') $gettext('Ibex, chamois and bats') $gettext('Other sensitive area') -->
    <p class="biodiv-kind">
      <span class="biodiv-kind-color" :style="{ backgroundColor: kind.color }" />
      <span>{{ $gettext(kind.label) }}</span>
    </p>

    <p v-if="data.period">
      <span v-translate>sensitive_months:</span>
      <span>{{ period }}</span>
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
    <p v-for="(descPar, i) of descriptionParagraphs" :key="i">{{ descPar }}</p>
    <a :href="data.infoUrl" class="external-link" target="_blank" rel="noopener" v-translate>More info</a> |
    <a :href="data.kmlUrl" target="_blank" rel="noopener">KML</a>
  </modal-window>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';

import { biodivKindOf, biodivRuleName, isAerialArea, isAerialRule, type BiodivRule } from './biodiv-areas';

import { useGlobalProperties } from '@/js/composables/global-properties';
import utils from '@/js/utils';

const props = defineProps({
  data: {
    type: Object,
    required: true,
  },
});

const { $dateUtils, $gettext } = useGlobalProperties();
const modal = useTemplateRef<{ show(): void }>('modal');

// keep line breaks for better readability, and decode html entities
const descriptionParagraphs = computed(() =>
  ((props.data.description as string | undefined) ?? '')
    .split(/<br ?\/?>/)
    .map((paragraph) => utils.decodeHtmlEntities(paragraph))
);

// its kind (nature reserve, grouse...), in the colour of the map
const kind = computed(() => biodivKindOf(props.data.kind as string | undefined));

// whether the area concerns flying (Biodiv'Sports practice "Aerial"), and its regulations, those about flying first
const aerial = computed(() => isAerialArea(props.data.practices as number[] | undefined));
const rules = computed(() => {
  const all = (props.data.rules as BiodivRule[] | undefined) ?? [];
  return [...all.filter(isAerialRule), ...all.filter((rule) => !isAerialRule(rule))];
});
// shown outside of the folded list, for the pilots
const aerialRules = computed(() => rules.value.filter(isAerialRule));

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

function show() {
  modal.value!.show();
}

// the map shows it for the clicked area
defineExpose({ show });
</script>

<style scoped>
.biodiv-kind {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.biodiv-kind-color {
  flex: none;
  width: 1rem;
  height: 1rem;
  border-radius: 2px;
  opacity: 0.8;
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
</style>
