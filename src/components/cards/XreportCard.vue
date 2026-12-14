<template>
  <card-container :document="document" :target="target" :highlighted="highlighted">
    <card-title>
      <document-title :document="document" uppercase-first-letter class="is-ellipsed visited-title" />
    </card-title>

    <card-row>
      <card-region-item :document="document" />

      <card-elevation-item :elevation="document.elevation ?? undefined" />
    </card-row>

    <card-row>
      <span class="is-ellipsed" v-if="document.event_type">
        {{ $gettext(document.event_type, 'event_types') }}
      </span>
    </card-row>

    <card-row>
      <card-event-activity-item :event-activity="document.event_activity" />

      <span class="is-nowrap">
        {{ $dateUtils.toLocalizedString(document.date, 'll') }}
      </span>

      <marker-quality :quality="document.quality" />
    </card-row>
  </card-container>
</template>

<script setup lang="ts">
import CardContainer from './utils/CardContainer.vue';
import CardElevationItem from './utils/CardElevationItem.vue';
import CardEventActivityItem from './utils/CardEventActivityItem.vue';
import CardRegionItem from './utils/CardRegionItem.vue';
import CardRow from './utils/CardRow.vue';
import CardTitle from './utils/CardTitle.vue';
import { cardProps } from './utils/card';

import { documentProperty } from '@/js/properties';

defineProps({ ...cardProps, ...documentProperty });
</script>
