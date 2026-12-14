<template>
  <document-link :document="outing" :visited="visited" class="pretty-outing-link has-hover-background">
    <pretty-outing :outing="outing" />
  </document-link>
</template>

<script setup lang="ts">
defineProps({
  // false where the link is not a way to read the document (the association editor)
  visited: {
    type: Boolean,
    default: true,
  },
  outing: {
    type: Object,
    required: true,
  },
});
</script>

<style scoped>
.pretty-outing-link {
  display: block;
  line-height: 1.4rem;
}
</style>
