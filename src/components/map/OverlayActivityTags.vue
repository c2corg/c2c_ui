<template>
  <!-- the activities the overlays are filtered by, under their chips -->
  <div v-if="activities.length" class="overlay-activity-tags">
    <span v-for="activity of activities" :key="activity" class="tag">
      <icon-activity :activity="activity" />
      <span class="overlay-activity-tag-name">{{ $gettext(activity, 'activities') }}</span>
      <button
        type="button"
        class="delete is-small"
        :title="$gettext('Remove %{name}', { name: $gettext(activity, 'activities') })"
        :aria-label="$gettext('Remove %{name}', { name: $gettext(activity, 'activities') })"
        @click="remove(activity)"
      />
    </span>
    <button type="button" class="overlay-activity-clear" @click="clear">{{ $gettext('Clear') }}</button>
  </div>
</template>

<script setup lang="ts">
import { useOverlayActivities } from './overlay-activities';

const { activities, remove, clear } = useOverlayActivities();
</script>

<style scoped>
.overlay-activity-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  padding: 6px 4px 0 0;
}

.tag {
  gap: 0.3em;
  max-width: 100%;
}

.overlay-activity-tag-name {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* on the blue panel of the layers, and on its light form in a page */
.overlay-activity-clear {
  padding: 0 2px;
  color: inherit;
  font-size: 0.8em;
  text-decoration: underline;
  background: none;
  border: 0;
  cursor: pointer;
}
</style>
