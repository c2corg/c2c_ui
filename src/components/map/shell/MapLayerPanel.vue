<template>
  <!-- the layers of a map, by sections; in the drawer of MapShell.vue, or wherever its owner puts it (a tab of Yeti) -->
  <div class="map-layer-panel" :class="`map-layer-panel--${mode}`">
    <div v-if="layers.offlineStatus.value.length" class="c2c-map-offline-status" role="status">
      <header><fa-icon icon="plug" /> {{ $gettext('Offline') }}</header>
      <p v-for="line of layers.offlineStatus.value" :key="line.title">
        <strong>{{ $gettext(line.title, 'Map layer') }}</strong>: {{ line.status }}
      </p>
    </div>
    <template v-for="section of sections" :key="section">
      <template v-if="section === 'base'">
        <header v-translate>Base layer</header>
        <div class="layer-group">
          <layer-button
            v-for="layer of layers.baseChoices.value"
            :key="layer.title"
            :layer="layer"
            :selected="layer.title === layers.selectedBase.value"
            :outside="!layers.appliesHere(layer)"
            title-context="Map layer"
            @click="layers.chooseBase(layer.title)"
          />
        </div>
      </template>
      <!-- no tiles without a network for the other slopes: not offered -->
      <template v-else-if="section === 'slopes'">
        <template v-if="layers.slopeChoices.value.length">
          <header class="slopes-header">
            <span v-translate>Slopes</span>
            <label v-if="layers.shownSlopes.value.length" class="grey-map-toggle">
              <input v-model="layers.greyMap.value" type="checkbox" />
              {{ $gettext('Grey map') }}
            </label>
          </header>
          <div class="layer-group">
            <layer-button
              v-for="layer of layers.slopeChoices.value"
              :key="layer.title"
              :layer="layer"
              :selected="layers.slopes.value.includes(layer.title)"
              :outside="!layers.appliesHere(layer)"
              :opacity="layers.slopesOpacity.value[layer.title]"
              title-context="Map slopes layer"
              @click="layers.toggleSlope(layer.title)"
              @update:opacity="layers.slopesOpacity.value = { ...layers.slopesOpacity.value, [layer.title]: $event }"
            />
          </div>
        </template>
      </template>
      <template v-else-if="section === 'terrain'">
        <template v-if="layers.is3d.value">
          <header v-translate>Terrain</header>
          <div class="layer-group">
            <layer-button
              :layer="shadingButton"
              :selected="layers.shading.value"
              v-model:opacity="layers.shadingStrength.value"
              title-context="Map layer"
              @click="layers.toggleShading"
            />
          </div>
        </template>
      </template>
      <!-- a section of the owner (the protection areas, the overlays...): its header and its .layer-group -->
      <slot v-else :name="section" />
    </template>
  </div>
</template>

<script setup lang="ts">
// The layer panel of a map: the sections asked for, in their order. Its own ones show the layers of the shell
// (use-map-layers.ts): 'base', 'slopes', and 'terrain' in 3D; any other one is a slot of that name, where the owner puts
// a <header> and a .layer-group of LayerButton. Hiding a section is leaving it out of `sections`.
import type { PropType } from 'vue';

import LayerButton from '../LayerButton.vue';

import type { MapLayers } from './use-map-layers';

defineProps({
  layers: { type: Object as PropType<MapLayers>, required: true },
  sections: { type: Array as PropType<string[]>, default: () => ['base', 'slopes', 'terrain'] },
  // bluemode: white on the blue of the map controls (the drawer of the map); whitemode: dark on white, the titles of the
  // sections in grey chips (a side panel, as that of Yeti)
  mode: { type: String as PropType<'bluemode' | 'whitemode'>, default: 'bluemode' },
});

// $gettext('Shading', 'Map layer')
const shadingButton = { title: 'Shading', image: 'shading.jpg' };
</script>

<style scoped>
/* sections of tiles wrapped in rows */
.map-layer-panel {
  header,
  :slotted(header) {
    padding: 0.5em 0 0.3em;
    font-weight: bold;
  }

  .layer-group,
  :slotted(.layer-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
}

.map-layer-panel--bluemode {
  color: white;
}

.map-layer-panel--whitemode {
  color: var(--c2c-text);
  background-color: white;

  header,
  :slotted(header) {
    display: inline-block;
    margin: 0.75em 0 0.5em;
    padding: 0.25em 0.5em;
    background: var(--c2c-grey-lighter);
    text-transform: uppercase;
  }

  .slopes-header {
    display: flex;
  }
}

/* at the top: what each base layer shows without a network */
.c2c-map-offline-status {
  margin-bottom: 0.5em;
  padding: 0.4em 0.5em;
  border-radius: 4px;
  background: var(--c2c-yellow);
  color: var(--c2c-text);
  font-size: 0.8rem;

  header {
    padding: 0;
  }

  p {
    margin: 0;
  }
}

/* the grey map toggle at the right of the Slopes heading */
.slopes-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.3em;

  .grey-map-toggle {
    font-weight: normal;
    font-size: 0.85em;
    white-space: nowrap;
    cursor: pointer;
  }
}
</style>
