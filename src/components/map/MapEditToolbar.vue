<template>
  <!-- the buttons of the geometry editor (track-editor.ts): a column on the right of the map, the less used ones under
       "more"; what can be done with the selection, above the map -->
  <div class="map-edit-toolbar" role="toolbar" :aria-label="$gettext('Edit the geometry')" @click.stop @dblclick.stop>
    <div class="ol-control map-edit-rail">
      <button
        type="button"
        :class="{ 'is-active': help }"
        :aria-expanded="help"
        :title="$gettext('Help')"
        @click="help = !help"
      >
        <fa-icon icon="question-circle" />
      </button>
      <button
        v-if="linesEditable"
        type="button"
        :class="{ 'is-active': state.drawing }"
        :aria-pressed="state.drawing"
        :title="state.closed ? $gettext('Draw the area: click to add a point') : $gettext('Draw: click to add a point')"
        @click="$emit('action', 'draw')"
      >
        <fa-icon icon="pen" />
      </button>
      <button
        v-if="linesEditable"
        type="button"
        :class="{ 'is-active': state.rectangle }"
        :aria-pressed="state.rectangle"
        :title="$gettext('Select the points in a rectangle')"
        @click="$emit('action', 'rectangle')"
      >
        <span class="map-edit-text">⬚</span>
      </button>
      <button
        type="button"
        :disabled="!state.canUndo"
        :title="$gettext('Undo') + ' (Ctrl+Z)'"
        @click="$emit('action', 'undo')"
      >
        <fa-icon icon="undo-alt" />
      </button>
      <button
        type="button"
        :disabled="!state.canRedo"
        :title="$gettext('Redo') + ' (Ctrl+Shift+Z)'"
        @click="$emit('action', 'redo')"
      >
        <fa-icon icon="redo-alt" />
      </button>
      <button
        type="button"
        :class="{ 'is-active': more }"
        :aria-expanded="more"
        :title="$gettext('More')"
        @click="more = !more"
      >
        <fa-icon icon="ellipsis-vertical" />
      </button>
      <template v-if="more">
        <button
          v-if="linesEditable"
          type="button"
          :title="state.closed ? $gettext('Draw another area') : $gettext('Draw another segment')"
          @click="$emit('action', 'new-line')"
        >
          <fa-icon icon="plus" />
        </button>
        <button
          v-if="linesEditable"
          type="button"
          :disabled="!state.lines"
          :title="selectionTitle($gettext('Simplify: fewer points, the peaks and the hollows kept'))"
          @click="$emit('action', 'simplify')"
        >
          <span class="map-edit-text">≈</span>
        </button>
        <button
          v-if="linesEditable"
          type="button"
          :disabled="!state.lines"
          :title="selectionTitle($gettext('Densify: a point every 5 m at least'))"
          @click="$emit('action', 'densify')"
        >
          <span class="map-edit-text">⁝</span>
        </button>
        <button
          v-if="linesEditable && !state.closed"
          type="button"
          :disabled="!state.canMerge"
          :title="$gettext('Join the segments in one')"
          @click="$emit('action', 'merge')"
        >
          <fa-icon icon="object-group" />
        </button>
        <button
          v-if="state.hasTimes"
          type="button"
          :title="$gettext('Remove the times of the track')"
          @click="$emit('action', 'remove-times')"
        >
          <fa-icon icon="fa-regular fa-clock" />
        </button>
        <button
          type="button"
          :class="{ 'is-active': state.touch }"
          :aria-pressed="state.touch"
          :title="$gettext('Touch mode: a tap adds a point at the centre, a point tapped follows the map')"
          @click="$emit('action', 'touch')"
        >
          <fa-icon icon="mobile-screen" />
        </button>
        <button
          v-if="resettable"
          type="button"
          :title="$gettext('Reset the geometry')"
          @click="$emit('action', 'reset')"
        >
          <fa-icon icon="rotate" />
        </button>
        <button
          type="button"
          :disabled="state.empty"
          :title="$gettext('Clear the geometry')"
          @click="$emit('action', 'clear')"
        >
          <fa-icon icon="broom" />
        </button>
      </template>
      <button v-if="closable" type="button" class="is-done" :title="$gettext('Done')" @click="$emit('action', 'done')">
        <fa-icon icon="check" />
      </button>
    </div>

    <!-- the selection: what it is, and what can be done with it -->
    <div v-if="state.selection" class="ol-control map-edit-selection" role="status">
      <span class="map-edit-selection-text">{{ selectionText }}</span>
      <button
        v-if="state.selection === 'vertex'"
        type="button"
        :class="{ 'is-active': state.inserting }"
        :aria-pressed="state.inserting"
        :title="$gettext('Insert points after this one')"
        @click="$emit('action', 'insert')"
      >
        <fa-icon icon="plus-circle" />
      </button>
      <button
        v-if="state.selection === 'span'"
        type="button"
        :title="$gettext('Simplify the selection')"
        @click="$emit('action', 'simplify')"
      >
        <span class="map-edit-text">≈</span>
      </button>
      <button
        v-if="state.selection === 'span'"
        type="button"
        :title="$gettext('Densify the selection')"
        @click="$emit('action', 'densify')"
      >
        <span class="map-edit-text">⁝</span>
      </button>
      <button v-if="state.canSplit" type="button" :title="$gettext('Split here')" @click="$emit('action', 'split')">
        <fa-icon icon="scissors" />
      </button>
      <button type="button" :title="$gettext('Delete') + ' (Del)'" @click="$emit('action', 'delete')">
        <fa-icon icon="trash" />
      </button>
    </div>

    <div v-if="hint" class="map-edit-hint" role="status">{{ hint }}</div>

    <map-edit-help v-if="help" :touch="state.touch" @close="help = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue';

