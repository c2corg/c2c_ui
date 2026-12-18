<template>
  <!-- a section of the panel of /map (MapTracksPanel.vue): its title, and what it holds. On the side of the map it can
       be folded to its title row, which keeps its count in sight -->
  <section class="panel-section" :class="{ 'is-folded': folded }">
    <h3 class="panel-section-title">
      <button
        v-if="foldable"
        type="button"
        class="panel-section-fold"
        :aria-expanded="!folded"
        :title="folded ? $gettext('Expand') : $gettext('Collapse')"
        @click="$emit('toggle')"
      >
        <fa-icon :icon="folded ? 'chevron-right' : 'chevron-down'" fixed-width />
        <slot name="title" />
      </button>
      <template v-else><slot name="title" /></template>
    </h3>
    <div v-show="!folded" class="panel-section-body"><slot /></div>
    <!-- out of the scrolling body: always in sight (the "N more…" line of a list) -->
    <div v-if="$slots.footer" v-show="!folded" class="panel-section-footer"><slot name="footer" /></div>
  </section>
</template>

<script setup lang="ts">
import { useGlobalProperties } from '@/js/composables/global-properties';

defineProps<{
  /** Only the title row is shown */
  folded?: boolean;
  /** The title is a button that folds the section */
  foldable?: boolean;
}>();
defineEmits<{ toggle: [] }>();

const { $gettext } = useGlobalProperties();
</script>

<style scoped>
.panel-section-title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.25rem;
  font-weight: bold;
}

.panel-section.is-folded .panel-section-title {
  margin-bottom: 0;
}

.panel-section-fold {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

/* on the side of the map: the figures of the tracks take the height they need, the lists share the rest and scroll in it */
.is-side .panel-section {
  flex: none;
}

.is-side .panel-section.is-list {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  min-height: 7rem;
}

.is-side .panel-section.is-list.is-folded {
  flex: none;
  min-height: 0;
}

.is-side .panel-section.is-list.is-maximized {
  flex: 1 1 0;
}

.is-side .panel-section.is-list .panel-section-footer {
  flex: none;
}

.is-side .panel-section.is-list .panel-section-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
</style>
