<template>
  <station-sheet
    :title="String(properties.name ?? '')"
    :subtitle="[$gettext('Nivose beacon'), properties.massif].filter(Boolean).join(' · ')"
    :icon="icon"
    :graphs="[
      {
        label: $ngettext('%{n} month', '%{n} months', 3),
        image: nivoseGraph,
        href: httpUrl(properties.url1 as string),
      },
      { label: $ngettext('%{n} day', '%{n} days', 7), image: nivoseGraph, href: httpUrl(properties.url2 as string) },
    ]"
    @close="$emit('close')"
  />
</template>

<script setup lang="ts">
import StationSheet from './StationSheet.vue';

import { nivoseGraph } from '@/components/yeti/maplibre/overlay-icons';
import { httpUrl } from '@/js/http-url';

defineProps({
  icon: { type: String, required: true },
  properties: { type: Object, required: true },
});
defineEmits<{ close: [] }>();
</script>
