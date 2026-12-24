<template>
  <station-sheet
    :title="title"
    :subtitle="kind === 'romma' ? $gettext('ROMMA station') : $gettext('FlowCapt sensor')"
    :icon="icon"
    :href="httpUrl(properties.url as string)"
    @close="$emit('close')"
  />
</template>

<script setup lang="ts">
// the station of a network (ROMMA, FlowCapt): its name, linked to its page
import type { PropType } from 'vue';

import StationSheet from './StationSheet.vue';

import { httpUrl } from '@/js/http-url';

defineProps({
  kind: { type: String as PropType<'romma' | 'flowcapt'>, required: true },
  icon: { type: String, required: true },
  title: { type: String, default: '' },
  properties: { type: Object, required: true },
});
defineEmits<{ close: [] }>();
</script>
