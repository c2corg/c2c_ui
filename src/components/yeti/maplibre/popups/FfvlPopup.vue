<template>
  <icon-popup :color="color">
    <template #header><span v-translate>FFVL</span></template>
    <p>
      <a :href="httpUrl(properties.url as string)" target="_blank" rel="noopener">
        {{ properties.name }}
        <fa-icon icon="external-link-alt" />
      </a>
    </p>
    <div class="popup-graphs">
      <a :href="httpUrl(properties.url_histo as string)" target="_blank" rel="noopener">
        <div class="popup-graph">
          <img :src="ffvlHistoryGraph" alt="" />
          <fa-icon icon="external-link-alt" class="overlay-link-icon" />
        </div>
        <p v-translate translate-context="yeti">History</p>
      </a>
    </div>
    <p class="footer is-size-7 has-text-left py-1 px-3">
      <a href="https://balisemeteo.com" target="_blank" rel="noopener">©balisemeteo.com</a>
    </p>
  </icon-popup>
</template>

<script setup lang="ts">
import IconPopup from './IconPopup.vue';

import { ffvlHistoryGraph } from '@/components/yeti/maplibre/overlay-icons';
import { httpUrl } from '@/js/http-url';

defineProps({
  color: { type: String, required: true },
  properties: { type: Object, required: true },
});
</script>
