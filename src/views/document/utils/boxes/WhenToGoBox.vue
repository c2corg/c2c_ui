<template>
  <div v-if="result || softMobilityOutings" class="box no-print when-to-go-box">
    <h2 class="title is-2" v-translate>When to go</h2>
    <template v-if="result">
      <p class="when-to-go-tags">
        <span v-if="result.busyness" class="tag is-light">{{ busynessLabel }}</span>
        <span v-if="periodLabel" class="when-to-go-period">
          <strong>{{ result.quietCompared ? $gettext('Recommended period') : $gettext('Least busy period') }}</strong>
          {{ periodLabel }}
        </span>
      </p>
      <!-- the outings by month, compared with the busiest one: green when there are few, grey when there are many -->
      <div class="when-to-go-chart" role="img" :aria-label="chartLabel">
        <div
          v-for="month of result.months"
          :key="month.month"
          class="when-to-go-month"
          :class="{ 'is-recommended': month.recommended }"
          :title="monthTitle(month)"
        >
          <div class="when-to-go-bar-area">
            <div v-if="month.inSeason" class="when-to-go-bar" :style="barStyle(month.height)" />
            <div v-else class="when-to-go-bar is-off-season" />
          </div>
          <span class="when-to-go-letter" aria-hidden="true">{{ $dateUtils.month(month.month).charAt(0) }}</span>
        </div>
      </div>
      <p class="when-to-go-legend">
        {{ $gettext('Outings by month. Grey dash: few or no outings.') }}
      </p>
    </template>
    <router-link
      v-if="softMobilityOutings"
      :to="{ name: 'outings', query: { r: String(document.document_id), owpt: 'true' } }"
      class="button is-small is-primary is-outlined when-to-go-soft-mobility"
    >
      <fa-icon icon="bus" />
      <span>{{
        $ngettext('%{n} outing done by soft mobility', '%{n} outings done by soft mobility', softMobilityOutings, {
          n: softMobilityOutings,
        })
      }}</span>
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, type PropType } from 'vue';

import { periods, whenToGo, type WhenToGo, type WhenToGoMonth } from './when-to-go';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { RouteCrowding } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { CookedDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({
  document: {
    type: Object as PropType<CookedDocument>,
    required: true,
  },
});

const { $gettext, $ngettext, $dateUtils } = useGlobalProperties();

const result = ref<WhenToGo | null>(null);
// the outings of the route done by public transport (owpt), for the link to them
const softMobilityOutings = ref(0);

onMounted(() => {
  const id = props.document.document_id as number;
  c2c.getRouteCrowding(id).then(
    ({ data }) => (result.value = whenToGo(data as RouteCrowding)),
    () => {}
  );
  (c2c.outing as DocumentService).getAll({ r: String(id), owpt: 'true', limit: 1 }).then(
    ({ data }) => (softMobilityOutings.value = data.total ?? 0),
    () => {}
  );
});

const busynessLabel = computed(() => {
  switch (result.value?.busyness) {
    case 'very-busy':
      return $gettext('Very busy route');
    case 'busy':
      return $gettext('Busy route');
    case 'quiet':
      return $gettext('Rather quiet route');
    default:
      return '';
  }
});

// "September – October", "January, March"
const periodLabel = computed(() =>
  periods(result.value?.recommended ?? [])
    .map(([start, end]) =>
      start === end ? $dateUtils.month(start) : `${$dateUtils.month(start)} – ${$dateUtils.month(end)}`
    )
    .join(', ')
);

const chartLabel = computed(() =>
  (result.value?.months ?? [])
    .filter((month) => month.outings)
    .map((month) => monthTitle(month))
    .join(', ')
);

function monthTitle(month: WhenToGoMonth) {
  return $ngettext('%{month}: %{n} outing', '%{month}: %{n} outings', month.outings, {
    month: $dateUtils.month(month.month),
    n: month.outings,
  });
}

// the height of the bar, and its colour: green for a low bar, grey for a high one
function barStyle(height: number) {
  const green = Math.round((1 - height) * 100);
  return {
    height: `${Math.max(height, 0.08) * 100}%`,
    backgroundColor: `color-mix(in oklab, var(--c2c-green) ${green}%, var(--c2c-grey-light))`,
  };
}
</script>

<style scoped>
.when-to-go-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.5rem;
}

.when-to-go-chart {
  display: flex;
  gap: 2px;
  max-width: 24rem;
}

.when-to-go-month {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
}

.when-to-go-bar-area {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 4rem;
}

.when-to-go-bar {
  width: 100%;
  border-radius: 4px 4px 0 0;
}

.when-to-go-bar.is-off-season {
  height: 3px;
  border-radius: 2px;
  background: var(--c2c-grey-lighter);
}

.when-to-go-letter {
  font-size: 0.75rem;
  color: var(--app-text-muted);
}

.is-recommended .when-to-go-letter {
  font-weight: bold;
  color: var(--c2c-primary-text);
}

.when-to-go-legend {
  margin-top: 0.25rem;
  font-size: 0.75rem;
  color: var(--app-text-muted);
}

.when-to-go-soft-mobility {
  margin-top: 0.75rem;
}

.when-to-go-soft-mobility .svg-inline--fa {
  margin-right: 0.375rem;
}
</style>
