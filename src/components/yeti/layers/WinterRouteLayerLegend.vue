<template>
  <div class="winter-route-legend">
    <p class="title is-size-5 legend-heading" v-translate>Winter hiking routes</p>
    <ul>
      <li v-for="(item, i) of winterRouteLegend" :key="i">
        <img class="image" :src="assetUrl('yeti/legends', item.image)" />
        <span class="title">{{ item.title }}</span>
        <span class="text" v-if="item.text">{{ item.text }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useYetixStore } from '@/components/yeti/yetix';
import { assetUrl } from '@/js/asset-urls';

const Yetix = useYetixStore();

const winterRouteLegend = computed(() => Yetix.winterRouteLegend);
</script>

<style scoped>
li {
  padding: 5px;
}
.image {
  vertical-align: bottom;
  display: inline-block;
  margin-right: 5px;
}
.title {
  font-size: 1rem;
}
.text {
  display: block;
  padding-left: 30px;
}

/* behind the gear of its chip, in the layer panel (MapLayerPanel.vue): small, in the colour of the panel, without the heading
   that the chip already says */
.overlay-chip-settings {
  .legend-heading {
    display: none;
  }

  li {
    padding: 2px 0;
  }

  .title {
    color: inherit;
    font-size: inherit;
  }

  .text {
    padding-left: 0;
  }
}
</style>
