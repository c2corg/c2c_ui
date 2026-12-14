<template>
  <div>
    <div class="legend">
      <div>
        <div class="legend-button is-pulled-right ol-control">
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

.legend {
  position: absolute;
  z-index: 6;
  top: 1.25rem;
  right: 1.25rem;
  max-width: 400px;

  .legend-button {
    position: static;

    button {
      width: auto;
      padding: 0 0.5em;
    }
  }

  .legend-content {
    margin-top: 0.5rem;
    margin-left: 1.25rem;
    border-radius: 2px;
    border: 1px solid lightgray;
    padding: 0.5rem;
    background: white;
    clear: both;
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

/* the box is white by itself: on the dark theme its text (pale) needs a dark box */
html[data-theme='dark'] .legend .legend-content {
  background: var(--app-dark-surface);
  border-color: var(--app-dark-border);
  color: var(--app-dark-text);
}

@media screen and (--c2c-max-tablet) {
  .legend {
    top: 0.5rem;

    .legend-content {
      margin-left: 0.5rem;
    }
  }
}
</style>
