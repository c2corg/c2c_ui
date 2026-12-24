<template>
  <!-- the card of an icon of the map (a station, a beacon, an avalanche), in the sheet of the map: the icon clicked, its
       name, linked to its page on the site of its network, and what the network has of it -->
  <document-sheet class="map-document-sheet station-sheet" :title="title" :href="href" @close="$emit('close')">
    <template #icon><img :src="icon" alt="" /></template>
    <template #subtitle>
      <span>{{ subtitle }}</span>
    </template>

    <ul v-if="graphs.length" class="station-sheet-graphs">
      <li v-for="graph of graphs" :key="graph.label">
        <a :href="graph.href" target="_blank" rel="noopener">
          <img :src="graph.image" alt="" />
          <span>{{ graph.label }} <fa-icon icon="external-link-alt" /></span>
        </a>
      </li>
    </ul>

    <a v-if="credit" class="station-sheet-credit" :href="`https://${credit}`" target="_blank" rel="noopener"
      >© {{ credit }}</a
    >
  </document-sheet>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import DocumentSheet from '@/components/map/DocumentSheet.vue';

export type StationGraph = { label: string; image: string; href: string | undefined };

defineProps({
  title: { type: String, required: true },
  // the network it is of
  subtitle: { type: String, required: true },
  // the image of its icon on the map
  icon: { type: String, required: true },
  // its page
  href: { type: String, default: undefined },
  graphs: { type: Array as PropType<StationGraph[]>, default: () => [] },
  // the site of the network (its host), when it is to be credited
  credit: { type: String, default: undefined },
});
defineEmits<{ close: [] }>();
</script>

<style scoped>
/* the icon of the map, whole: no disc behind it */
.station-sheet :deep(.document-sheet-icon) {
  background: none;

  img {
    width: 100%;
    height: 100%;
  }
}

.station-sheet-graphs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;

  a {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.4rem 0.7rem 0.4rem 0.4rem;
    border-radius: 10px;
    background: var(--c2c-white-ter);
  }

  /* a drawing in black and colours: on white in the dark theme too */
  img {
    border-radius: 6px;
    background: white;
  }
}

.station-sheet-credit {
  font-size: 0.8rem;
}
</style>
