<template>
  <ul class="itinevert-partners">
    <li v-for="partner of partners" :key="partner.url">
      <a :href="partner.url" class="itinevert-partner" target="_blank" rel="noopener">
        <img :src="partner.logo" alt="" class="itinevert-partner-logo" loading="lazy" />
        <span class="itinevert-partner-name">{{ partner.name }}</span>
      </a>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { ITINEVERT_PARTNERS } from '@/js/itinevert-landing';

/** The module `partners` of the texts (markdown-modules.ts): the logos of the partners of Itinévert, to their sites */
const partners = ITINEVERT_PARTNERS;
</script>

<style scoped>
.itinevert-partners {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem 2.5rem;
  align-items: flex-start;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.itinevert-partner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  width: 9rem;
  color: var(--c2c-text);
  text-align: center;

  &:hover .itinevert-partner-name {
    color: var(--c2c-primary);
    text-decoration: underline;
  }
}

/* the logos come in all shapes: each in the same box, on white (some have no transparent background) */
.itinevert-partner-logo {
  width: 100%;
  height: 5rem;
  padding: 0.5rem;
  border-radius: var(--c2c-radius);
  background: var(--c2c-white);
  object-fit: contain;
}

@media screen {
  html[data-theme='dark'] .itinevert-partner-logo {
    background: white;
  }
}

.itinevert-partner-name {
  font-weight: 600;
  font-size: 0.9rem;
}
</style>
