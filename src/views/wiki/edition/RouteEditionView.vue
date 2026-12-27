<template>
  <edition-container :mode="mode" :document="document" :is-loading="saving" @save="save">
    <!-- shown once loaded, as the container is -->
    <template v-if="document">
      <form-section
        ref="general"
        :title="$gettext('General information')"
        :sub-title="
          $gettext(
            'Main information about the route, such as title, activity, GPS, and waypoint (which mountain, place).'
          )
        "
        expanded-on-load
      >
        <div class="columns is-1">
          <form-field
            class="is-narrow"
            :label="$gettext('waypoint')"
            :document="document"
            :field="fields.main_waypoint_id"
          />
          <form-field :document="document" :field="fields.title" />
        </div>
        <div class="columns is-multiline">
          <form-field class="is-narrow" :document="document" :field="fields.climbing_outdoor_type" />
          <form-field class="is-12" :document="document" :field="fields.activities" />
        </div>

        <map-input-row :document="document" geom-detail-editable ref="map" />

        <associations-input-row :document="document" :field="fields.waypoints" />
        <access-panel v-if="access.shown.value" :access="access" :document="document" />
        <associations-input-row :document="document" :field="fields.routes" />
        <associations-input-row :document="document" :field="fields.articles" />
        <associations-input-row :document="document" :field="fields.books" />
        <associations-input-row :document="document" :field="fields.xreports" />
      </form-section>

      <form-section
        :title="$gettext('configuration')"
        :sub-title="
          $gettext(
            'Data like orientation, rock type, route type (such as return trip or loop) and route configuration type (such as ridge or gully).'
          )
        "
      >
        <div class="columns is-multiline">
          <form-field class="is-12" :document="document" :field="fields.orientations" />
          <form-field class="is-12" :document="document" :field="fields.route_types" />
          <form-field class="is-12" :document="document" :field="fields.configuration" />
          <form-field class="is-12" :document="document" :field="fields.rock_types" />
        </div>
      </form-section>

      <form-section
        :title="$gettext('numbers')"
        :sub-title="$gettext('Information about the terrain, like elevations, lengths...')"
      >
        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.elevation_min" />
          <form-field class="is-6" :document="document" :field="fields.elevation_max" />

          <form-field class="is-6" :document="document" :field="fields.height_diff_up" />
          <form-field class="is-6" :document="document" :field="fields.height_diff_down" />
          <form-field class="is-6" :document="document" :field="fields.height_diff_access" />
          <form-field class="is-6" :document="document" :field="fields.height_diff_difficulties" />

          <form-field class="is-6" :document="document" :field="fields.difficulties_height" />
          <form-field class="is-6" :document="document" :field="fields.route_length" :divisor="1000" unit="km" />
        </div>
        <div class="columns is-multiline">
          <form-field class="is-4" :document="document" :field="fields.mtb_length_asphalt" :divisor="1000" unit="km" />
          <form-field class="is-4" :document="document" :field="fields.mtb_length_trail" :divisor="1000" unit="km" />
          <form-field class="is-4" :document="document" :field="fields.mtb_height_diff_portages" />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-4" :document="document" :field="fields.lift_access" />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.durations"
            :label="$gettext('durations (days)')"
          />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-4" :document="document" :field="fields.slackline_type" />
          <form-field class="is-4" :document="document" :field="fields.slackline_height" />
        </div>
      </form-section>

      <form-section
        :title="$gettext('ratings')"
        :sub-title="$gettext('Everything about ratings : difficulties, exposition...')"
      >
        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.global_rating" />
          <form-field class="is-6" :document="document" :field="fields.rock_free_rating" />
          <form-field class="is-6" :document="document" :field="fields.rock_required_rating" />
          <form-field class="is-6" :document="document" :field="fields.aid_rating" />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.labande_global_rating" />
          <form-field class="is-6" :document="document" :field="fields.labande_ski_rating" />
          <form-field class="is-6" :document="document" :field="fields.ski_rating" />
          <form-field class="is-6" :document="document" :field="fields.ski_exposition" />
          <form-field class="is-12" :document="document" :field="fields.slope" />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.ice_rating" />
          <form-field class="is-6" :document="document" :field="fields.mixed_rating" />
          <form-field class="is-6" :document="document" :field="fields.snowshoe_rating" />
          <form-field class="is-6" :document="document" :field="fields.via_ferrata_rating" />
          <form-field class="is-6" :document="document" :field="fields.hiking_rating" />
        </div>

        <div class="columns is-multiline">
          <form-field :document="document" :field="fields.mtb_down_rating" />
          <form-field :document="document" :field="fields.mtb_up_rating" />
          <form-field :document="document" :field="fields.hiking_mtb_exposition" />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.equipment_rating" />
          <form-field class="is-6" :document="document" :field="fields.engagement_rating" />
          <form-field class="is-6" :document="document" :field="fields.exposition_rock_rating" />
          <form-field class="is-6" :document="document" :field="fields.risk_rating" />
        </div>

        <!-- TODO slope -->
      </form-section>

      <form-section
        :title="$gettext('Description')"
        :sub-title="
          $gettext(
            'This is where you may describe the route extensively, maybe starting with a brief summary and then developing the description (including approach, descent, etc.). Don\'t forget to mention the route history if you know it.'
          )
        "
      >
        <div class="columns is-multiline">
          <form-field class="is-12" :document="document" :field="fields.summary" />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.route_history"
            :placeholder="$gettext('Describe historical information about the route (date, names..) here')"
          />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.description"
            :placeholder="descriptionPlaceholder"
          />
          <form-field class="is-12" :document="document" :field="fields.slackline_anchor1" />
          <form-field class="is-12" :document="document" :field="fields.slackline_anchor2" />
          <form-field class="is-12" :document="document" :field="fields.remarks" />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.gear"
            :placeholder="$gettext('Describe here the gear needed for this route')"
          />
          <form-field class="is-12" :document="document" :field="fields.glacier_gear" />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.external_resources"
            :placeholder="$gettext('Books and websites not already associated to this route')"
          />

          <quality-field class="is-4" :document="document" />
        </div>
      </form-section>

      <access-reminder v-if="access.shown.value" :linked="access.linked.value.length" @show="showAccessPanel" />
    </template>
  </edition-container>
