<template>
  <card-container :document="document" :target="target" :highlighted="highlighted">
    <card-title>
      <document-title :document="document" class="is-ellipsed-tablet visited-title" />
    </card-title>

    <card-row>
      <card-region-item :document="document" />
    </card-row>

    <card-row>
      <span class="is-nowrap">
        <icon-ratings class="card-icon" />
        <document-rating :document="document" />
      </span>

      <card-elevation-item :elevation="document.elevation_max ?? undefined" class="is-ellipsed" />

      <span v-if="document.height_diff_up" class="is-ellipsed" :title="$gettext('height_diff_up')">
        <icon-height-diff-up class="card-icon" />
        {{ document.height_diff_up }}&nbsp;m
      </span>

      <span v-if="document.height_diff_difficulties" class="is-ellipsed" :title="$gettext('height_diff_difficulties')">
        <fa-icon icon="arrows-alt-v" class="card-icon" />
        {{ document.height_diff_difficulties }}&nbsp;m
      </span>
    </card-row>

    <card-row>
      <card-activities-item :activities="document.activities ?? undefined" />

      <span class="card-icon">
        <!-- Englobing span is mandatory for tooltip ?? -->
        <marker-gps-trace v-if="document.geometry?.has_geom_detail" />
      </span>

      <span
        v-if="document.orientations && document.orientations.length != 0"
        class="is-ellipsed"
        :title="$gettext('orientations')"
      >
        <fa-icon icon="compass" class="card-icon" />
        {{ document.orientations.join(', ') }}
      </span>

      <marker-quality :quality="document.quality" />
    </card-row>

    <card-row v-if="routeAccess(document.document_id)">
      <card-itinevert-item :document-id="document.document_id" />
    </card-row>

    <!-- the journey the check found: its steps, on the map, on the route page -->
    <card-row v-if="routeCheck(document.document_id)?.answer?.outbound?.sections?.length">
      <card-itinevert-journey :document-id="document.document_id" />
    </card-row>
  </card-container>
</template>

<script setup lang="ts">
import CardActivitiesItem from './utils/CardActivitiesItem.vue';
import CardContainer from './utils/CardContainer.vue';
import CardElevationItem from './utils/CardElevationItem.vue';
import CardItinevertItem from './utils/CardItinevertItem.vue';
import CardItinevertJourney from './utils/CardItinevertJourney.vue';
import CardRegionItem from './utils/CardRegionItem.vue';
import CardRow from './utils/CardRow.vue';
import CardTitle from './utils/CardTitle.vue';
import { cardProps } from './utils/card';

import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { documentProperty } from '@/js/properties';

defineProps({ ...cardProps, ...documentProperty });

// the access by public transport, in the search of the url
const { routeAccess, routeCheck } = useItinevertSearch();
</script>
