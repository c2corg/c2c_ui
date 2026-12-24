<template>
  <!-- the manual of the geometry editor, in the texts of its buttons and of its hints (map-edit-texts.ts): on the left of
       the map, or over the target of the page; its mouse or touch version as the editor's touch mode. A click out of it
       and of the map closes it -->
  <teleport :to="target" :disabled="!target">
    <aside
      ref="panel"
      class="map-edit-help"
      :class="{ 'is-teleported': !!target }"
      :aria-label="buttons.help"
      @click.stop
      @dblclick.stop
      @mousedown.stop
    >
      <header>
        <fa-icon icon="question-circle" />
        <strong>{{ buttons.help }}</strong>
        <close-button class="map-edit-help-close" @click="$emit('close')" />
      </header>

      <!-- what a click or a tap does, by where it is -->
      <section v-for="group in gestures" :key="group.title">
        <h4><span class="map-edit-help-dot" :class="group.dot" />{{ group.title }}</h4>
        <ul>
          <li v-for="[text, icon, chip] in group.rows" :key="text">
            <span v-if="icon" class="map-edit-help-icon"><fa-icon :icon="icon" /></span>
            <span v-if="chip" class="map-edit-help-chip">{{ chip }}</span>
            <span>{{ text }}</span>
          </li>
        </ul>
      </section>

      <section v-if="modes.length">
        <h4>{{ buttons.mode }}</h4>
        <ul>
          <li v-for="mode of modes" :key="mode">
            <span class="map-edit-help-icon"><fa-icon :icon="modeTexts[mode][0]" /></span>
            <span>
              <strong>{{ modeTexts[mode][1] }}</strong><br />{{ modeTexts[mode][2] }}
            </span>
          </li>
        </ul>
      </section>

      <p v-if="linesEditable" class="map-edit-help-legend">
        <span><span class="map-edit-help-dot is-start" />{{ $gettext('start') }}</span>
        <span><span class="map-edit-help-dot is-end" />{{ $gettext('end') }}</span>
        <span><span class="map-edit-help-dot is-selected" />{{ $gettext('selected') }}</span>
        <span v-if="!touch"><span class="map-edit-help-dot is-hover" />{{ $gettext('new point') }}</span>
      </p>

      <!-- the buttons, and their keys: closed at first -->
      <details>
        <summary>{{ $gettext('Buttons and keys') }}</summary>
        <ul class="map-edit-help-buttons">
          <li v-for="[name, icon] in BUTTON_ICONS" :key="name">
            <span class="map-edit-help-icon">
              <span v-if="typeof icon === 'string' && icon.length < 3">{{ icon }}</span>
              <fa-icon v-else :icon="icon" />
            </span>
            {{ buttons[name] }}
            <kbd v-if="!touch && keys[name]">{{ keys[name] }}</kbd>
          </li>
        </ul>
      </details>
    </aside>
  </teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, type PropType } from 'vue';

import { drawingModes, EDIT_KEYS, editButtons, editHints } from './map-edit-texts';
import type { DrawingMode } from './track-editor';

import CloseButton from '@/components/generics/buttons/CloseButton.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  // the touch version (the editor's touch mode)
  touch: { type: Boolean, default: false },
  closed: { type: Boolean, default: false },
  pointEditable: { type: Boolean, default: false },
  linesEditable: { type: Boolean, default: true },
  // the drawing modes to choose from, if any
  modes: { type: Array as PropType<DrawingMode[]>, default: () => [] },
  // a selector: where it opens, else on the left of the map
  target: { type: String, default: undefined },
  // a click in it does not close the help
  mapElement: { type: Object as PropType<HTMLElement | null>, default: null },
});

const emit = defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const panel = useTemplateRef<HTMLElement>('panel');

const buttons = computed<Record<string, string>>(() => editButtons($gettext, props.closed));
const modeTexts = computed(() => drawingModes($gettext));
const keys: Record<string, string | undefined> = { ...EDIT_KEYS, escape: 'Esc' };

