<template>
  <!-- a section of the text of the route, under the remarks, as they are: its title, then what it tells -->
  <div v-if="result || softMobilityOutings" class="no-print when-to-go-box">
    <accordion-item>
      <template #title>
        <h2 class="title is-2">
          <span>{{ $filters.uppercaseFirstLetter($gettext('frequentation')) }}</span>
        </h2>
      </template>
      <template #content>
        <template v-if="result">
          <p v-if="result.busyness" class="when-to-go-tags">
            <span class="tag when-to-go-busyness" :class="`is-${result.busyness}`">{{ busynessLabel }}</span>
          </p>
          <!-- the outings by month, compared with the busiest one, in the colour of what most of them say of the crowd:
               green for few people, grey when crowded, orange when overcrowded; hatched with too few answers -->
          <div class="when-to-go-chart" role="img" :aria-label="chartLabel">
            <div
              v-for="month of result.months"
              :key="month.month"
              class="when-to-go-month"
              :class="{ 'is-recommended': month.recommended }"
              tabindex="0"
            >
              <span class="when-to-go-tip" role="tooltip">{{ monthTitle(month) }}</span>
              <div class="when-to-go-bar-area">
                <div
                  v-if="month.inSeason"
                  class="when-to-go-bar"
                  :class="`is-${month.crowd}`"
                  :style="{ height: `${Math.max(month.height, 0.08) * 100}%` }"
                />
                <div v-else class="when-to-go-bar is-off-season" />
              </div>
              <span class="when-to-go-letter" aria-hidden="true">{{ $dateUtils.month(month.month).charAt(0) }}</span>
            </div>
          </div>
          <p v-if="periodLabel" class="when-to-go-period">
            <strong>{{ result.fewPeople ? $gettext('Recommended period:') : $gettext('Least busy period:') }}</strong>
            {{ periodLabel }}
          </p>
        </template>
        <router-link
          v-if="softMobilityOutings"
          :to="{ name: 'outings', query: { r: String(document.document_id), owpt: 'true' } }"
          class="button when-to-go-soft-mobility"
        >
          <fa-icon icon="bus" />
          <span>{{
            $ngettext('%{n} outing done by soft mobility', '%{n} outings done by soft mobility', softMobilityOutings, {
              n: softMobilityOutings,
            })
          }}</span>
        </router-link>
      </template>
    </accordion-item>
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

const { $gettext, $ngettext, $dateUtils, $language } = useGlobalProperties();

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

// "April to June, September and October": the periods in words, as the language lists them; two months in a row are
// two words
const periodLabel = computed(() => {
  const words = periods(result.value?.recommended ?? []).flatMap(([start, end]) =>
    start === end
      ? [$dateUtils.month(start)]
      : (end + 12 - start) % 12 === 1
        ? [$dateUtils.month(start), $dateUtils.month(end)]
        : [$gettext('%{start} to %{end}', 'period', { start: $dateUtils.month(start), end: $dateUtils.month(end) })]
  );
  // Intl wants zh-CN, the UI language is zh_CN
  const locale = $language.current.replace('_', '-');
  return words.length ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(words) : '';
});

const chartLabel = computed(() =>
  (result.value?.months ?? [])
    .filter((month) => month.outings)
    .map((month) => monthTitle(month))
    .join(', ')
);

// "July: 115 outings, most say “overcrowded”"
function monthTitle(month: WhenToGoMonth) {
  const outings = $ngettext('%{month}: %{n} outing', '%{month}: %{n} outings', month.outings, {
    month: $dateUtils.month(month.month),
    n: month.outings,
  });
  if (!month.inSeason) {
    return outings;
  }
  return month.frequentation
    ? `${outings}, ${$gettext('most say “%{answer}”', { answer: $gettext(month.frequentation, 'frequentation_types') })}`
    : `${outings}, ${$gettext('not enough answers about the crowd')}`;
}
</script>