</template>

<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import AccessPanel, { ACCESS_PANEL_ID } from './utils/AccessPanel.vue';
import AccessReminder from './utils/AccessReminder.vue';
import AssociationsInputRow from './utils/AssociationsInputRow.vue';
import EditionContainer from './utils/EditionContainer.vue';
import FormField from './utils/FormField.vue';
import FormSection from './utils/FormSection.vue';
import MapInputRow from './utils/MapInputRow.vue';
import QualityField from './utils/QualityField.vue';
import { useDocumentEdition, useFitMapOnFirstGeometry } from './utils/document-edition';

import { useAccessSuggestions } from '@/js/composables/access-suggestions';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type Field from '@/js/constants/Field';

const { $gettext } = useGlobalProperties();
const route = useRoute();

const { fields, saving, mode, document, save } = useDocumentEdition({ afterLoad, beforeSave, afterSave });

// where the route starts: the accesses to link, when it has none
const access = useAccessSuggestions(document);
const general = useTemplateRef<InstanceType<typeof FormSection>>('general');

function showAccessPanel() {
  general.value?.expand();
  const panel = window.document.getElementById(ACCESS_PANEL_ID);
  panel?.scrollIntoView({ block: 'start' });
  panel?.focus({ preventScroll: true });
}

const map = useTemplateRef<InstanceType<typeof MapInputRow>>('map');

const descriptionPlaceholder = computed(() => {
  if (
    document.value &&
    ['mountain_climbing', 'rock_climbing', 'ice_climbing'].find((act) => document.value!.activities!.includes(act))
  ) {
    return $gettext('Describe the route following the structure below');
  }
  return undefined;
});

function afterLoad() {
  // on creation from a waypoint, set this waypoint as main
  if (mode.value === 'add' && route.query.w) {
    document.value!.main_waypoint_id = parseInt(String(route.query.w));
  }
}

function beforeSave() {
  if (document.value!.climbing_outdoor_type === 'bloc') {
    handleRockFreeRating('single');
  }
}

function afterSave() {
  if (document.value!.climbing_outdoor_type === 'bloc') {
    handleRockFreeRating('bloc');
  }
}

// the access taken as main waypoint for want of another one
let mainByDefault: number | null = null;

function onWaypointsAssociation() {
  // the document is null while another one loads (e.g. from add to edit, or another lang), or has no associations
  if (!document.value?.associations?.waypoints) {
    return;
  }

  const doc = document.value;
  const waypoints = doc.associations!.waypoints!;

  // clean main waypoint if it is missing from associated waypoints
  if (waypoints.findIndex((wp) => wp.document_id === doc.main_waypoint_id) === -1) {
    doc.main_waypoint_id = null;
  }

  if (mode.value !== 'add') {
    return;
  }
  // an access taken as main for want of another waypoint gives way to the first one that comes
  const place = waypoints.find((wp) => wp.waypoint_type !== 'access');
  if (place && mainByDefault !== null && doc.main_waypoint_id === mainByDefault) {
    doc.main_waypoint_id = null;
  }
  // on creation mode, if main waypoint is null, and some waypoints are associated, take the first
  if (doc.main_waypoint_id === null && waypoints.length !== 0) {
    doc.main_waypoint_id = (place ?? waypoints[0]).document_id;
    mainByDefault = place ? null : waypoints[0].document_id!;
  }
}

function handleRockFreeRating(climbingType: string | undefined) {
  const doc = document.value;
  if (!doc) {
    return;
  }
  const toCase =
    climbingType === 'bloc' ? (grade: string) => grade.toUpperCase() : (grade: string) => grade.toLowerCase();
  const field = fields.value.rock_free_rating;

  // rock_free_rating is optional
  if (doc.rock_free_rating) {
    doc.rock_free_rating = toCase(doc.rock_free_rating as string);
  }

  // fields are the definitions shared with the other forms and the search filters:
  // give this form its own copy of the field instead of changing them
  const values = (field.values as string[]).map(toCase);
  fields.value = {
    ...fields.value,
    rock_free_rating: Object.assign(Object.create(Object.getPrototypeOf(field)) as Field, field, { values }),
  };
}

// another one chosen: from then on, the main waypoint is the user's choice, even the same access chosen again
watch(
  () => document.value?.main_waypoint_id,
  (id) => {
    if (id !== mainByDefault) {
      mainByDefault = null;
    }
  }
);
// deep 1: also when a waypoint is added to the array, as Vue 2 array watchers did
watch(() => document.value?.associations?.waypoints, onWaypointsAssociation, { deep: 1 });
watch(() => document.value?.climbing_outdoor_type as string | undefined, handleRockFreeRating, { immediate: true });

useFitMapOnFirstGeometry(document, map, { withTrack: true });
</script>
