<template>
  <div
    v-show="shown"
    ref="field"
    class="ol-control ol-control-recenter-on"
    :class="{ 'ol-control-recenter-on_on-top': onTop }"
    @focusout="onFocusOut"
  >
    <input ref="input" type="text" :placeholder="$gettext('Recenter on...')" @input="search" @focus="search" />
  </div>

  <!-- a press there leaves the focus in the field: the click comes before the propositions close -->
  <div
    v-show="shown && open"
    ref="list"
    class="ol-control ol-control-recenter-on-propositions"
    :class="{ 'ol-control-recenter-on-propositions_on-top': onTop }"
    @mousedown.prevent
    @focusout="onFocusOut"
  >
    <ul v-if="propositions?.data?.features">
      <li
        v-for="(item, i) of propositions.data.features"
        :key="i"
        tabindex="0"
        @click="select(item)"
        @keydown.enter.prevent="select(item)"
      >
        {{ item.properties.name }},
        <small>
          <template v-if="item.properties.state">{{ item.properties.state }}, </template>{{ item.properties.country }}
        </small>
      </li>
    </ul>
    <loading-animation v-else small />
  </div>
</template>

<script lang="ts">
// a place found by Photon, to recenter the map on
export type PhotonFeature = {
  geometry: { coordinates: number[] };
  properties: Record<string, string | undefined> & { extent?: number[] };
};
</script>

<script setup lang="ts">
// The search of a place to recenter the map on ("Recenter on..."), and what it proposes
import { ref, useTemplateRef } from 'vue';

import photon from '@/js/apis/photon';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{
  shown: boolean;
  // without the switch of the filter over it
  onTop: boolean;
  // the places near the centre of the map come first
  center: () => [number, number];
}>();
const emit = defineEmits<{ select: [item: PhotonFeature] }>();

const { $language } = useGlobalProperties();

const fieldEl = useTemplateRef<HTMLElement>('field');
const listEl = useTemplateRef<HTMLElement>('list');
const inputEl = useTemplateRef<HTMLInputElement>('input');
const propositions = ref<{ data?: { features: PhotonFeature[] } | null } | null>(null);
const open = ref(false);

function search() {
  const query = inputEl.value!.value;
  open.value = query.length >= 3;
  if (open.value) propositions.value = photon.getPropositions(query, $language.current!, props.center());
}

function close() {
  open.value = false;
  // gone already when the focus leaves as the page goes
  if (inputEl.value) inputEl.value.value = '';
}

// the focus gone from the field and the propositions
function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (!fieldEl.value?.contains(next) && !listEl.value?.contains(next)) close();
}

function select(item: PhotonFeature) {
  emit('select', item);
  close();
  (document.activeElement as HTMLElement | null)?.blur();
}
</script>

<style scoped>
.c2c-map--filter-switch .ol-control-recenter-on {
  top: calc(0.5em + var(--map-filter-switch-height) + 0.5em + var(--map-inset-top));
}

.c2c-map--filter-switch .ol-control-recenter-on-propositions {
  top: calc(0.5em + var(--map-filter-switch-height) + 0.5em + 22px + var(--map-inset-top));
}

.ol-control-recenter-on {
  top: calc(35px + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  width: var(--map-search-width);
  opacity: 0.8;

  input {
    width: 100%;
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
  background: var(--app-surface);
  color: var(--c2c-text);
  padding: 5px;

  li:hover,
  li:focus-visible {
    background: var(--c2c-hover-background);
    cursor: pointer;
  }
}

.ol-control-recenter-on-propositions_on-top {
  top: calc(27px + var(--map-inset-top));
}
</style>
