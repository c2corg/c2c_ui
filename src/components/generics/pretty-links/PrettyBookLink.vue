<template>
  <document-link :document="book" :visited="visited" class="pretty-book-link has-hover-background">
    <pretty-book :book="book" />
  </document-link>
</template>

<script setup lang="ts">
defineProps({
  // false where the link is not a way to read the document (the association editor)
  visited: {
    type: Boolean,
    default: true,
  },
  book: {
    type: Object,
    required: true,
  },
});
</script>

<style scoped>
.pretty-book-link {
  display: block;
}
</style>
