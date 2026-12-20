<template>
  <!-- the sections of Yeti in the layer panel of the shared map (the layer-sections slot of C2cMap): what it computes,
       then what it shows over the map. Each button is a SelectorLayer of the store, as the OpenLayers panel had them -->
  <header>YETI</header>
  <div class="layer-group">
    <layer-button
      v-for="layer of yetiLayers"
      :key="layer.title"
      :layer="buttonLayer(layer)"
      :selected="layer.checked"
      :outside="!!layer.disabled?.condition"
      :opacity="layer.opacity"
      captioned
      @click="click(layer)"
      @update:opacity="layer.opacity = $event"
    />
  </div>
  <!-- the blend of the pixels of the layers that have one (the risk), as the panel of the OpenLayers map had it -->
  <label v-for="layer of blendable" :key="layer.title" class="yeti-layer-blend">
    <input v-model="layer.blendModes" type="checkbox" />
    {{ $gettext('Blend pixels') }}
  </label>
  <!-- what is shown over the map and is Yeti's: the bulletins, the winter routes. The overlays of icons are in the panel
       of every map (C2cMap), with their settings -->
  <template v-if="overlays.length">
    <header>{{ $gettext('Snow, avalanche and weather') }}</header>
    <div class="layer-group">
      <layer-button
        v-for="layer of overlays"
        :key="layer.title"
        :layer="buttonLayer(layer)"
        :selected="layer.checked"
        captioned
        @click="click(layer)"
      />
    </div>
    <div class="yeti-layer-contents">
      <dropdown-content v-for="layer of overlaysWithContent" :key="layer.title" class="mb-2">
        <component :is="layer.contentTitleComponent" :layer="layer" />
        <template #content>
          <component :is="layer.contentComponent" />
        </template>
      </dropdown-content>
    </div>
  </template>
  <toast ref="disabledToast">
    <template #title>{{ disabledText.title }}</template>
    {{ disabledText.message }}
  </toast>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';

import LayerButton, { type LayerButtonLayer } from '@/components/map/LayerButton.vue';
import DropdownContent from '@/components/yeti/DropdownContent.vue';
import Toast from '@/components/yeti/Toast.vue';
import { OWN_OVERLAYS_COUNT } from '@/components/yeti/maplibre/overlay';
import { useYetixStore } from '@/components/yeti/yetix';
import type { SelectorLayer } from '@/components/yeti/yetix-types';
import { yetiLayerUrl } from '@/js/asset-urls/yeti-layers';

const Yetix = useYetixStore();

// the selectors are filled by index as the layers are added: a hole is an empty object
const real = (layers: SelectorLayer[]) => layers.filter((layer) => layer.title);
const yetiLayers = computed(() => real(Yetix.yetiLayersSelector as SelectorLayer[]));
// the blend is a choice of a layer on show
const blendable = computed(() => yetiLayers.value.filter((layer) => layer.checked && layer.blendModes !== undefined));
const overlays = computed(() => real((Yetix.overlaysLayersSelector as SelectorLayer[]).slice(0, OWN_OVERLAYS_COUNT)));
const overlaysWithContent = computed(() => overlays.value.filter((layer) => layer.checked && layer.contentComponent));

// the thumbnails of Yeti are in their own folder
const buttonLayer = (layer: SelectorLayer): LayerButtonLayer => ({
  title: layer.title,
  image: layer.image,
  imageUrl: layer.image ? yetiLayerUrl(layer.image) : undefined,
  country: layer.country,
});

const disabledToast = useTemplateRef<{ toast(options?: object): void }>('disabledToast');
const disabledText = ref({ title: '', message: '' });

// a layer that cannot be shown yet says why
function click(layer: SelectorLayer) {
  if (layer.disabled?.condition) {
    disabledText.value = { title: layer.disabled.title ?? '', message: layer.disabled.message ?? '' };
    // the toast takes its text from the page: after it is updated
    queueMicrotask(() => disabledToast.value?.toast());
    return;
  }
  layer.action?.();
}
</script>

<style scoped>
/* the sections of the common panel, whose rules do not reach the several roots of this component */
header {
  margin: 8px 0 6px;
  font-weight: bold;
}

.layer-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.yeti-layer-blend {
  display: block;
  padding: 0.25em 0.5em;
  font-size: 0.85em;
  cursor: pointer;
}
</style>
