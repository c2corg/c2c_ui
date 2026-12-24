<template>
  <div class="recent-outings">
    <button
      type="button"
      class="button is-small"
      data-test="outings-toggle"
      :aria-expanded="open"
      :aria-controls="open ? panelId : undefined"
      @click="toggle"
    >
      <span>{{ $gettext('Recent outings') }}</span>
      <fa-icon :icon="open ? 'angle-up' : 'angle-down'" class="ml-1" />
    </button>

    <div v-if="open" :id="panelId" class="outings-panel" aria-live="polite">
      <p v-if="loading" class="py-2">
        <fa-icon icon="spinner" spin />
        <span class="ml-2">{{ $gettext('Loading the outings') }}</span>
      </p>
      <p v-else-if="failed" class="py-2">
        <span class="has-text-danger mr-2">{{ $gettext('The outings could not be loaded') }}</span>
        <button type="button" class="button is-small" @click="load">{{ $gettext('Retry') }}</button>
      </p>
      <p v-else-if="!outings.length" class="py-2 is-italic">{{ $gettext('No outing in the last 14 days') }}</p>
      <template v-else>
        <template v-for="[day, ofDay] of outingsByDay" :key="day">
          <p class="outings-day" data-test="outings-day">{{ longDay(day, $language.current) }}</p>
          <partner-outing-row v-for="outing of ofDay" :key="outing.id" :outing="outing" />
        </template>
        <p v-if="total > outings.length" class="is-size-7 is-italic">
          {{
            $ngettext('The %{n} latest of %{total} outing', 'The %{n} latest of %{total} outings', total, {
              n: outings.length,
              total,
            })
          }}
        </p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue';

import { longDay } from './conditions-format';

import partnerOutings, { type PartnerOuting } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { WINTER_ACTIVITIES } from '@/js/winter-activities';
import PartnerOutingRow from '@/views/portals/metaskirando/PartnerOutingRow.vue';

const props = defineProps({
  regionId: {
    type: String,
    required: true,
  },
});

const { $language } = useGlobalProperties();

const panelId = useId();
const open = ref(false);
const loading = ref(false);
const failed = ref(false);
const loaded = ref(false);
const outings = shallowRef<PartnerOuting[]>([]);
const total = ref(0);
// the rows do not say their day: the latest first, as answered
const outingsByDay = computed(() => {
  const days = new Map<string, PartnerOuting[]>();
  for (const outing of outings.value) days.set(outing.date, [...(days.get(outing.date) ?? []), outing]);
  return days;
});
let aborter = new AbortController();
onBeforeUnmount(() => aborter.abort());

async function load() {
  aborter.abort();
  aborter = new AbortController();
  const { signal } = aborter;
  loading.value = true;
  failed.value = false;
  try {
    const answer = await partnerOutings.getAll(
      { region: props.regionId, act: [...WINTER_ACTIVITIES], limit: 20, pl: $language.current },
      signal
    );
    if (signal.aborted) return;
    outings.value = answer.items;
    total.value = answer.total;
    loaded.value = true;
  } catch {
    if (!signal.aborted) failed.value = true;
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

// the titles are in the language asked
watch(
  () => $language.current,
  () => {
    aborter.abort();
    loaded.value = loading.value = failed.value = false;
    if (open.value) load();
  }
);

// requested only once the expander is opened
function toggle() {
  open.value = !open.value;
  if (open.value && !loaded.value && !loading.value) load();
}
</script>

<style scoped>
.outings-panel {
  margin-top: 0.5rem;
}

.outings-day {
  margin-top: 0.5rem;
  font-size: var(--c2c-size-7);
  font-weight: bold;
}
</style>
