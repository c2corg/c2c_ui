<template>
  <!-- the places found are listed under the input -->
  <div class="c2c-map-place-search">
    <div class="ol-control ol-control-recenter-on" :class="{ 'ol-control-recenter-on_on-top': onTop }">
      <input
        ref="input"
        type="text"
        :placeholder="$gettext('Recenter on...')"
        @input="search.search(($event.target as HTMLInputElement).value)"
        @focus="search.search(($event.target as HTMLInputElement).value)"
        @blur="clear"
      />
    </div>

    <div
      v-show="search.shown.value"
      class="ol-control ol-control-recenter-on-propositions"
      :class="{ 'ol-control-recenter-on-propositions_on-top': onTop }"
    >
      <ul v-if="search.propositions.value?.data?.features">
        <li v-for="(item, i) of search.propositions.value.data.features" :key="i" @click="search.recenterOn(item)">
          {{ item.properties.name }},
          <small>
            <template v-if="item.properties.state">{{ item.properties.state }}, </template>{{ item.properties.country }}
          </small>
        </li>
      </ul>
      <div v-else v-translate>Loading...</div>
    </div>
  </div>
</template>

<script setup lang="ts">
// The input of the place search of the map (use-place-search.ts), at the top left of the map, next to the buttons
import { onBeforeUnmount, type PropType, useTemplateRef } from 'vue';

import type { PlaceSearch } from './use-place-search';

const props = defineProps({
  search: { type: Object as PropType<PlaceSearch>, required: true },
  // in the place of the filter control of a list, when there is none
  onTop: { type: Boolean, default: false },
});

const inputEl = useTemplateRef<HTMLInputElement>('input');

// after the click on a place, which the list must still be there for
let clearTimer: ReturnType<typeof setTimeout> | undefined;
function clear() {
  clearTimer = setTimeout(() => {
    props.search.shown.value = false;
    if (inputEl.value) inputEl.value.value = '';
  }, 200);
}
onBeforeUnmount(() => clearTimeout(clearTimer));
</script>

<style scoped>
.ol-control-recenter-on {
  top: calc(35px + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  opacity: 0.8;

  input {
    border-radius: 4px;
    border-style: none;
  }
}

.ol-control-recenter-on_on-top {
  top: calc(0.5em + var(--map-inset-top));
}

.ol-control-recenter-on-propositions {
  top: calc(57px + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  background: rgba(255, 255, 255, 0.9);
  padding: 5px;

  li:hover {
    background: lightgrey;
    cursor: pointer;
  }
}

.ol-control-recenter-on-propositions_on-top {
  top: calc(27px + var(--map-inset-top));
}
</style>
