<template>
  <div class="document-card-container">
    <component
      :is="CARDS[documentType]"
      :document="document"
      class="document-card"
      :target="target"
      :highlighted="highlighted"
    />
    <delete-button v-if="showDeleteButton" @click="$emit('delete')" class="delete-button" />
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue';

import AreaCard from './AreaCard.vue';
import ArticleCard from './ArticleCard.vue';
import BookCard from './BookCard.vue';
import MapCard from './MapCard.vue';
import OutingCard from './OutingCard.vue';
import ProfileCard from './ProfileCard.vue';
import RouteCard from './RouteCard.vue';
import WaypointCard from './WaypointCard.vue';
import XreportCard from './XreportCard.vue';

import { documentProperty, useDocumentType } from '@/js/properties';

const props = defineProps({
  ...documentProperty,
  showDeleteButton: {
    type: Boolean,
    default: false,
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
defineEmits(['delete']);

const { documentType } = useDocumentType(props);

const CARDS: Record<string, Component> = {
  area: AreaCard,
  article: ArticleCard,
  book: BookCard,
  map: MapCard,
  outing: OutingCard,
  profile: ProfileCard,
  route: RouteCard,
  waypoint: WaypointCard,
  xreport: XreportCard,
};
</script>

<style scoped>
@import '@/assets/css/media.css';

.document-card-container {
  position: relative;

  .document-card {
    border-radius: var(--c2c-radius);
    border-left: 0;

    /*
     * The orange edge is the border of the link that fills the card, so that a visited document can turn it grey:
     * :visited only restyles the link and its content, and only their colors (the orange is opaque, as it has to be).
     */
    & :deep(.document-link) {
      display: block;
      border-left: 2px solid var(--c2c-color-base-c2c);
      border-radius: var(--c2c-radius) 0 0 var(--c2c-radius);
    }

    & :deep(.document-link:visited) {
      border-left-color: var(--c2c-visited-text);
    }
  }
}

.delete-button {
  position: absolute;
  top: -0.5rem;
  right: -0.5rem;
  font-size: 2rem;
}

@media screen and (--c2c-max-tablet) {
  .document-card-container .document-card {
    border-left: var(--c2c-card-border);

    & :deep(.document-link),
    & :deep(.document-link:visited) {
      border-left: 0;
      border-radius: 0;
    }
  }

  .delete-button {
    right: 0;
  }
}
</style>
