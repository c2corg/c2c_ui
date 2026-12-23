<template>
  <!-- the card of an icon of the map: its coloured header, its content -->
  <div class="icon-popup" @pointermove.stop @keydown.esc="closable && $emit('close')">
    <p class="icon-popup-header" :class="{ 'has-close': closable }" :style="{ background: color }">
      <slot name="header" />
      <button
        v-if="closable"
        type="button"
        class="delete is-small icon-popup-close"
        :aria-label="$gettext('Close')"
        @click="$emit('close')"
      />
    </p>
    <div class="icon-popup-content"><slot /></div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  closable: Boolean,
  // the header: teal, as those of the stations, unless the card has a colour of its own
  color: {
    type: String,
    default: 'hsl(185, 45%, 40%)',
  },
});
defineEmits<{ close: [] }>();
</script>

<style scoped>
.icon-popup {
  min-width: 150px;
  max-width: 100%;
  background: var(--app-surface);
  color: var(--c2c-text);
  border-radius: 4px;
  box-shadow:
    0 0 3px rgba(4%, 4%, 4%, 0.5),
    0 3px 8px rgba(4%, 4%, 4%, 0.5);
  overflow: hidden;
}
.icon-popup-header {
  font-size: 0.9em;
  padding: 5px 0;
  text-align: center;
  color: var(--c2c-white);
}
.icon-popup-header.has-close {
  position: relative;
  padding-inline: 1.75rem;
}
.icon-popup-close {
  position: absolute;
  inset-inline-end: 5px;
  top: 50%;
  transform: translateY(-50%);
}
.icon-popup-content {
  text-align: center;
  padding: 5px;
}
.icon-popup-content :deep(a:hover),
.icon-popup-content :deep(a:focus) {
  text-decoration: underline;
}
.icon-popup-content :deep(.footer) {
  background: var(--c2c-hover-background);
  margin: 10px -5px -5px;
}
.icon-popup-content :deep(.popup-graphs) {
  display: flex;
  justify-content: center;
  margin: 10px;
}
.icon-popup-content :deep(.popup-graphs a) {
  margin: 0 5px;
  font-size: 0.9em;
  line-height: 1;
}
.icon-popup-content :deep(.popup-graphs img) {
  border: solid 1px rgba(4%, 4%, 4%, 0.5);
}
.icon-popup-content :deep(.popup-graph) {
  position: relative;
}
.icon-popup-content :deep(.overlay-link-icon) {
  position: absolute;
  top: 1px;
  right: 1px;
  background: white;
  padding: 2px;
}
</style>
