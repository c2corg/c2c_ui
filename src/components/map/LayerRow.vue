<template>
  <!-- a row of tiles of the layer panel: on a phone it scrolls sideways (MapLayerPanel.vue), an arrow on the side where there
       is more -->
  <div class="layer-row">
    <div ref="row" class="layer-group layer-group--row" @scroll.passive="update">
      <slot />
    </div>
    <!-- for the eyes and the finger only: the focus and a screen reader go through the tiles, which scrolls the row -->
    <button
      v-for="side of sides"
      :key="side.name"
      type="button"
      class="layer-row-arrow"
      :class="`layer-row-arrow--${side.name}`"
      tabindex="-1"
      aria-hidden="true"
      @click="scroll(side.direction)"
    >
      <fa-icon :icon="`chevron-${side.name}`" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUpdated, ref, useTemplateRef } from 'vue';

const row = useTemplateRef<HTMLElement>('row');
const hasLeft = ref(false);
const hasRight = ref(false);

// a pixel of tolerance: the positions are fractions of a pixel on some screens
function update() {
  const element = row.value;
  if (!element) return;
  hasLeft.value = element.scrollLeft > 1;
  hasRight.value = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
}

const sides = computed(() =>
  [
    { name: 'left', direction: -1, shown: hasLeft.value },
    { name: 'right', direction: 1, shown: hasRight.value },
  ].filter((side) => side.shown)
);

function scroll(direction: number) {
  const element = row.value!;
  element.scrollBy({ left: direction * element.clientWidth * 0.7, behavior: 'smooth' });
}

// the panel shown, or the window resized; the tiles changed (offline, 3D)
let observer: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(update);
    observer.observe(row.value!);
  }
  update();
});
onUpdated(update);
onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
.layer-row {
  position: relative;
}

/* the colours of the close button of the panel, on both themes */
.layer-row-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 36px;
  height: 36px;
  padding: 0;
  color: white;
  background: rgb(0, 59, 136);
  border: 2px solid white;
  border-radius: 50%;
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.5);
  cursor: pointer;

  /* 44px for a finger */
  &::after {
    content: '';
    position: absolute;
    inset: -6px;
  }
}

.layer-row-arrow--left {
  left: -4px;
}

.layer-row-arrow--right {
  right: -4px;
}
</style>
