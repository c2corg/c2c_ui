<template>
  <!-- the airspaces a paragliding document crosses (c2corg/c2c_ui#5359), under FL 115, the lowest first: as the notice
       of the sensitive areas (ProtectionAreasNotice.vue), each with its type, its class and its limits, as on the card
       of the map (AirspaceInformation.vue). One airspace is shown whole; several, one folded line each (the page of an
       outing may show both notices), all there is to know about it once unfolded -->
  <div v-if="airspaces.length" id="airspaces" class="notification is-info is-light airspaces-notice no-print">
    <strong v-translate>Airspaces</strong>
    <p>{{ intro }}</p>
    <component
      :is="folded ? 'details' : 'div'"
      v-for="airspace of airspaces"
      :key="airspace.openaip_id"
      class="airspaces-notice-airspace"
    >
      <component :is="folded ? 'summary' : 'p'" class="airspaces-notice-header">
        <span class="airspaces-notice-summary">
          <span class="airspaces-notice-color" :style="{ backgroundColor: colorOf(airspace) }" />
          <strong class="airspaces-notice-name">{{ nameOf(airspace) }}</strong>
          <span class="airspaces-notice-type">{{ typeOf(airspace) }}</span>
        </span>
      </component>
      <p class="airspaces-notice-limits">
        {{ $gettext('Floor: %{limit}', { limit: floorOf(airspace) }) }} ·
        {{ $gettext('Ceiling: %{limit}', { limit: ceilingOf(airspace) }) }}
      </p>
    </component>
    <p class="airspaces-notice-hint" v-translate>Please refer to the map.</p>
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
// several airspaces: a line each, unfolded on demand
const folded = computed(() => airspaces.value.length > 1);

// the airspaces of the box of the document, then those it really crosses; none when the API fails (the notice is a
// help, the map shows the airspaces too). The answer for a document left meanwhile is dropped, whether it comes or fails
async function load(document: C2cDocument) {
  airspaces.value = [];
  if (!isParaglidingDocument(document)) return;
  const geometry = flownGeometry(document);
  const extent = pointsExtent(geometry.points);
  if (!extent) return;
  let crossed: AirspaceProperties[] = [];
  try {
    crossed = crossedAirspaces(await airspacesService.fetchAirspaces(extent), geometry);
  } catch {
    crossed = [];
  }
  if (document === props.document) airspaces.value = crossed;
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
// its name, or its type without one
const nameOf = (airspace: AirspaceProperties) => airspace.name || $gettext(airspaceTypeName(airspace.type));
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
/* as the notice of the sensitive areas (ProtectionAreasNotice.vue) */
.airspaces-notice {
  overflow: hidden;
  margin-bottom: 1.5rem;
  padding: 1.25rem 1.5rem 1.25rem calc(1.5rem - 4px); /* no button to close it; the edge is part of the margin */
  border: var(--c2c-card-border);
  border-left: 4px solid var(--airspaces-edge, currentcolor);
  border-radius: 8px;
}

@media screen {
  html[data-theme='dark'] .airspaces-notice.notification {
    --airspaces-edge: var(--c2c-blue-on-dark);
    --airspaces-separator: rgba(255, 255, 255, 0.12);

    background: var(--app-surface);
  }
}

/* the text in the colour of the site, the title of the notice in that of the notice */
.airspaces-notice p,
.airspaces-notice-airspace {
  color: var(--c2c-text);
}

.airspaces-notice a {
  color: var(--c2c-link-text);
  text-decoration: none;
}

.airspaces-notice a:hover {
  text-decoration: underline;
}

.airspaces-notice-airspace {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--airspaces-separator, rgba(0, 0, 0, 0.08));
}

.airspaces-notice-airspace + .airspaces-notice-hint {
  margin-top: 0.5rem;
}

.airspaces-notice-airspace p {
  margin: 0;
}

.airspaces-notice-header {
  margin: 0;
}

.airspaces-notice-summary {
  position: relative;
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  align-items: center;
}

/* folded, a line: the marker of the details before the name, and what it unfolds under the name */
summary.airspaces-notice-header {
  padding-left: 1.125rem;
  cursor: pointer;
  list-style: none;
}

summary.airspaces-notice-header::-webkit-details-marker {
  display: none;
}

summary .airspaces-notice-summary::before {
  content: '▸';
  position: absolute;
  top: 0;
  left: -1.125rem;
  color: var(--c2c-link-text);
  transition: transform 0.15s;
}

details[open] > summary .airspaces-notice-summary::before {
  transform: rotate(90deg);
}

details > .airspaces-notice-limits {
  padding-left: 1.125rem;
}

.airspaces-notice-color {
  flex: none;
  width: 1rem;
  height: 1rem;
  border-radius: 2px;
  opacity: 0.8;
}

.airspaces-notice-type,
.airspaces-notice-limits,
.airspaces-notice-hint,
.airspaces-notice-source {
  font-size: 0.875rem;
}

.airspaces-notice-warning {
  font-size: 0.875rem;
  font-weight: bold;
}
</style>
