<template>
  <!-- a summit or a pass tapped in the panorama or the camera view: what it is, how far, how much higher, in which
       direction; its page (the title is the link) or the map -->
  <document-sheet
    class="peak-sheet"
    :title="peak.title"
    :to="{ name: 'waypoint', params: { id: peak.id } }"
    :tiles="tiles"
    @close="$emit('close')"
    @open="$emit('open', peak.id)"
  >
    <template #icon>
      <icon-waypoint-type :waypoint-type="peak.type" />
    </template>
    <template #subtitle>
      <span>
        {{ typeName }}
        <template v-if="peak.elevation !== null">· {{ peak.elevation }} m</template>
      </span>
    </template>
    <template #actions>
      <button type="button" class="button" @click="$emit('show', [peak.lon, peak.lat])">
        {{ $gettext('Show on the map') }}
      </button>
    </template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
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
    height: above === null ? '' : `${above > 0 ? '+' : ''}${Math.abs(above)} m`,
    below: above !== null && above < 0,
    direction: `${compassName(degrees)} ${degrees}°`,
  };
});

// a height without a sign under the eye: its label says it
const heightLabel = computed(() => {
  if (facts.value.below) return props.fromDevice ? $gettext('Below you') : $gettext('Below the point');
  return props.fromDevice ? $gettext('Above you') : $gettext('Above the point');
});

const tiles = computed(() => [
  { key: 'distance', label: $gettext('Distance'), value: facts.value.distance },
  ...(facts.value.height
    ? [
        {
          key: 'height',
          label: heightLabel.value,
          value: facts.value.height,
        },
      ]
    : []),
  { key: 'direction', label: $gettext('Direction'), value: facts.value.direction },
]);
</script>