// [the button, its icon (a Font Awesome name or [prefix, name], or a character)]
const BUTTON_ICONS = [
  ['draw', 'pen'],
  ['rectangle', '⬚'],
  ['undo', 'undo-alt'],
  ['redo', 'redo-alt'],
  ['delete', 'trash'],
  ['split', 'scissors'],
  ['escape', 'xmark'],
  ['more', 'ellipsis-vertical'],
  ['newLine', 'plus'],
  ['simplify', '≈'],
  ['densify', ['miscs', 'densify']],
  ['merge', 'object-group'],
  ['removeTimes', 'fa-regular fa-clock'],
  ['touch', 'mobile-screen'],
  ['reset', 'rotate'],
  ['clear', 'broom'],
  ['done', 'check'],
] as const;

type Row = [text: string, icon?: string, chip?: string];

const gestures = computed(() => {
  const hints = editHints($gettext, props.touch);
  const drawHere = buttons.value.drawHere;
  const lines = props.linesEditable;
  const groups: { title: string; dot: string; rows: Row[] }[] = [
    {
      title: $gettext('On the map'),
      dot: 'is-map',
      rows: [...(props.pointEditable ? [[hints.place] as Row] : []), ...(lines ? [[hints.add, 'pen'] as Row] : [])],
    },
    {
      title: $gettext('On a point'),
      dot: 'is-point',
      // a finger moves the positions of the lines, not the point of the document
      rows: props.touch
        ? lines
          ? [[hints.select], [hints.move], [hints['add-after'], undefined, drawHere]]
          : []
        : [[hints.select], ...(lines ? [[hints['add-after'], undefined, drawHere] as Row] : []), [hints.delete]],
    },
  ];
  if (lines && !props.touch) groups.push({ title: $gettext('On the track'), dot: 'is-hover', rows: [[hints.insert]] });
  return groups.filter((group) => group.rows.length);
});

// a click out of the help and of the map closes it
function onPointerDown(event: PointerEvent) {
  const target = event.target as Node;
  if (!panel.value?.contains(target) && !props.mapElement?.contains(target)) emit('close');
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown, true));
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown, true));
</script>

<style scoped>
.map-edit-help {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 5;
  width: min(22em, 85%);
  overflow-y: auto;
  padding: 0.75em 1em;
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: var(--c2c-floating-shadow);
  font-size: 0.9rem;
}

/* over the target of the page (MapEdit.helpTarget), as large as it */
.map-edit-help.is-teleported {
  width: auto;
  right: 0;
  pointer-events: auto;
  box-shadow: none;
}

header {
  display: flex;
  align-items: center;
  gap: 0.5em;
  margin-bottom: 0.5em;
}

.map-edit-help-close {
  margin: -0.5rem -0.6rem -0.5rem auto;
}

h4:first-of-type {
  margin-top: 0;
}

h4 {
  margin: 0.75em 0 0.25em;
  font-weight: bold;
}

li {
  display: flex;
  align-items: baseline;
  gap: 0.5em;
  margin: 0.3em 0;
}

kbd {
  padding: 0 0.3em;
  border: 1px solid var(--c2c-grey-lighter);
  border-radius: 3px;
  background: var(--c2c-white-ter);
  font-size: 0.85em;
  white-space: nowrap;
}

.map-edit-help-dot {
  display: inline-block;
  width: 0.8em;
  height: 0.8em;
  margin-right: 0.35em;
  border: 1.5px solid #2c3e50;
  border-radius: 50%;
  vertical-align: -0.05em;
  background: white;
}

/* the colours of track-editor.ts */
.map-edit-help-dot.is-map {
  border-radius: 2px;
  background: #e8efe3;
}

.map-edit-help-dot.is-start {
  background: #2ca02c;
}

.map-edit-help-dot.is-end {
  background: #d62728;
}

.map-edit-help-dot.is-selected {
  background: #3e8ed0;
}

.map-edit-help-dot.is-hover {
  border-color: white;
  background: #999;
}

.map-edit-help-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25em 1em;
  margin: 0.75em 0;
  color: #666;
  font-size: 0.85em;
}

summary {
  cursor: pointer;
  font-weight: bold;
}

.map-edit-help-buttons li {
  align-items: center;
}

.map-edit-help-buttons kbd {
  margin-left: auto;
}

.map-edit-help-chip {
  flex: none;
  padding: 0 0.5em;
  border: 1.5px solid #2c3e50;
  border-radius: 1em;
  font-size: 0.8em;
  font-weight: bold;
  white-space: nowrap;
}

.map-edit-help-icon {
  flex: none;
  width: 1.75em;
  height: 1.75em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  background: var(--c2c-white-ter);
  font-weight: bold;
}
</style>
