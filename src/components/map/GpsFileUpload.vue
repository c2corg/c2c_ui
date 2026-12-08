<template>
  <div class="control">
    <input ref="geoFileInput" type="file" @change="onChange" :accept="accept" />
    <button class="button is-primary is-small" @click="geoFileInput?.click()">
      <slot><span v-translate>Choose file</span></slot>
    </button>
  </div>
</template>

<script setup lang="ts">
// A button to choose a GPS file: the file chosen is given as it is, read by who listens (gps-file-input.ts)
import { useTemplateRef } from 'vue';

import { gpsFileAccept } from '@/js/geo/gps-file-input';

const accept = gpsFileAccept();

const emit = defineEmits<{ file: [file: File] }>();

const geoFileInput = useTemplateRef<HTMLInputElement>('geoFileInput');

function onChange() {
  const input = geoFileInput.value!;
  const file = input.files?.[0];
  // emptied: the same file can be chosen again (no change event otherwise)
  input.value = '';
  if (file) emit('file', file);
}
</script>

<style scoped>
input {
  opacity: 0; /* invisible but it's there! */
  width: 100%;
  height: 100%;
  position: absolute;
  top: 0;
  left: 0;
  cursor: pointer;
}
</style>
