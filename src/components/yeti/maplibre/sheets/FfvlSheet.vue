<template>
  <station-sheet
    :title="String(properties.name ?? '')"
    :subtitle="$gettext('FFVL')"
    :icon="icon"
    :href="httpUrl(properties.url as string)"
    :graphs="[
      {
        label: $gettext('History', 'yeti'),
        image: ffvlHistoryGraph,
        href: httpUrl(properties.url_histo as string),
      },
    ]"
    credit="balisemeteo.com"
    @close="$emit('close')"
  />
</template>

<script setup lang="ts">
import StationSheet from './StationSheet.vue';

import { ffvlHistoryGraph } from '@/components/yeti/maplibre/overlay-icons';
import { httpUrl } from '@/js/http-url';

defineProps({
  icon: { type: String, required: true },
  properties: { type: Object, required: true },
});
defineEmits<{ close: [] }>();
</script>
