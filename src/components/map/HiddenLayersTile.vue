<template>
  <!-- in a row of the layer panel, the tile standing for the layers with no tiles where the map is: shows them, greyed,
       and hides them again -->
  <button type="button" class="hidden-layers-tile" :aria-expanded="expanded">
    {{ expanded ? $gettext('Show less') : $ngettext('%{n} hidden', '%{n} hidden', count) }}
  </button>
</template>

<script setup lang="ts">
defineProps<{
  count: number;
  expanded: boolean;
}>();
</script>

<style scoped>
/* the size of a tile (LayerButton.vue), the colours of the panel it is in */
.hidden-layers-tile {
  width: 78px;
  height: 78px;
  padding: 4px;
  font: inherit;
  font-size: 0.85em;
  color: inherit;
  background: var(--overlay-chip-background, color-mix(in srgb, currentcolor 18%, transparent));
  border: 1px dashed currentcolor;
  border-radius: 5px;
  cursor: pointer;

  &:hover {
    background: var(--overlay-chip-background-hover, color-mix(in srgb, currentcolor 30%, transparent));
  }
}
</style>
