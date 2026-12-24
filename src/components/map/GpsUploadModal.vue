<template>
  <modal-window ref="modal" :label="$gettext('Import a track')" wide>
    <div class="tabs">
      <ul>
        <li :class="{ 'is-active': activeTab === 'tracking-devices' }">
          <a href="#" @click.prevent="activeTab = 'tracking-devices'"
            ><fa-icon icon="location-crosshairs"></fa-icon>&nbsp;<span v-translate>Tracking devices</span></a
          >
        </li>
        <li :class="{ 'is-active': activeTab === 'file' }">
          <a href="#" @click.prevent="activeTab = 'file'"
            ><fa-icon icon="file-download"></fa-icon>&nbsp;<span v-translate>Local file</span></a
          >
        </li>
      </ul>
    </div>
    <tracking-device-activities
      @geojson="(geojson: unknown, activity: Activity) => choose({ geojson, activity })"
      v-if="activeTab === 'tracking-devices'"
    ></tracking-device-activities>
    <gps-file-upload @file="(file: File) => choose({ file })" v-if="activeTab === 'file'"></gps-file-upload>
  </modal-window>
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';

import GpsFileUpload from '@/components/map/GpsFileUpload.vue';
import TrackingDeviceActivities from '@/components/tracking/TrackingDeviceActivities.vue';
import type { Activity } from '@/js/apis/tracking-service';
import type { GpsInput } from '@/js/geo/gps-file-input';

// a file, or the track of a tracking device activity (GeoJSON), with the activity
const emit = defineEmits<{ data: [input: GpsInput] }>();

const activeTab = ref('tracking-devices');
const modal = useTemplateRef<{ show(): void; hide(): void }>('modal');

function show() {
  modal.value!.show();
}

function hide() {
  modal.value!.hide();
}

function choose(input: GpsInput) {
  emit('data', input);
  hide();
}

// the map input of the edition forms opens it
defineExpose({ show });
</script>
