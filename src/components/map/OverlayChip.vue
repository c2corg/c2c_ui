<template>
  <div
    class="overlay-chip"
    :class="{ selected, outside: greyed, 'show-slider': showSlider }"
    role="button"
    tabindex="0"
    :aria-pressed="selected"
    :title="greyed ? $gettext('Not available here') : undefined"
    @click="$emit('click')"
    @keydown.enter.self.prevent="$emit('click')"
    @keydown.space.self.prevent="$emit('click')"
  >
    <span class="overlay-chip-icon" :class="{ 'overlay-chip-image': !layer.glyph }" :style="iconStyle">
      <!-- eslint-disable-next-line vue/no-v-html -- an SVG of ours, from overlay-glyphs.ts -->
      <span v-if="layer.glyph" class="overlay-chip-glyph" aria-hidden="true" v-html="layer.glyph"></span>
    </span>
    <span :id="titleId" class="overlay-chip-title">{{ $gettext(layer.title, titleContext) }}</span>
    <button
      v-if="isConfigurable && selected"
      type="button"
      class="overlay-chip-config"
      :title="$gettext('Configure layer')"
      :aria-label="$gettext('Configure layer')"
      :aria-expanded="showSlider"
      @click.stop="showSlider = !showSlider"
    >
      <fa-icon icon="gear" />
    </button>
    <div v-if="showSlider" class="overlay-chip-settings" @click.stop>
      <slot name="settings" />
      <input-slider
        v-if="opacity !== undefined"
        v-model="percent"
        :aria-labelledby="titleId"
        :tooltips="false"
        :lazy="false"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
// An overlay of the layer panel of the map (C2cMap.vue), in the compact form: its icon and its name on one line, the
// settings under it, behind a gear, when it has some: the slider of its opacity (v-model:opacity, from 0 to 1) and what the
// page puts in the slot `settings`. The same props as LayerButton
import { computed, type PropType, ref, useSlots, watch } from 'vue';

import { assetUrl } from '@/js/asset-urls';
import { useUid } from '@/js/uid';

export type OverlayChipLayer = {
  /** A key of the translations */
  title: string;
  /** Its icon: SVG markup (overlay-glyphs.ts) */
  glyph?: string;
  /** Else its thumbnail, in src/assets/img/layers */
  image?: string;
  /** The folder of its thumbnail in src/assets/img, 'layers' by default */
  imageFolder?: string;
  /** Else its colour */
  color?: string;
};

const props = defineProps({
  layer: { type: Object as PropType<OverlayChipLayer>, required: true },
  titleContext: { type: String, default: undefined },
  selected: { type: Boolean, default: false },
  // a layer that does not apply here: greyed out, unless it is shown
  outside: { type: Boolean, default: false },
  // from 0 to 1: the layer can be configured, with a slider, when it has one
  opacity: { type: Number, default: undefined },
});

const emit = defineEmits<{ click: []; 'update:opacity': [opacity: number] }>();

const { uid } = useUid();
const showSlider = ref(false);
const percent = computed({
  get: () => Math.round((props.opacity ?? 1) * 100),
  set: (value: number) => emit('update:opacity', value / 100),
});
const titleId = computed(() => `overlay-chip-title-${uid}`);
const greyed = computed(() => props.outside && !props.selected);
const slots = useSlots();
// a gear when it is shown and has something to set: its opacity, or what the page puts in the slot `settings`
const isConfigurable = computed(() => props.opacity !== undefined || !!slots.settings);

const iconStyle = computed(() => {
  const { glyph, image, imageFolder, color } = props.layer;
  if (glyph) return undefined;
  return image
    ? { 'background-image': 'url(' + assetUrl(imageFolder ?? 'layers', image) + ')' }
    : { 'background-color': color || '#333' };
});

watch(
  () => props.selected,
  (selected) => {
    if (!selected) showSlider.value = false;
  }
);
</script>

<style scoped>
.overlay-chip {
  --overlay-chip-selected-color: var(--layer-button-selected-color, var(--c2c-white));

  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
  box-sizing: border-box;
  min-height: 36px;
  padding: 3px 8px 3px 4px;
  font-size: 0.85em;
  line-height: 1.15;
  cursor: pointer;
  border: 1.5px solid transparent;
  border-radius: 8px;
  background-color: var(--overlay-chip-background, rgba(255, 255, 255, 0.1));

  &:hover {
    background-color: var(--overlay-chip-background-hover, rgba(255, 255, 255, 0.2));
  }

  &:focus-visible {
    outline: 2px solid var(--overlay-chip-selected-color);
    outline-offset: 1px;
  }

  &.selected {
    border-color: var(--overlay-chip-selected-color);
    background-color: var(--overlay-chip-background-selected, rgba(255, 255, 255, 0.22));
  }

  /* the check badge of a layer on show */
  &.selected::after {
    content: '';
    position: absolute;
    top: -4px;
    right: -4px;
    width: 14px;
    height: 14px;
    box-sizing: border-box;
    border: 1.5px solid #fff;
    border-radius: 50%;
    background: var(--overlay-chip-badge, #1c6ed2)
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14'%3E%3Cpath d='M3.5 7.3l2.3 2.2 4.7-4.8' fill='none' stroke='white' stroke-width='1.8'/%3E%3C/svg%3E");
    pointer-events: none;
  }

  &.outside {
    filter: grayscale(100%) opacity(45%);

    &:hover {
      filter: grayscale(100%) opacity(70%);
    }
  }
}

.overlay-chip-icon {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background-color: #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18) inset;
}

/* a pictogram is shown whole in its frame, not cropped to fill it */
.overlay-chip-image {
  background-repeat: no-repeat;
  background-size: contain;
  background-position: center;
}

.overlay-chip-glyph {
  display: flex;

  :deep(svg) {
    width: 24px;
    height: 24px;
  }
}

.overlay-chip-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.overlay-chip-config {
  flex: none;
  padding: 2px;
  color: inherit;
  font-size: 0.9em;
  opacity: 0.85;
  background: none;
  border: 0;
  cursor: pointer;
}

.overlay-chip-settings {
  flex-basis: 100%;
  padding: 2px 6px 4px;
  cursor: default;

  /* the options of a page are as small as the name of the overlay */
  :deep(label) {
    font-size: inherit;
  }
}

.overlay-chip-settings .input-slider {
  --slider-handle-width: 14px;
  --slider-handle-height: 14px;

  margin: 6px 7px;
}
</style>
