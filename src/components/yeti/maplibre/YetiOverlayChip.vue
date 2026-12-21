<template>
  <!-- an overlay of Yeti among those of the layer panel of the map (the slots around Data-Avalanche of C2cMap), once its
       module has put it in the store. What it has to show (the winter routes selected) is behind its gear -->
  <overlay-chip v-if="layer" :layer="chip" :selected="!!layer.checked" @click="layer.action?.()">
    <template v-if="content" #settings><component :is="content" /></template>
  </overlay-chip>
</template>

<script setup lang="ts">
import { computed, type PropType, toRaw } from 'vue';

import OverlayChip from '@/components/map/OverlayChip.vue';
import { lineGlyph } from '@/components/map/overlay-glyphs';
import { diamondSvg } from '@/components/yeti/maplibre/bulletins-overlay';
import { useYetixStore } from '@/components/yeti/yetix';
import type { SelectorLayer } from '@/components/yeti/yetix-types';

// $gettext('Avalanche bulletins') $gettext('Winter hiking routes')
const OVERLAYS = {
  // index: its place in the selector of the store
  bulletins: { index: 0, title: 'Avalanche bulletins', glyph: () => diamondSvg(3) },
  winterRoutes: { index: 1, title: 'Winter hiking routes', glyph: () => lineGlyph('#f5340a') },
};

const props = defineProps({
  overlay: { type: String as PropType<keyof typeof OVERLAYS>, required: true },
});

const Yetix = useYetixStore();

const layer = computed(
  () => (Yetix.overlaysLayersSelector as SelectorLayer[])[OVERLAYS[props.overlay].index] as SelectorLayer | undefined
);
// out of the reactive state of the store: a component is not to be made reactive
const content = computed(() => toRaw(layer.value?.contentComponent));
const chip = { title: OVERLAYS[props.overlay].title, glyph: OVERLAYS[props.overlay].glyph() };
</script>
