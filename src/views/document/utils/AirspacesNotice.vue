<template>
  <!-- the airspaces a paragliding document crosses (c2corg/c2c_ui#5359), under FL 115, the lowest first: as the notice
       of the sensitive areas (ProtectionAreasNotice.vue), each with its type, its class and its limits, as on the card
       of the map (AirspaceInformation.vue) -->
  <div v-if="airspaces.length" id="airspaces" class="notification is-info is-light airspaces-notice no-print">
    <strong v-translate>Airspaces</strong>
    <p>{{ intro }}</p>
    <ul>
      <li v-for="airspace of airspaces" :key="airspace.openaip_id" class="airspaces-notice-airspace">
        <p class="airspaces-notice-type">
          <span class="airspaces-notice-color" :style="{ backgroundColor: colorOf(airspace) }" />
          <span>{{ typeOf(airspace) }}</span>
        </p>
        <p class="airspaces-notice-name">{{ airspace.name || $gettext(airspaceTypeName(airspace.type)) }}</p>
        <p class="airspaces-notice-limits">
          {{ $gettext('Floor: %{limit}', { limit: floorOf(airspace) }) }} ·
          {{ $gettext('Ceiling: %{limit}', { limit: ceilingOf(airspace) }) }}
        </p>
      </li>
    </ul>
    <p v-translate>Please refer to the map.</p>
    <p class="airspaces-notice-source">
      <a href="https://www.openaip.net" target="_blank" rel="noopener">{{ source }}</a>
    </p>
    <p class="airspaces-notice-warning">{{ warning }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue';

import {
  AIRSPACE_COLORS,
  airspaceFamily,
  airspaceTypeName,
  formatAirspaceLimit,
  icaoClassLetter,
  type AirspaceProperties,
} from '@/components/map/airspaces';
import {
  crossedAirspaces,
  flownGeometry,
  isParaglidingDocument,
  MAX_FLOOR_FLIGHT_LEVEL,
  pointsExtent,
} from '@/components/map/airspaces-crossing';
import airspacesService from '@/js/apis/airspaces-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({
  // an outing, a route or a waypoint: only those of paragliding get the notice
  document: { type: Object as PropType<C2cDocument>, required: true },
});

const { $gettext, $ngettext } = useGlobalProperties();

const airspaces = ref<AirspaceProperties[]>([]);

// the airspaces of the box of the document, then those it really crosses; none when the API fails (the notice is a
// help, the map shows the airspaces too)
async function load(document: C2cDocument) {
  airspaces.value = [];
  if (!isParaglidingDocument(document)) return;
  const { points, flights } = flownGeometry(document);
  const extent = pointsExtent(points);
  if (!extent) return;
  try {
    const features = await airspacesService.fetchAirspaces(extent);
    // another document meanwhile
    if (document !== props.document) return;
    airspaces.value = crossedAirspaces(features, points, flights);
  } catch {
    airspaces.value = [];
  }
}

watch(
  () => props.document,
  (document) => void load(document),
  { immediate: true }
);

const level = `FL ${MAX_FLOOR_FLIGHT_LEVEL}`;
const intro = computed(() => {
  const n = airspaces.value.length;
  switch (props.document.type) {
    case 'r':
      return $ngettext(
        'This route crosses %{n} airspace whose floor is below %{level}:',
        'This route crosses %{n} airspaces whose floor is below %{level}:',
        n,
        { level }
      );
    case 'o':
      return $ngettext(
        'This outing crosses %{n} airspace whose floor is below %{level}:',
        'This outing crosses %{n} airspaces whose floor is below %{level}:',
        n,
        { level }
      );
    default:
      return $ngettext(
        'This place is in %{n} airspace whose floor is below %{level}:',
        'This place is in %{n} airspaces whose floor is below %{level}:',
        n,
        { level }
      );
  }
});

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

// openAIP, CC BY-NC 4.0, credited as on the card of the map; 'Source:' in the context of the data
const source = computed(() => `${$gettext('Source:', 'data')} openAIP (CC BY-NC 4.0)`);
const warning = computed(() =>
  $gettext('Not for operational use: check the official aeronautical information (AIP) and the NOTAMs before flying.')
);
</script>

<style scoped>
.airspaces-notice {
  overflow: hidden;
  margin-bottom: 1.5rem;
}

/* the text in the colour of the site, the title of the notice in that of the notice */
.airspaces-notice p {
  color: var(--c2c-text);
}

.airspaces-notice a {
  color: var(--c2c-link-text);
  text-decoration: none;
}

.airspaces-notice a:hover {
  text-decoration: underline;
}

.airspaces-notice ul {
  margin: 0.5rem 0;
}

.airspaces-notice-airspace {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
}

.airspaces-notice-airspace p {
  margin: 0;
}

.airspaces-notice-type {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.airspaces-notice-color {
  flex: none;
  width: 1rem;
  height: 1rem;
  border-radius: 2px;
  opacity: 0.8;
}

.airspaces-notice-name {
  font-weight: bold;
}

.airspaces-notice-limits,
.airspaces-notice-source {
  font-size: 0.875rem;
}

.airspaces-notice-warning {
  font-size: 0.875rem;
  font-weight: bold;
}
</style>
