<template>
  <!-- a summit or a pass tapped in the panorama or the camera view: what it is, how far, how much higher, in which
       direction; then its page or the map. From the bottom; its own pointers and wheel, not those of the view under it -->
  <section class="map-sheet" :aria-label="peak.title" @pointerdown.stop @wheel.stop>
    <div class="map-sheet-head">
      <span class="map-sheet-icon" aria-hidden="true">
        <icon-waypoint-type :waypoint-type="peak.type" />
      </span>
      <div class="map-sheet-title">
        <h2>{{ peak.title }}</h2>
        <span>
          {{ typeName }}
          <template v-if="peak.elevation !== null">· {{ peak.elevation }} m</template>
        </span>
      </div>
      <button type="button" class="map-sheet-close" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>
    <dl class="map-sheet-facts">
      <div>
        <dt>{{ $gettext('Distance') }}</dt>
        <dd>{{ facts.distance }}</dd>
      </div>
      <div v-if="facts.above">
        <dt>{{ fromDevice ? $gettext('Above you') : $gettext('Above the point') }}</dt>
        <dd>{{ facts.above }}</dd>
      </div>
      <div>
        <dt>{{ $gettext('Direction') }}</dt>
        <dd>{{ facts.direction }}</dd>
      </div>
    </dl>
    <div class="map-sheet-buttons">
      <button type="button" class="button" @click="$emit('show', [peak.lon, peak.lat])">
        {{ $gettext('Show on the map') }}
      </button>
      <button type="button" class="button is-primary" @click="$emit('open', peak.id)">
        {{ $gettext('Open its page') }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import './map-sheet.css';

import type { SeenPeak } from './panorama';
import { compassName } from './panorama-draw';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatLength } from '@/js/length-format';

const props = defineProps<{
  peak: SeenPeak;
  /** The altitude of the eye (m), null unknown: how much higher the peak is */
  eye: number | null;
  /** Seen from the device (the camera view: above you), not from a point of the map (the panorama: above the point) */
  fromDevice?: boolean;
}>();
defineEmits<{ close: []; show: [lonLat: [number, number]]; open: [id: number] }>();

const { $gettext, $language } = useGlobalProperties();

// a summit, a pass; else the type of a waypoint of a route (a hut, an access...)
const typeName = computed(() => {
  if (props.peak.type === 'pass') return $gettext('Pass');
  if (props.peak.type === 'summit') return $gettext('Summit');
  const name = $gettext(props.peak.type, 'waypoint_types');
  return name.charAt(0).toUpperCase() + name.slice(1);
});

const RAD = Math.PI / 180;

const facts = computed(() => {
  const { value, unit } = formatLength(props.peak.distance, $language.current);
  const above =
    props.peak.elevation !== null && props.eye !== null ? Math.round(props.peak.elevation - props.eye) : null;
  const degrees = ((Math.round(props.peak.azimuth / RAD) % 360) + 360) % 360;
  return {
    distance: `${value} ${unit}`,
    above: above === null ? '' : `${above > 0 ? '+' : above < 0 ? '−' : ''}${Math.abs(above)} m`,
    direction: `${compassName(degrees)} ${degrees}°`,
  };
});
</script>
