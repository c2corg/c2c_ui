<template>
  <div class="card" :class="{ 'is-highlighted': highlighted }">
    <document-link :document="document" :target="target">
      <slot />
    </document-link>
  </div>
</template>

<script setup lang="ts">
defineProps({
  document: {
    type: Object,
    default: null,
  },
  target: {
    type: String,
    default: undefined,
  },
  highlighted: {
    type: Boolean,
    default: false,
  },
});
</script>

<style scoped>
.card {
  transition: 0.1s;
  border: var(--c2c-card-border);
  background: white;
}

.card:hover,
.is-highlighted {
  transition: 0.2s;
  box-shadow: var(--c2c-card-hover-shadow);
  background: var(--c2c-hover-background);
}

/* a document already visited: its title in the violet of --c2c-visited-text, not the markers beside it. In the dark theme
   App.vue colors .card span: the descendant selector is the one that wins */
.card a:visited :deep(.card-header-title > :not(.is-pulled-right)),
.card a:visited :deep(.card-header-title > :not(.is-pulled-right) *) {
  color: var(--c2c-visited-text);
}
</style>
