<template>
  <!-- whose the data of a station is, and under which licence. The terms of SLF ask for a visible link to its site
       wherever its data is shown -->
  <a v-if="station.provider === 'slf'" href="https://www.slf.ch" target="_blank" rel="noopener">{{
    station.attribution
  }}</a>
  <span v-else>{{ station.attribution }}</span>
  <span>({{ station.license }})</span>
</template>

<script setup lang="ts">
import type { WeatherStation } from '@/js/apis/c2c/schemas';

defineProps<{ station: Pick<WeatherStation, 'provider' | 'attribution' | 'license'> }>();
</script>
