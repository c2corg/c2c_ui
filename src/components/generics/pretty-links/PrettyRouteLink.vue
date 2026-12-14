<template>
  <document-link :document="route" :visited="visited" class="pretty-route-link has-hover-background">
    <pretty-route
      :route="route"
      :hide-activities="hideActivities"
      :hide-area="hideArea"
      :hide-orientation="hideOrientation"
      :hide-height-diff-difficulties="hideHeightDiffDifficulties"
    />
  </document-link>
</template>

<script setup lang="ts">
defineProps({
  // false where the link is not a way to read the document (the association editor)
  visited: {
    type: Boolean,
    default: true,
  },
  route: {
    type: Object,
    required: true,
  },
  hideActivities: {
    type: Boolean,
    default: false,
  },
  hideArea: {
    type: Boolean,
    default: false,
  },
  hideOrientation: {
    type: Boolean,
    default: false,
  },
  hideHeightDiffDifficulties: {
    type: Boolean,
    default: false,
  },
});
</script>

<style scoped>
.pretty-route-link {
  display: block;
}
</style>
