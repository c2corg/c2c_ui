<template>
  <!-- the manual of the geometry editor: a panel on the left of the map, its mouse or touch version as the editor's
       touch mode; a click outside it (on the map) closes it -->
  <div class="map-edit-help-backdrop" @click.stop="$emit('close')" @dblclick.stop @mousedown.stop @touchstart.stop />
  <aside class="map-edit-help" :aria-label="$gettext('Help')" @click.stop @dblclick.stop @mousedown.stop>
    <header>
      <strong>{{ $gettext('Edit the track') }}</strong>
      <span class="tag is-light">{{ touch ? $gettext('Touch') : $gettext('Mouse') }}</span>
      <button type="button" class="delete" :aria-label="$gettext('Close')" @click="$emit('close')" />
    </header>

    <!-- what a click or a tap does, by where it is -->
    <section v-for="group in gestures" :key="group.title">
      <h4><span class="map-edit-help-dot" :class="group.dot" />{{ group.title }}</h4>
      <ul>
        <li v-for="[gesture, text] in group.rows" :key="gesture">
          <kbd>{{ gesture }}</kbd> {{ text }}
        </li>
      </ul>
    </section>

    <p class="map-edit-help-legend">
      <span><span class="map-edit-help-dot is-start" />{{ $gettext('start') }}</span>
      <span><span class="map-edit-help-dot is-end" />{{ $gettext('end') }}</span>
      <span><span class="map-edit-help-dot is-selected" />{{ $gettext('selected') }}</span>
      <span><span class="map-edit-help-dot is-hover" />{{ $gettext('new point') }}</span>
    </p>

    <!-- the buttons, and their keys: closed at first -->
    <details>
      <summary>{{ $gettext('Buttons and keys') }}</summary>
      <ul class="map-edit-help-buttons">
        <li v-for="[icon, text, key] in buttons" :key="text">
          <span class="map-edit-help-icon">
            <span v-if="icon.length < 3">{{ icon }}</span>
            <fa-icon v-else :icon="icon" />
          </span>
          {{ text }}
          <kbd v-if="key && !touch">{{ key }}</kbd>
        </li>
      </ul>
    </details>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  // the touch version (the editor's touch mode)
  touch: { type: Boolean, default: false },
});

defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const gestures = computed(() =>
  props.touch
    ? [
        {
          title: $gettext('On the map'),
          dot: 'is-map',
          rows: [
            [$gettext('Tap'), $gettext('with Draw on, adds a point at the ✛ cross: pan the map to aim')],
            [$gettext('Pinch'), $gettext('zoom')],
          ],
        },
        {
          title: $gettext('On a point'),
          dot: 'is-point',
          rows: [
            [$gettext('Tap'), $gettext('selects it: then pan the map to move it, tap it again to drop it')],
            [$gettext('Draw here'), $gettext('the next taps add points after it')],
          ],
        },
      ]
    : [
        {
          title: $gettext('On the map'),
          dot: 'is-map',
          rows: [
            [$gettext('Click'), $gettext('with Draw on, adds a point at the end of the track')],
            [$gettext('Shift+click'), $gettext('adds a point even over the track or a point')],
            [$gettext('Double-click'), $gettext('stops drawing')],
          ],
        },
        {
          title: $gettext('On a point'),
          dot: 'is-point',
          rows: [
            [$gettext('Click'), $gettext('selects it, click again to unselect')],
            [$gettext('Draw here'), $gettext('the next clicks add points after it')],
            [$gettext('Drag'), $gettext('moves it')],
            [$gettext('Ctrl+click'), $gettext('deletes it')],
          ],
        },
        {
          title: $gettext('On the track'),
          dot: 'is-hover',
          rows: [[$gettext('Click or drag'), $gettext('adds a point there, at the grey dot')]],
        },
      ]
);

// [icon (a Font Awesome name, or a character), what it does, its key]
const buttons = computed(() => [
  ['pen', $gettext('Draw: on, a click adds a point'), ''],
  ['⬚', $gettext('Select the points in a rectangle'), ''],
  ['undo-alt', $gettext('Undo'), 'Ctrl+Z'],
  ['redo-alt', $gettext('Redo'), 'Ctrl+Shift+Z'],
  ['trash', $gettext('Delete the selection'), 'Del'],
  ['scissors', $gettext('Split the track at the selection'), ''],
  ['xmark', $gettext('Unselect, stop drawing'), 'Esc'],
  ['ellipsis-vertical', $gettext('More:'), ''],
  ['plus', $gettext('Draw another segment'), ''],
  ['≈', $gettext('Simplify: fewer points, the peaks and the hollows kept'), ''],
  ['⁝', $gettext('Densify: a point every 5 m at least'), ''],
  ['object-group', $gettext('Join the segments in one'), ''],
  ['fa-regular fa-clock', $gettext('Remove the times of the track'), ''],
  ['mobile-screen', $gettext('Touch mode: a tap adds a point at the centre'), ''],
  ['rotate', $gettext('Reset the geometry'), ''],
  ['broom', $gettext('Clear the geometry'), ''],
]);
</script>

<style scoped>
.map-edit-help-backdrop {
  position: absolute;
  inset: 0;
  z-index: 4;
  background: rgba(0, 0, 0, 0.15);
}

.map-edit-help {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 5;
  width: min(22em, 85%);
  overflow-y: auto;
  padding: 0.75em 1em;
  background: white;
  box-shadow: 2px 0 8px rgba(0, 0, 0, 0.3);
  font-size: 0.9rem;
}

header {
  display: flex;
  align-items: center;
  gap: 0.5em;
  margin-bottom: 0.5em;
}

header .delete {
  margin-left: auto;
}

h4 {
  margin: 0.75em 0 0.25em;
  font-weight: bold;
}

li {
  margin: 0.2em 0;
}

kbd {
  padding: 0 0.3em;
  border: 1px solid #ccc;
  border-radius: 3px;
  background: #f5f5f5;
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
  display: flex;
  align-items: center;
  gap: 0.5em;
}

.map-edit-help-buttons kbd {
  margin-left: auto;
}

.map-edit-help-icon {
  flex: none;
  width: 1.75em;
  height: 1.75em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  background: #f0f0f0;
  font-weight: bold;
}
</style>
