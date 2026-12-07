<template>
  <!-- the legends of the layers shown, in the bottom right corner of the map, above the credits -->
  <div v-if="entries.length" class="c2c-map-legend">
    <div
      v-for="entry of entries"
      :key="entry.id"
      class="c2c-map-legend-entry"
      :class="[`c2c-map-${entry.id}-legend`, { 'c2c-map-legend-ramp': entry.ramp }]"
      :title="entry.ramp ? $gettext(entry.title, entry.titleContext) : undefined"
    >
      <!-- a ramp: its colours side by side, the first and the last value at its ends -->
      <template v-if="entry.ramp">
        <span>{{ entry.items[0].label }}</span>
        <span class="c2c-map-legend-bar" :style="{ background: ramp(entry) }" />
        <span>{{ entry.items.at(-1)!.label }}</span>
      </template>
      <!-- else a list: a swatch or an icon before each label -->
      <template v-else>
        <strong>{{ $gettext(entry.title, entry.titleContext) }}</strong>
        <ul>
          <li v-for="item of entry.items" :key="item.label">
            <img v-if="item.icon" :src="item.icon" alt="" class="c2c-map-legend-icon" />
            <span v-else class="c2c-map-legend-swatch" :style="{ background: item.color }" />
            {{ item.label }}
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
// The legends of the layers of a map, each an entry: the ramp of the expert slopes (useMapShell), and in the Yeti map
// the colours of its risks. In the #legend slot of MapShell.vue
import type { PropType } from 'vue';

export type LegendEntry = {
  // also its class, c2c-map-<id>-legend
  id: string;
  // a key of the translations, in its context
  title: string;
  titleContext?: string;
  // the colours side by side, the label of the first and of the last at the ends (the title on hover); else a list
  ramp?: boolean;
  // the labels are given translated
  items: { label: string; color?: string; icon?: string }[];
};

defineProps({
  entries: { type: Array as PropType<LegendEntry[]>, required: true },
});

const ramp = ({ items }: LegendEntry) =>
  `linear-gradient(to right, ${items
    .map(({ color }, i) => `${color} ${(i * 100) / items.length}% ${((i + 1) * 100) / items.length}%`)
    .join(', ')})`;
</script>

<style scoped>
.c2c-map-legend {
  position: absolute;
  bottom: calc(2.3em + var(--map-inset-bottom, 0px));
  right: 0.5em;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.3em;
  /* the em of its place too, as the slopes legend it was */
  font-size: 0.75em;
  pointer-events: none;
}

.c2c-map-legend-entry {
  padding: 0.1em 0.4em;
  color: #333333;
  background-color: rgba(255, 255, 255, 0.8);
  border-radius: 4px;
  pointer-events: auto;

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.3em;
  }
}

.c2c-map-legend-ramp {
  display: flex;
  align-items: center;
  gap: 0.3em;
}

.c2c-map-legend-bar {
  width: 8em;
  height: 0.7em;
  border-radius: 2px;
}

.c2c-map-legend-swatch,
.c2c-map-legend-icon {
  width: 1em;
  height: 1em;
  border-radius: 2px;
}
</style>
