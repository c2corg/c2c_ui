<template>
  <icon-popup :color="color">
    <template #header><slot /></template>
    <a :href="httpUrl(properties.url as string)" target="_blank" rel="noopener">
      {{ title }}
      <fa-icon icon="external-link-alt" class="ml-1" />
    </a>
  </icon-popup>
</template>

<script setup lang="ts">
// the station of a network (ROMMA, FlowCapt): its name, linked to its page
import IconPopup from './IconPopup.vue';

import { httpUrl } from '@/js/http-url';

defineProps({
  color: { type: String, required: true },
  title: { type: String, default: '' },
  properties: { type: Object, required: true },
});
</script>
