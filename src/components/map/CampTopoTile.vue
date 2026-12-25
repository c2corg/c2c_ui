<template>
  <!-- CampTopo and its setting, one double tile: the icons are the setting of the map beside them -->
  <div class="camptopo-tile" :class="{ 'camptopo-tile--selected': selected }">
    <layer-button
      :layer="layer"
      :selected="selected"
      :outside="outside"
      :grey="grey"
      title-context="Map layer"
      @click="$emit('click')"
    />
    <!-- not greyed with the map: a control, not a preview -->
    <fieldset class="camptopo-modes">
      <legend class="is-sr-only">{{ $gettext('CampTopo setting') }}</legend>
      <label v-for="option of CAMPTOPO_MODES" :key="option" :title="titles[option]">
        <input
          type="radio"
          class="is-sr-only"
          :name="name"
          :value="option"
          :checked="selected && option === mode"
          :class="{ remembered: !selected && option === mode }"
          @change="$emit('choose', option)"
        />
        <span class="camptopo-mode-icon">
          <fa-icon :icon="ICONS[option]" />
          <span class="is-sr-only">{{ titles[option] }}</span>
        </span>
      </label>
    </fieldset>
  </div>
</template>

<script setup lang="ts">
// The tile of CampTopo in the layer panel (C2cMap.vue): the width of two tiles, its thumbnail and the four icons of its
// setting (map-camptopo.ts). An icon chooses the setting, and the map too when another one is shown
import { computed, type PropType, useId } from 'vue';

import LayerButton, { type LayerButtonLayer } from './LayerButton.vue';
import { CAMPTOPO_MODES, type CampTopoMode } from './map-camptopo';

import { useGlobalProperties } from '@/js/composables/global-properties';

defineProps({
  layer: {
    type: Object as PropType<LayerButtonLayer>,
    required: true,
  },
  // CampTopo is the map shown
  selected: {
    type: Boolean,
    default: false,
  },
  // the setting of CampTopo, outlined only when another map is shown
  mode: {
    type: String as PropType<CampTopoMode>,
    required: true,
  },
  outside: {
    type: Boolean,
    default: false,
  },
  grey: {
    type: Boolean,
    default: false,
  },
});

defineEmits<{ click: []; choose: [mode: CampTopoMode] }>();

const { $gettext } = useGlobalProperties();
// the radios of one map are not those of another one on the page
const name = useId();

const ICONS: Record<CampTopoMode, string | [string, string]> = {
  base: 'map',
  ski: ['activity', 'skitouring'],
  hike: ['activity', 'hiking'],
  mtb: ['activity', 'mountain_biking'],
};

const titles = computed<Record<CampTopoMode, string>>(() => ({
  base: $gettext('Base', 'CampTopo setting'),
  // the context of the events: the activities one has no English translation
  ski: $gettext('skitouring', 'event_activities'),
  hike: $gettext('hiking', 'activities'),
  mtb: $gettext('mountain_biking', 'activities'),
}));
</script>

<style scoped>
/* the width and height of two tiles, one frame around both when it is the map shown. The colours of the icons are those
   on the blue of the panel, the same on both themes; the embedded panel is on the page, further down */
.camptopo-tile {
  --camptopo-icon-color: rgba(255, 255, 255, 0.65);
  --camptopo-icon-background: rgba(0, 0, 0, 0.25);
  --camptopo-icon-hover-color: var(--c2c-white);
  --camptopo-icon-remembered-border: rgba(255, 255, 255, 0.45);

  position: relative;
  display: flex;
  width: 164px;
  height: 78px;
  border-radius: 5px;
  background-color: var(--overlay-chip-background, rgba(255, 255, 255, 0.18));

  :deep(.layer-button-border) {
    display: none;
  }
}

.camptopo-tile--selected::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 3px solid var(--layer-button-selected-color, var(--c2c-white));
  border-radius: 5px;
  pointer-events: none;
}

.camptopo-modes {
  flex: 1;
  display: grid;
  grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr));
  gap: 2px;
  min-width: 0;
  margin: 0;
  padding: 4px;
  border: 0;

  label {
    display: flex;
    cursor: pointer;
  }
}

.camptopo-mode-icon {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.45em;
  color: var(--camptopo-icon-color);
  background-color: var(--camptopo-icon-background);
  border: 2px solid transparent;
  border-radius: 5px;

  /* the activity icons are discs, their figure small in them: bigger than the map */
  :deep([data-prefix='activity']) {
    font-size: 1.3em;
  }
}

label:hover .camptopo-mode-icon {
  color: var(--camptopo-icon-hover-color);
}

input.remembered + .camptopo-mode-icon {
  border-color: var(--camptopo-icon-remembered-border);
}

/* the map shown: orange icons, the chosen one filled. A surface of the theme: white would glare on the dark one */
.camptopo-tile--selected {
  --camptopo-icon-color: var(--c2c-color-base-c2c);
  --camptopo-icon-background: var(--app-surface);
  --camptopo-icon-hover-color: var(--c2c-color-base-c2c);

  label:hover .camptopo-mode-icon {
    border-color: var(--c2c-color-base-c2c);
  }

  input:checked + .camptopo-mode-icon {
    color: var(--c2c-white);
    background-color: var(--c2c-color-base-c2c);
  }
}

input:focus-visible + .camptopo-mode-icon {
  outline: 2px solid var(--layer-button-selected-color, var(--c2c-white));
}

/* the panel in the page, without its blue: light or dark as the theme */
.ol-control-layer-switcher--embedded .camptopo-tile:not(.camptopo-tile--selected) {
  --camptopo-icon-color: var(--app-text-muted);
  --camptopo-icon-background: var(--app-surface);
  --camptopo-icon-hover-color: var(--c2c-text);
  --camptopo-icon-remembered-border: var(--app-text-muted);
}
</style>
