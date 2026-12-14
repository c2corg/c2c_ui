<template>
  <document-link :document="waypoint" :visited="visited" class="pretty-waypoint-link has-hover-background">
    <pretty-waypoint :waypoint="waypoint" />
  </document-link>
</template>

<script setup lang="ts">
defineProps({
  // false where the link is not a way to read the document (the association editor)
  visited: {
    type: Boolean,
    default: true,
  },
  waypoint: {
    type: Object,
    required: true,
  },
});
</script>

<style scoped>
.pretty-waypoint-link {
  display: block;
}
</style>
