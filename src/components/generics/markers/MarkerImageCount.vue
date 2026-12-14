<template>
  <!-- it's not a simple icon (tooltip), so do not move it in icons folder -->
  <span v-if="imageCount && imageCount > 0" :title="$ngettext('%{n} image', '%{n} images', imageCount)">
    <icon-image />
  </span>
</template>

<script setup lang="ts">
defineProps({
  imageCount: {
    type: Number,
    default: null,
  },
});
</script>
