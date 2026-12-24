<template>
  <div>
    <div class="legend">
      <div>
        <div class="legend-button">
          <button type="button" @click="showLegend = !showLegend">
            <span v-translate>Legend</span>
          </button>
        </div>
      </div>
      <div class="legend-content" v-show="showLegend === true">
        <div v-if="atLeastOneLegend">
          <yeti-layer-legend v-if="yetiLegend" class="legend-item"></yeti-layer-legend>
          <winter-route-layer-legend v-if="winterRouteLegend" class="legend-item"></winter-route-layer-legend>
        </div>
        <p class="is-italic" v-else v-translate>No specific legend to show</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import WinterRouteLayerLegend from '@/components/yeti/layers/WinterRouteLayerLegend.vue';
import YetiLayerLegend from '@/components/yeti/layers/YetiLayerLegend.vue';
import { useYetixStore } from '@/components/yeti/yetix';

const Yetix = useYetixStore();

const showLegend = ref<boolean | undefined>(undefined);

const yetiLegend = computed(() => Yetix.yetiLegend);
const winterRouteLegend = computed(() => Yetix.winterRouteLegend);
const atLeastOneLegend = computed(() => yetiLegend.value || winterRouteLegend.value);
</script>

<style scoped>
@import '@/assets/css/media.css';

/* as the controls of the other maps (map-controls.css): a blue button on a translucent grey, 0.5em from the edges of the
   map (.yeti-map, which holds it); and its content on the surface of the theme, opaque: it covers the
   controls of the map on a phone. The content scrolls when the map is not tall enough for it (a phone) */
.legend {
  position: absolute;
  z-index: 6;
  top: 0.5em;
  right: 0.5em;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  max-width: min(400px, calc(100% - 1em));
  max-height: calc(100% - 1em);
  text-align: right;

  .legend-button {
    display: inline-block;
    padding: 1px;
    border-radius: 4px;
    background-color: rgba(128, 128, 128, 0.25);

    button {
      position: relative;
      height: 1.375em;
      padding: 0 0.6em;
      font-size: 0.9em;
      font-weight: bold;
      line-height: 1;
      color: var(--c2c-white);
      white-space: nowrap;
      cursor: pointer;
      background-color: rgba(0, 60, 136, 0.6);
      border: none;
      border-radius: 2px;

      &:hover,
      &:focus {
        outline: 1px solid var(--c2c-white);
      }
    }
  }

  .legend-content {
    min-height: 0;
    margin-top: 0.5em;
    overflow-y: auto;
    padding: 0.5rem 0.75rem;
    text-align: left;
    color: var(--c2c-text);
    background: var(--app-surface);
    border-radius: 4px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  .legend-item + .legend-item {
    margin-top: 2rem;
    padding-top: 1em;
    border-top: solid 1px var(--c2c-grey-lighter);
  }
}
</style>
