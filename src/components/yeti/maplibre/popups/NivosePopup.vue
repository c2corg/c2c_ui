<template>
  <icon-popup :color="color">
    <template #header><span v-translate>Nivose beacon</span></template>
    <p>
      <strong>{{ properties.name }}</strong> - <em>{{ properties.massif }}</em>
    </p>
    <div class="popup-graphs">
      <a :href="httpUrl(properties.url1 as string)" target="_blank" rel="noopener">
        <div class="popup-graph">
          <img :src="nivoseGraph" alt="" />
          <fa-icon icon="external-link-alt" class="overlay-link-icon" />
        </div>
        <p>{{ $ngettext('%{n} month', '%{n} months', 3) }}</p>
      </a>
      <a :href="httpUrl(properties.url2 as string)" target="_blank" rel="noopener">
        <div class="popup-graph">
          <img :src="nivoseGraph" alt="" />
          <fa-icon icon="external-link-alt" class="overlay-link-icon" />
        </div>
        <p>{{ $ngettext('%{n} day', '%{n} days', 7) }}</p>
      </a>
    </div>
  </icon-popup>
</template>

<script setup lang="ts">
import IconPopup from './IconPopup.vue';

import { nivoseGraph } from '@/components/yeti/maplibre/overlay-icons';
import { httpUrl } from '@/js/http-url';

defineProps({
  color: { type: String, required: true },
  properties: { type: Object, required: true },
});
</script>
