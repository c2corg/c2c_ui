<template>
  <icon-popup :color="color">
    <template #header><span v-translate>Data-Avalanche</span></template>
    <div class="data-avalanche-content">
      <p class="is-size-7 px-1 py-1">
        <strong>{{ title }} ({{ $ngettext('%{n} day', '%{n} days', days) }})</strong>
      </p>
      <p class="is-size-7 is-italic">
        <a :href="httpUrl(properties.link as string)" target="_blank" rel="noopener">
          {{ place }}
          <fa-icon icon="external-link-alt" />
        </a>
      </p>
    </div>
    <p class="footer is-size-7 has-text-left px-3 py-1">
      <a href="https://data-avalanche.org" target="_blank" rel="noopener"><strong>©data-avalanche.org</strong></a>
    </p>
  </icon-popup>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import IconPopup from './IconPopup.vue';

import { httpUrl } from '@/js/http-url';

const props = defineProps({
  color: { type: String, required: true },
  properties: { type: Object, required: true },
  // the day of the avalanche to today, in days
  days: { type: Number, default: 0 },
});

// "Title: where"
const parts = computed(() => String(props.properties.title ?? '').split(':'));
const title = computed(() => parts.value[0].trim());
const place = computed(() => parts.value.slice(1).join(':').trim());
</script>

<style scoped>
.data-avalanche-content {
  width: 150px;
}
</style>
