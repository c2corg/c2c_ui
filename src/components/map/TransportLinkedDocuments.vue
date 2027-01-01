<template>
  <!-- documents that a stop or a line leads to, as the lists of the panel of /map (MapTracksPanel.vue): the first ones,
       then the others when asked for -->
  <map-panel-section class="transport-linked" foldable :folded="folded" @toggle="folded = !folded">
    <template #title>{{ title }}</template>
    <ul>
      <li v-for="item of shown" :key="item.document_id">
        <icon-waypoint-type v-if="type === 'waypoint'" :waypoint-type="item.waypoint_type!" fixed-width />
        <icon-route v-else-if="type === 'route'" fixed-width />
        <icon-outing v-else fixed-width />
        <span class="transport-linked-name">
          <router-link :to="{ name: type, params: { id: item.document_id } }">{{
            item.title || `#${item.document_id}`
          }}</router-link>
          <span v-if="item.note" class="transport-linked-note">{{ item.note }}</span>
        </span>
      </li>
    </ul>
    <template v-if="items.length > ROWS || all" #footer>
      <div class="transport-linked-more">
        <button v-if="items.length > ROWS" type="button" @click="expanded = !expanded">
          {{ expanded ? $gettext('Show fewer') : $gettext('%{n} more…', { n: items.length - ROWS }) }}
        </button>
        <router-link v-if="all" :to="all" class="transport-all">{{ allLabel }}</router-link>
      </div>
    </template>
  </map-panel-section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import MapPanelSection from './MapPanelSection.vue';

import { useGlobalProperties } from '@/js/composables/global-properties';

const ROWS = 3;

const props = defineProps<{
  type: 'waypoint' | 'route' | 'outing';
  title: string;
  items: { document_id: number; title?: string | null; waypoint_type?: string; note?: string }[];
  /** The list of all of them */
  all?: RouteLocationRaw | null;
  allLabel?: string;
}>();
const { $gettext } = useGlobalProperties();

const folded = ref(false);
const expanded = ref(false);
watch(
  () => props.items.map((item) => item.document_id).join(),
  () => (expanded.value = false)
);
const shown = computed(() => (expanded.value ? props.items : props.items.slice(0, ROWS)));
</script>

<style scoped>
.transport-linked li {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.15rem 0.25rem;
}

.transport-linked-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transport-linked-note {
  margin-left: 0.25rem;
  color: var(--panel-muted);
  font-size: 0.8rem;
}

.transport-linked-more {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.1rem 0.25rem;

  button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    font: inherit;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }
}

.transport-all {
  margin-left: auto;
}
</style>
