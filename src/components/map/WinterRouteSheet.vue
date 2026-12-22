<template>
  <!-- the ski routes selected on the map (DocumentSheet.vue): the title and the figures of the one selected, else a row
       for each, and what the page offers for them (the `actions` slot). The fields of the WMS may be missing -->
  <document-sheet
    class="map-document-sheet winter-route-sheet"
    :title="title"
    :tiles="routes.length === 1 ? tilesOf(routes[0]) : undefined"
    @close="$emit('close')"
  >
    <template #icon><icon-activity activity="skitouring" /></template>
    <template #head-actions><slot name="actions" :routes="routes" /></template>

    <ul v-if="routes.length > 1" class="winter-route-sheet-rows">
      <li v-for="route of routes" :key="winterRouteKey(route)">
        <span class="winter-route-sheet-title">{{ titleOf(route) }}</span>
        <dl v-if="tilesOf(route).length">
          <div v-for="tile of tilesOf(route)" :key="tile.key">
            <dt>{{ tile.label }}</dt>
            <dd>{{ tile.value }}</dd>
          </div>
        </dl>
      </li>
    </ul>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import DocumentSheet, { type SheetTile } from './DocumentSheet.vue';
import { winterRouteKey, winterRouteTitle } from './winter-route';

import type { WinterRoute } from '@/components/yeti/yetix-types';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatDistance, formatNumber } from '@/js/length-format';

const props = defineProps({
  routes: { type: Array as PropType<WinterRoute[]>, required: true },
});
defineEmits<{ close: [] }>();

const { $gettext, $language } = useGlobalProperties();

const titleOf = (route: WinterRoute) => winterRouteTitle(route, $gettext, $language.current);
const title = computed(() =>
  props.routes.length === 1 ? titleOf(props.routes[0]) : `${$gettext('Winter routes')} · ${props.routes.length}`
);

// the figures a route has, in metres in the answer of the WMS
function tilesOf(route: WinterRoute): SheetTile[] {
  const { deniv_plus: up, deniv_minus: down, length } = route.properties;
  const given = (value: unknown) => value !== undefined && value !== null && value !== '';
  const metres = (value: unknown) => `${formatNumber(value as number, $language.current)} m`;
  return [
    ...(given(up) ? [{ key: 'up', label: $gettext('height_diff_up'), value: metres(up) }] : []),
    ...(given(down) ? [{ key: 'down', label: $gettext('height_diff_down'), value: metres(down) }] : []),
    ...(given(length)
      ? [{ key: 'length', label: $gettext('length'), value: formatDistance(Number(length), $language.current) }]
      : []),
  ];
}
</script>

<style scoped>
.winter-route-sheet-rows {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;

  li + li {
    padding-top: 0.6rem;
    border-top: 1px solid var(--c2c-grey-lighter);
  }

  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 0.1rem 1rem;
    margin: 0;
    font-size: 0.85rem;
  }

  dl div {
    display: flex;
    gap: 0.3rem;
  }

  dt {
    color: var(--c2c-grey-dark);
  }

  dd {
    margin: 0;
    font-weight: 700;
  }
}

.winter-route-sheet-title {
  font-weight: 700;
}
</style>
