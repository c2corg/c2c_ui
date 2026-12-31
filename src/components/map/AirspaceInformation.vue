<template>
  <!-- the airspaces under a click, in the sheet of the documents (DocumentSheet.vue), as a sensitive area: below a low
       map (the box of a document page), from the bottom of a large one; it hides neither the airspaces nor the map. Each
       with its type, its class and its limits, the lowest first, then the source and the warning. No date: the tiles
       have none (c2corg/v6_api#3021) -->
  <document-sheet class="map-document-sheet airspace-sheet" :title="$gettext('Airspaces')" @close="$emit('close')">
    <!-- the colour of the lowest one on the map -->
    <template #icon><span class="airspace-color" :style="{ backgroundColor: colorOf(airspaces[0]) }" /></template>
    <template #subtitle>
      <span>{{ $ngettext('%{n} airspace here', '%{n} airspaces here', airspaces.length) }}</span>
    </template>
    <slot name="before" />
    <div class="airspace-content">
      <!-- the types of airspaces.ts: $gettext('Restricted area') $gettext('Danger area') $gettext('Prohibited area')
           $gettext('Gliding sector') $gettext('Air sports or recreational activity')
           $gettext('Low altitude overflight restriction') $gettext('Airspace') -->
      <ul>
        <li v-for="airspace of shown" :key="airspace.openaip_id" class="airspace">
          <p class="airspace-type">
            <span class="airspace-color" :style="{ backgroundColor: colorOf(airspace) }" />
            <span>{{ typeOf(airspace) }}</span>
          </p>
          <p class="airspace-name">{{ airspace.name || $gettext(airspaceTypeName(airspace.type)) }}</p>
          <p>{{ $gettext('Floor: %{limit}', { limit: floorOf(airspace) }) }}</p>
          <p>{{ $gettext('Ceiling: %{limit}', { limit: ceilingOf(airspace) }) }}</p>
        </li>
      </ul>
      <p v-if="hidden" class="airspace-more">
        {{ $ngettext('+ %{n} more airspace here', '+ %{n} more airspaces here', hidden) }}
      </p>
      <p class="airspace-source">
        <a href="https://www.openaip.net" target="_blank" rel="noopener">{{ source }}</a>
      </p>
      <p class="airspace-warning">{{ warning }}</p>
    </div>
    <!-- what else is under the click: the list of the tracks (TracksHereSheet.vue) -->
    <slot />
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import {
  AIRSPACE_COLORS,
  airspaceFamily,
  airspaceTypeName,
  formatAirspaceLimit,
  icaoClassLetter,
  type AirspaceProperties,
} from './airspaces';

import { useGlobalProperties } from '@/js/composables/global-properties';

// the sheet stays small on a phone: the lowest ones, those a pilot meets first
const MAX_SHOWN = 4;

const props = defineProps({
  // under the click, the lowest first (airspacesUnder)
  airspaces: { type: Array as PropType<AirspaceProperties[]>, required: true },
});
defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const shown = computed(() => props.airspaces.slice(0, MAX_SHOWN));
const hidden = computed(() => Math.max(0, props.airspaces.length - MAX_SHOWN));

const colorOf = (airspace: AirspaceProperties | undefined) =>
  airspace ? AIRSPACE_COLORS[airspaceFamily(airspace.type)] : AIRSPACE_COLORS.controlled;
// its type, and its ICAO class when it has one
function typeOf(airspace: AirspaceProperties) {
  const type = $gettext(airspaceTypeName(airspace.type));
  const letter = icaoClassLetter(airspace.icao_class);
  return letter ? `${type} · ${$gettext('Class %{letter}', { letter })}` : type;
}
const floorOf = (airspace: AirspaceProperties) =>
  formatAirspaceLimit(airspace.lower_value, airspace.lower_unit, airspace.lower_datum, $gettext('Ground'));
const ceilingOf = (airspace: AirspaceProperties) =>
  formatAirspaceLimit(airspace.upper_value, airspace.upper_unit, airspace.upper_datum, $gettext('Ground'));

// openAIP, CC BY-NC 4.0: credited on the sheet too. In the context of the data: 'Source:' alone is the source document
// of a merge
const source = computed(() => `${$gettext('Source:', 'data')} openAIP (CC BY-NC 4.0)`);
const warning = computed(() =>
  $gettext('Not for operational use: check the official aeronautical information (AIP) and the NOTAMs before flying.')
);
</script>

<style scoped>
.airspace-content {
  font-size: 0.9em;
  text-align: left;

  p {
    margin-bottom: 0.25rem;
  }

  .airspace-warning {
    margin-bottom: 0;
  }
}

/* the colour of the lowest airspace, on a neutral circle rather than the orange one of the documents */
.airspace-sheet :deep(.document-sheet-icon) {
  background: var(--c2c-grey-lighter);
}

.airspace + .airspace {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--c2c-grey-lighter);
}

.airspace-type {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.airspace-color {
  flex: none;
  width: 1rem;
  height: 1rem;
  border-radius: 2px;
  opacity: 0.8;
}

.airspace-name {
  font-weight: bold;
}

.airspace-more {
  margin-top: 0.5rem;
  font-style: italic;
}

.airspace-source {
  margin-top: 0.75rem;
  font-size: 0.857em;
}

.airspace-warning {
  font-size: 0.857em;
  font-weight: bold;
}
</style>
