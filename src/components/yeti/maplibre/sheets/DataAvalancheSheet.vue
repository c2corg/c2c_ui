<template>
  <station-sheet
    :title="place || title"
    :subtitle="[$gettext('Data-Avalanche'), age, place && title].filter(Boolean).join(' · ')"
    :icon="icon"
    :href="httpUrl(properties.link as string)"
    credit="data-avalanche.org"
    @close="$emit('close')"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';

import StationSheet from './StationSheet.vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { httpUrl } from '@/js/http-url';

const props = defineProps({
  icon: { type: String, required: true },
  properties: { type: Object, required: true },
  // the day of the avalanche to today, in days
  days: { type: Number, default: 0 },
});
defineEmits<{ close: [] }>();

const { $ngettext } = useGlobalProperties();

// "Title: where"
const parts = computed(() => String(props.properties.title ?? '').split(':'));
const title = computed(() => parts.value[0].trim());
const place = computed(() => parts.value.slice(1).join(':').trim());
const age = computed(() => $ngettext('%{n} day', '%{n} days', props.days));
</script>