import MapEditHelp from './MapEditHelp.vue';
import type { TrackEditorState } from './track-editor';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatDistance } from '@/js/length-format';

export type MapEditAction =
  | 'draw'
  | 'rectangle'
  | 'undo'
  | 'redo'
  | 'new-line'
  | 'simplify'
  | 'densify'
  | 'merge'
  | 'remove-times'
  | 'touch'
  | 'reset'
  | 'clear'
  | 'done'
  | 'insert'
  | 'split'
  | 'delete';

const props = defineProps({
  state: { type: Object as PropType<TrackEditorState>, required: true },
  linesEditable: { type: Boolean, default: true },
  pointEditable: { type: Boolean, default: false },
  // a Done button: the page ends the edition (/map)
  closable: { type: Boolean, default: false },
  resettable: { type: Boolean, default: false },
});

defineEmits<{ action: [action: MapEditAction] }>();

const { $gettext, $language } = useGlobalProperties();

const more = ref(false);
const help = ref(false);

// the help opens by itself after the first point ever drawn
const HELP_SEEN = 'MapEditHelp.seen';
watch(
  () => props.state.canUndo,
  (canUndo) => {
    if (!canUndo || localStorage.getItem(HELP_SEEN)) return;
    localStorage.setItem(HELP_SEEN, '1');
    help.value = true;
  }
);

// the rail buttons act on the selection when there is one
const selectionTitle = (title: string) =>
  props.state.selection === 'span' ? `${title} (${$gettext('the selection')})` : title;

const selectionText = computed(() => {
  const { selection, selectionCount, selectionLength } = props.state;
  if (selection === 'point') return $gettext('The point of the document');
  if (selection === 'vertex' || selectionCount === 1) return $gettext('1 point');
  return `${selectionCount} ${$gettext('points')} · ${formatDistance(selectionLength, $language.current)}`;
});

const hint = computed(() => {
  const { state } = props;
  if (state.rectangle) return $gettext('Drag a rectangle over the points to select');
  if (state.moving) return $gettext('Pan the map to move the point, tap it again to stop');
  if (props.pointEditable && state.empty) return $gettext('Click on the map to place the point');
  if (state.drawing && state.touch) return $gettext('Tap anywhere to add a point at the ✛ cross');
  if (state.drawing && state.empty) return $gettext('Click on the map to add the first point');
  if (state.drawing) return $gettext('Click to add a point, double-click to stop drawing');
  return null;
});
</script>

<style scoped>
.map-edit-toolbar {
  display: contents;
}

/* a column on the right, under the search of a place */
.map-edit-rail {
  top: 50%;
  right: 0.5em;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: calc(100% - 6em);
  overflow-y: auto;
}

.map-edit-rail button.is-active,
.map-edit-selection button.is-active {
  background-color: var(--c2c-primary, #3e8ed0);
  color: white;
}

.map-edit-rail button:disabled {
  opacity: 0.4;
  cursor: default;
}

.map-edit-rail button.is-done {
  background-color: #2ca02c;
  color: white;
}

.map-edit-text {
  font-weight: bold;
  line-height: 1;
}

.map-edit-selection {
  top: calc(0.5em + var(--map-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 2px 2px 0.6em;
  white-space: nowrap;
}

.map-edit-selection-text {
  margin-right: 0.4em;
  font-size: 0.85em;
}

.map-edit-hint {
  position: absolute;
  bottom: calc(2.5em + var(--map-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  max-width: calc(100% - 8em);
  padding: 0.2em 0.6em;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font-size: 0.85rem;
  text-align: center;
  pointer-events: none;
}
</style>
