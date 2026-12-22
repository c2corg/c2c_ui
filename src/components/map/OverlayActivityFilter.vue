<template>
  <!-- the activities of the filter of the lists (QueryItem.vue), on the key of the overlays: ticking one applies it at once -->
  <div class="overlay-activity-filter">
    <p class="overlay-activity-hint">{{ $gettext('One selection for the Outings and the Routes overlays.') }}</p>
    <query-item :field="field" :url-key="OVERLAY_ACTIVITIES_URL_KEY" :read="read" show-labels />
    <footer class="overlay-activity-footer">
      <button type="button" class="overlay-activity-clear" :disabled="!activities.length" @click="clear">
        {{ $gettext('Clear') }}
      </button>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { OVERLAY_ACTIVITIES_URL_KEY } from './map-url-keys';
import { activitiesField, useOverlayActivities } from './overlay-activities';

import QueryItem from '@/views/documents/utils/QueryItem.vue';

const field = activitiesField();
const { activities, clear } = useOverlayActivities();
// the toggles show what the overlays are filtered by, not the URL as it was written (?oact=hiking,hiking)
const read = () => activities.value;
</script>

<style scoped>
.overlay-activity-hint {
  margin: 0 0 0.5rem;
  color: var(--app-text-muted);
  font-size: 0.75rem;
}

/* three activities per row, the name under the icon */
.overlay-activity-filter :deep(.field) {
  margin: 0;
}

.overlay-activity-filter :deep(.control) {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.overlay-activity-filter :deep(.input-item) {
  box-sizing: border-box;
  width: auto;
  margin: 0;
  padding: 6px 2px;
  font-size: 30px;
  border: 1px solid var(--app-border);
  border-radius: 8px;

  &:focus-visible {
    outline: 2px solid var(--c2c-primary);
    outline-offset: 1px;
  }

  &[checked] {
    border-color: var(--c2c-primary);
    background: var(--app-accent-background);

    .input-label {
      font-weight: 600;
    }
  }
}

.overlay-activity-filter :deep(.input-label) {
  font-size: 0.75rem;
  line-height: 1.2;
}

.overlay-activity-footer {
  display: flex;
  margin-top: 0.6rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--app-border);
}

.overlay-activity-clear {
  padding: 0;
  color: var(--c2c-link-text);
  font-size: 0.8rem;
  text-decoration: underline;
  background: none;
  border: 0;
  cursor: pointer;

  &:disabled {
    color: var(--app-text-muted);
    text-decoration: none;
    cursor: default;
  }
}
</style>
