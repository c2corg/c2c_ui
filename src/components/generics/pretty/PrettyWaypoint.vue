<template>
  <span>
    <span :title="$gettext(waypoint.waypoint_type, 'waypoint_types')">
      <icon-waypoint-type :waypoint-type="waypoint.waypoint_type" class="has-text-normal" />
    </span>
    <span>&#8239;</span>
    <!-- thin space -->
    <document-title :document="waypoint" class="visited-title" /><span class="has-text-normal"
      >, {{ waypoint.elevation }}&nbsp;m</span
    >
  </span>
</template>

<script setup lang="ts">
defineProps({
  waypoint: {
    type: Object,
    required: true,
  },
});
</script>
