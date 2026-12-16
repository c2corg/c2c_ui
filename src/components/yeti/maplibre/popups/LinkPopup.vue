<template>
  <icon-popup :color="color">
    <template #header>
      <span v-if="kind === 'romma'" v-translate>ROMMA station</span>
      <span v-else-if="kind === 'flowcapt'" v-translate>FlowCapt sensor</span>
    </template>
    <a :href="httpUrl(properties.url as string)" target="_blank" rel="noopener">
      {{ title }}
      <fa-icon icon="external-link-alt" class="ml-1" />
    </a>
  </icon-popup>
</template>

<script setup lang="ts">
// the station of a network (ROMMA, FlowCapt): its name, linked to its page
import type { PropType } from 'vue';

import IconPopup from './IconPopup.vue';

import { httpUrl } from '@/js/http-url';

defineProps({
  // the network, which names the header of the card
  kind: { type: String as PropType<'romma' | 'flowcapt'>, required: true },
  color: { type: String, required: true },
  title: { type: String, default: '' },
  properties: { type: Object, required: true },
});
</script>
