<template>
  <div>
    <div class="legend">
      <div>
        <div class="legend-button">
          <button type="button" @click="showLegend = !showLegend">
            <span v-translate>Legend</span>
            <fa-layers class="icon" v-if="atLeastOneLegend">
              <fa-icon icon="circle" transform="shrink-2 up-18 left-2" />
              <fa-icon icon="check-circle" inverse transform="shrink-2 up-18 left-2" class="icon-notification" />
            </fa-layers>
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

import WinterRouteLayerLegend from '@/components/yeti/map-layers/WinterRouteLayerLegend.vue';
import YetiLayerLegend from '@/components/yeti/map-layers/YetiLayerLegend.vue';
import { useYetixStore } from '@/components/yeti/yetix';

const Yetix = useYetixStore();

const showLegend = ref<boolean | undefined>(undefined);

const yetiLegend = computed(() => Yetix.yetiLegend);
const winterRouteLegend = computed(() => Yetix.winterRouteLegend);
const atLeastOneLegend = computed(() => yetiLegend.value || winterRouteLegend.value);
</script>

<style scoped>
@import '@/assets/css/media.css';

/* as the controls of the other maps (map-controls.css): a blue button on a translucent grey, 0.5em from the edges; and its
   content as their attribution, white and a little transparent */
.legend {
  position: absolute;
  z-index: 6;
  top: 0.5em;
  right: 0.5em;
  max-width: 400px;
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
    margin-top: 0.5em;
    padding: 0.5rem 0.75rem;
    text-align: left;
    color: var(--c2c-text);
    background: rgba(255, 255, 255, 0.9);
    border-radius: 4px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  .legend-item + .legend-item {
    margin-top: 2rem;
    padding-top: 1em;
    border-top: solid 1px var(--c2c-grey-lighter);
  }
}

.icon {
  position: absolute;
  top: 7px;
  right: -10px;
}
.icon-notification {
  color: var(--c2c-primary);
}
</style>
