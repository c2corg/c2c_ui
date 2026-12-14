<template>
  <div class="card" :class="{ 'is-highlighted': highlighted }">
    <document-link :document="document" :target="target" visited>
      <span class="visited-marker" aria-hidden="true" />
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
  /* the surface of the card, which the marker of the visited documents has to match until the visit */
  --c2c-card-surface: white;

  transition: 0.1s;
  border: var(--c2c-card-border);
  background: var(--c2c-card-surface);
}

.card:hover,
.is-highlighted {
  --c2c-card-surface: var(--c2c-hover-background);

  transition: 0.2s;
  box-shadow: var(--c2c-card-hover-shadow);
}

/*
 * The bar on the left of a card whose document is already visited. :visited only lets a style change colors, and keeps
 * the opacity of the unvisited one: the bar is always there, painted in the surface of the card (opaque, so invisible)
 * until the visit gives it its color. Only the cards: the table and the lists keep the grey title.
 */
.visited-marker {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 4px;
  border-radius: 0.25rem 0 0 0.25rem;
  background-color: var(--c2c-card-surface);
  transition: inherit;
  pointer-events: none;
}

.has-visited-title:visited .visited-marker {
  background-color: var(--c2c-visited-text);
}
</style>
