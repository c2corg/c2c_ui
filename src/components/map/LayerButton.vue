<template>
  <div
    class="layer-button"
    @click="$emit('click')"
    :class="{ selected, outside: greyed, 'show-slider': showSlider }"
    :title="greyed ? $gettext('Not available here') : undefined"
    :style="
      layer.image
        ? { 'background-image': 'url(' + assetUrl(layer.imageFolder ?? 'layers', layer.image) + ')' }
        : { 'background-color': layer.color || '#333' }
    "
  >
    <span :id="titleId" class="layer-button-title">{{ $gettext(layer.title, titleContext) }}</span>
    <div
      class="layer-button-country"
      v-if="layer.country"
      :style="{ 'background-image': 'url(' + assetUrl('flags', layer.country + '.svg') + ')' }"
    ></div>
    <div
      class="layer-button-config"
      v-if="isConfigurable && selected"
      @click.stop="showSlider = !showSlider"
      :title="$gettext('Configure layer')"
    >
      <fa-icon icon="gear" />
    </div>
    <div class="layer-button-slider" v-if="showSlider" @click.stop>
      <input-slider v-model="percent" :aria-labelledby="titleId" :tooltips="false" :lazy="false" />
    </div>
    <div class="layer-button-border"></div>
  </div>
</template>

<script setup lang="ts">
// A layer of the layer panel of the map (C2cMap.vue): its thumbnail, its name, the flag of its country, and the slider
// of its opacity when it has one (v-model:opacity, from 0 to 1)
import { computed, type PropType, ref, watch } from 'vue';

import { assetUrl } from '@/js/asset-urls';
import { useUid } from '@/js/uid';

export type LayerButtonLayer = {
  /** A key of the translations */
  title: string;
  /** Its thumbnail, in src/assets/img/layers, else its colour */
  image?: string;
  /** The folder of its thumbnail in src/assets/img, 'layers' by default */
  imageFolder?: string;
  color?: string;
  /** Its flag, in src/assets/img/flags */
  country?: string;
};

const props = defineProps({
  layer: {
    type: Object as PropType<LayerButtonLayer>,
    required: true,
  },
  titleContext: {
    type: String,
    default: undefined,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  // a layer with no tiles at the place of the map, still a choice: greyed out, unless it is shown
  outside: {
    type: Boolean,
    default: false,
  },
  // from 0 to 1: the layer can be configured, with a slider, when it has one
  opacity: {
    type: Number,
    default: undefined,
  },
});

const emit = defineEmits<{ click: []; 'update:opacity': [opacity: number] }>();

const { uid } = useUid();

const showSlider = ref(false);
// the slider in percents
const percent = computed({
  get: () => Math.round((props.opacity ?? 1) * 100),
  set: (value: number) => emit('update:opacity', value / 100),
});

// the layer title names the opacity slider handle for assistive technologies
const titleId = computed(() => `layer-button-title-${uid}`);
const greyed = computed(() => props.outside && !props.selected);
const isConfigurable = computed(() => props.opacity !== undefined);

watch(
  () => props.selected,
  () => {
    if (!props.selected) {
      showSlider.value = false;
    }
  }
);
</script>

<style scoped>
.layer-button {
  --layer-button-width: 78px;
  --layer-button-radius: 5px;
  --layer-button-inner-radius: 2px;
  --layer-button-selected-border: 3px;
  --layer-button-config-width: 17px;

  position: relative;
  width: var(--layer-button-width);
  height: var(--layer-button-width);
  margin: 10px;
  cursor: pointer;
  border-radius: var(--layer-button-radius);
  padding: 5px;
  vertical-align: bottom;

  &:hover {
    filter: brightness(80%);
  }

  &.outside {
    filter: grayscale(100%) opacity(45%);

    &:hover {
      filter: grayscale(100%) opacity(70%);
    }
  }
}

.layer-button.selected > .layer-button-border {
  position: absolute;
  top: 0;
  left: 0;
  width: var(--layer-button-width);
  height: var(--layer-button-width);
  border-radius: var(--layer-button-radius);
  border: var(--layer-button-selected-border) solid var(--layer-button-selected-color, var(--c2c-white));
  pointer-events: none;
}

.layer-button-title {
  position: absolute;
  padding-bottom: 2px;
  bottom: 0;
  left: 0;
  width: var(--layer-button-width);
  border-bottom-left-radius: var(--layer-button-radius);
  border-bottom-right-radius: var(--layer-button-radius);
  font-size: 0.8em;
  text-align: center;
  /* on its dark bar, whatever the colour of the panel */
  color: var(--c2c-white);
  background-color: rgba(0, 0, 0, 0.5);
}

.layer-button-country {
  width: 20px;
  height: 15px;
  background-size: contain;
  border-radius: var(--layer-button-inner-radius);
}

.layer-button-config {
  position: absolute;
  top: 0;
  right: 0;
  width: var(--layer-button-config-width);
  height: var(--layer-button-config-width);
  border-radius: 0 var(--layer-button-radius) 0 var(--layer-button-inner-radius);
  background-color: rgb(0, 59, 136, 0.7);
  /* on its blue, whatever the colour of the text of the panel (dark in the page of Yeti), over the border of a selected tile */
  color: var(--c2c-white);
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.layer-button.show-slider .layer-button-config {
  border-radius: 0 var(--layer-button-radius) 0 0;
}

.layer-button.selected .layer-button-config {
  top: 2px;
  right: 2px;
}

.layer-button-slider {
  position: absolute;
  z-index: 1;
  background-color: rgb(0, 59, 136, 0.7);
  box-sizing: content-box;
  border-radius: var(--layer-button-radius) 0 0 0;
  top: 0;
  left: 0;
  width: calc(var(--layer-button-width) - var(--layer-button-config-width));
  height: var(--layer-button-config-width);
}

.layer-button-slider .input-slider {
  /* the handles stay in the box, as with the former vue-slider-component contained option */
  --slider-handle-width: 14px;
  --slider-handle-height: 14px;

  margin: 6px 7px;
}

.layer-button.selected .layer-button-slider {
  top: calc(var(--layer-button-selected-border) - 1px);
  width: calc(var(--layer-button-width) - var(--layer-button-config-width) - var(--layer-button-selected-border) - 1px);
  padding-left: calc(var(--layer-button-selected-border) - 1px);
}
</style>
