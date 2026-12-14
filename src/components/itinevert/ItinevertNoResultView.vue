<template>
  <div class="no-result-view">
    <fa-icon :icon="['far', 'face-frown']" size="2xl" aria-hidden="true" />
    <span class="no-result-view-title" v-translate>No result found</span>
    <span class="no-result-view-description" v-translate>We can't find any results matching your search.</span>
    <span class="no-result-found" v-if="errorMessages[error?.id] ?? error?.message">
      {{ errorMessages[error?.id] ?? error?.message }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { useGlobalProperties } from '@/js/composables/global-properties';

defineProps({
  error: {
    type: Object,
    default: () => ({}),
  },
});

const { $gettext } = useGlobalProperties();

const errorMessages: Record<string, string> = {
  date_out_of_bounds: $gettext('Public transport schedules are not yet known for this period.'),
  // the API refuses the calls to Navitia: daily budget reached, switched off, or not counted
  navitia_budget_exceeded: $gettext('Public transport search is unavailable until tomorrow.'),
  navitia_disabled: $gettext('Public transport data is currently unavailable.'),
  navitia_budget_unavailable: $gettext('Public transport data is currently unavailable.'),
  // the journey job is unknown to the API: expired (its result is kept for a while) or lost
  unknown_job_id: $gettext('This search has expired, please search again.'),
};
</script>

<style scoped>
.no-result-found {
  color: red;
  font-size: 12px;
  font-style: italic;
}

.no-result-view {
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding-top: calc(var(--c2c-itinevert-header-height));
}

.no-result-view-title {
  font-size: 20px;
  font-weight: 600;
  margin-bottom: 6px;
}

.no-result-view-description {
  color: var(--c2c-grey);
  font-size: 14px;
}
</style>
