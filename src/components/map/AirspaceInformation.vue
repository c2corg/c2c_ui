<template>
  <!-- the card of the airspaces under a click, in the popup of the map: each with its type, its class and its limits,
       the lowest first, then the source and the warning. No date: the tiles have none (c2corg/v6_api#3021) -->
  <icon-popup class="airspace-card" :color="AIRSPACE_COLORS.controlled" closable @close="$emit('close')">
    <template #header>{{ $gettext('Airspaces') }}</template>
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
          <p>{{ $gettext('Floor') }}: {{ floorOf(airspace) }}</p>
          <p>{{ $gettext('Ceiling') }}: {{ ceilingOf(airspace) }}</p>
        </li>
      </ul>
      <p v-if="hidden" class="airspace-more">{{ $gettext('+ %{count} more airspaces here', { count: hidden }) }}</p>
      <p class="airspace-source">
        <a href="https://www.openaip.net" target="_blank" rel="noopener">{{ source }}</a>
      </p>
      <p class="airspace-warning">{{ warning }}</p>
    </div>
  </icon-popup>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import {
  AIRSPACE_COLORS,
  airspaceFamily,
  airspaceTypeName,
  formatAirspaceLimit,
  icaoClassLetter,
  type AirspaceProperties,
} from './airspaces';

import IconPopup from '@/components/yeti/maplibre/popups/IconPopup.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';

// a card stays small on a phone: the lowest ones, those a pilot meets first
const MAX_SHOWN = 4;

const props = defineProps({
  // under the click, the lowest first (airspacesUnder)
  airspaces: { type: Array as PropType<AirspaceProperties[]>, required: true },
});
defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const shown = computed(() => props.airspaces.slice(0, MAX_SHOWN));
const hidden = computed(() => Math.max(0, props.airspaces.length - MAX_SHOWN));

const colorOf = (airspace: AirspaceProperties) => AIRSPACE_COLORS[airspaceFamily(airspace.type)];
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

// openAIP, CC BY-NC 4.0: credited on the card too
const source = computed(() => `${$gettext('Source:')} openAIP (CC BY-NC 4.0)`);
const warning = computed(() =>
  $gettext('Not for operational use: check the official aeronautical information (AIP) and the NOTAMs before flying.')
);
</script>

<style scoped>
.airspace-content {
  width: 300px;
  max-width: 100%;
  font-size: 0.9em;
  text-align: left;
  user-select: text;

  p {
    margin-bottom: 0.25rem;
  }

  .airspace-warning {
    margin-bottom: 0;
  }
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
