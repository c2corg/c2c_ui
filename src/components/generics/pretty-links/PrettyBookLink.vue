<template>
  <document-link :document="book" visited class="pretty-book-link has-hover-background">
    <pretty-book :book="book" />
  </document-link>
</template>

<script setup lang="ts">
defineProps({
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