<style scoped>
/* what most outings say of the crowd, in the colours of the site: green for few people, a neutral grey when crowded,
   orange when overcrowded. The colour-blind hardly tell this green from this orange: each bar says it in words on hover
   or focus, and the recommended months are written below */
.when-to-go-box {
  --crowd-few: var(--c2c-green);
  --crowd-crowded: #bfbfbf;
  --crowd-overcrowded: var(--c2c-secondary);

  margin-bottom: 1.5rem;

  /* the title of the other sections of the text (MarkdownSection.vue) */
  .title {
    font-size: 1.8rem !important;
    margin-bottom: 0.5em !important;
    border-bottom: 1px solid var(--c2c-grey-lighter);
  }
}

.when-to-go-tags {
  margin-bottom: 0.75rem;
}

/* the colours of the bars, lighter */
.when-to-go-busyness.is-quiet {
  background: color-mix(in oklab, var(--crowd-few) 22%, var(--app-surface));
  color: #2e6b2a;
}

.when-to-go-busyness.is-busy {
  background: color-mix(in oklab, var(--crowd-crowded) 45%, var(--app-surface));
  color: var(--c2c-grey-darker);
}

.when-to-go-busyness.is-very-busy {
  background: color-mix(in oklab, var(--crowd-overcrowded) 18%, var(--app-surface));
  color: #8a3a00;
}

.when-to-go-chart {
  display: flex;
  gap: 2px;
  max-width: 24rem;
}

.when-to-go-month {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  cursor: default;
}

.when-to-go-month:focus {
  outline: none;
}

.when-to-go-month:focus-visible {
  border-radius: 4px;
  outline: 2px solid var(--c2c-link-text);
  outline-offset: 2px;
}

/* the month in words, above its bar, on hover, or on tap and keyboard focus */
.when-to-go-tip {
  position: absolute;
  bottom: calc(100% + 0.25rem);
  left: 50%;
  z-index: 2;
  display: none;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  background: var(--c2c-text);
  color: var(--app-surface);
  font-size: 0.75rem;
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: none;
}

.when-to-go-month:first-child .when-to-go-tip,
.when-to-go-month:nth-child(2) .when-to-go-tip,
.when-to-go-month:nth-child(3) .when-to-go-tip {
  left: 0;
  transform: none;
}

.when-to-go-month:last-child .when-to-go-tip,
.when-to-go-month:nth-last-child(2) .when-to-go-tip,
.when-to-go-month:nth-last-child(3) .when-to-go-tip {
  right: 0;
  left: auto;
  transform: none;
}

.when-to-go-month:hover .when-to-go-tip,
.when-to-go-month:focus .when-to-go-tip {
  display: block;
}

.when-to-go-month:hover .when-to-go-bar,
.when-to-go-month:focus .when-to-go-bar {
  filter: brightness(0.82);
}

/* the green lightens instead: darker, it would come close to the grey and the orange */
.when-to-go-month:hover .when-to-go-bar.is-few,
.when-to-go-month:focus .when-to-go-bar.is-few {
  filter: brightness(1.15);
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

.when-to-go-bar.is-few {
  background: var(--crowd-few);
}

.when-to-go-bar.is-crowded {
  background: var(--crowd-crowded);
}

.when-to-go-bar.is-overcrowded {
  background: var(--crowd-overcrowded);
}

/* too few answers to tell */
.when-to-go-bar.is-unknown {
  background: repeating-linear-gradient(
    135deg,
    var(--c2c-grey-lighter) 0 3px,
    color-mix(in oklab, var(--c2c-grey-lighter) 40%, var(--app-surface)) 3px 6px
  );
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
}

.when-to-go-period {
  margin-top: 0.5rem;
}

.when-to-go-soft-mobility {
  margin-top: 1rem;
}

.when-to-go-soft-mobility .svg-inline--fa {
  margin-right: 0.5rem;
}
</style>
