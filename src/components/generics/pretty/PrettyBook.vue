<template>
  <span>
    <icon-book class="has-text-normal" />
    <document-title :document="book" class="visited-title" />,
    <em class="has-text-normal">{{ book.author }}</em>
  </span>
</template>

<script setup lang="ts">
defineProps({
  book: {
    type: Object,
    required: true,
  },
});
</script>
