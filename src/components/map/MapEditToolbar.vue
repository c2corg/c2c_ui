<template>
  <!-- the buttons of the geometry editor (track-editor.ts): a column on the right of the map, the less used ones under
       "more"; what can be done with the selection, above the map -->
  <div
    ref="root"
    class="map-edit-toolbar"
    role="toolbar"
    :aria-label="$gettext('Edit the geometry')"
    @click.stop
    @dblclick.stop
    @mouseover="onMouseOver"
    @mouseout="label = null"
  >
    <div ref="rail" class="ol-control map-edit-rail">
      <button
        v-if="linesEditable"
        type="button"
        :class="{ 'is-active': state.drawing }"
        :aria-pressed="state.drawing"
        :aria-label="titles.draw"
        @click="$emit('action', 'draw')"
      >
        <fa-icon icon="pen" />
      </button>
      <button
        v-if="modes.length"
        type="button"
        :aria-expanded="modesShown"
        :aria-label="`${titles.mode}: ${modeTexts[state.mode][1]}`"
        @click="modesShown = !modesShown"
      >
        <fa-icon :icon="modeTexts[state.mode][0]" />
      </button>
      <button
        v-if="linesEditable"
        type="button"
        :class="{ 'is-active': state.rectangle }"
        :aria-pressed="state.rectangle"
        :aria-label="titles.rectangle"
        @click="$emit('action', 'rectangle')"
      >
        <span class="map-edit-text">⬚</span>
      </button>
      <button type="button" :disabled="!state.canUndo" :aria-label="titles.undo" @click="$emit('action', 'undo')">
        <fa-icon icon="undo-alt" />
      </button>
      <button type="button" :disabled="!state.canRedo" :aria-label="titles.redo" @click="$emit('action', 'redo')">
        <fa-icon icon="redo-alt" />
      </button>
      <button
        v-if="linesEditable && newLineShown"
        type="button"
        :aria-label="titles.newLine"
        @click="$emit('action', 'new-line')"
      >
        <fa-icon icon="plus" />
      </button>
      <button
        type="button"
        :class="{ 'is-active': more }"
        :aria-expanded="more"
        :aria-label="titles.more"
        @click="more = !more"
      >
        <fa-icon icon="ellipsis-vertical" />
      </button>
      <template v-if="more">
        <button
          v-if="linesEditable && !newLineShown"
          type="button"
          :aria-label="titles.newLine"
          @click="$emit('action', 'new-line')"
        >
          <fa-icon icon="plus" />
        </button>
        <button
          v-if="linesEditable"
          type="button"
          :disabled="!state.lines"
          :aria-label="titles.simplify"
          :class="{ 'is-selection': state.selection === 'span' }"
          @click="$emit('action', 'simplify')"
        >
          <span class="map-edit-text">≈</span>
        </button>
        <button
          v-if="linesEditable"
          type="button"
          :disabled="!state.lines"
          :aria-label="titles.densify"
          :class="{ 'is-selection': state.selection === 'span' }"
          @click="$emit('action', 'densify')"
        >
          <fa-icon :icon="['miscs', 'densify']" />
        </button>
        <button
          v-if="linesEditable && !state.closed"
          type="button"
          :disabled="!state.canMerge"
          :aria-label="titles.merge"
          @click="$emit('action', 'merge')"
        >
          <fa-icon icon="object-group" />
        </button>
        <button
          v-if="state.hasTimes"
          type="button"
          :aria-label="titles.removeTimes"
          @click="$emit('action', 'remove-times')"
        >
          <fa-icon icon="fa-regular fa-clock" />
        </button>
        <button
          type="button"
          :class="{ 'is-active': state.touch }"
          :aria-pressed="state.touch"
          :aria-label="titles.touch"
          @click="$emit('action', 'touch')"
        >
          <fa-icon icon="mobile-screen" />
        </button>
        <button v-if="resettable" type="button" :aria-label="titles.reset" @click="$emit('action', 'reset')">
          <fa-icon icon="rotate" />
        </button>
        <button type="button" :disabled="state.empty" :aria-label="titles.clear" @click="$emit('action', 'clear')">
          <fa-icon icon="broom" />
        </button>
      </template>
      <button
        type="button"
        :class="{ 'is-active': help }"
        :aria-expanded="help"
        :aria-label="titles.help"
        @click="help = !help"
      >
        <fa-icon icon="question-circle" />
      </button>
      <button v-if="closable" type="button" class="is-done" :aria-label="titles.done" @click="$emit('action', 'done')">
        <fa-icon icon="check" />
      </button>
    </div>

    <!-- the selection: what it is, and what can be done with it; without one, the figures of the whole track -->
    <div
      v-if="state.selection || state.figures.count"
      ref="selectionRow"
      class="ol-control map-edit-selection"
      :class="{ 'is-selection': state.selection === 'span' }"
      role="status"
    >
      <span class="map-edit-selection-text">{{ selectionText }}</span>
      <button
        v-if="state.selection === 'span'"
        type="button"
        :aria-label="$gettext('Simplify the selection')"
        @click="$emit('action', 'simplify')"
      >
        <span class="map-edit-text">≈</span>
      </button>
      <button
        v-if="state.selection === 'span'"
        type="button"
        :aria-label="$gettext('Densify the selection')"
        @click="$emit('action', 'densify')"
      >
        <fa-icon :icon="['miscs', 'densify']" />
      </button>
      <button
        v-if="state.canSplit"
        type="button"
        :aria-label="state.selection === 'span' ? titles.splitSpan : titles.split"
        @click="$emit('action', 'split')"
      >
        <fa-icon icon="scissors" />
      </button>
      <button
        v-if="state.selection"
        type="button"
        :aria-label="`${deleteTitle($gettext, $ngettext, state.selectionCount)} (${EDIT_KEYS.delete})`"
        @click="$emit('action', 'delete')"
      >
        <fa-icon icon="trash" />
      </button>
    </div>

    <!-- how the line goes from a point to the next one -->
    <div v-if="modes.length && modesShown" class="ol-control map-edit-modes" role="group" :aria-label="titles.mode">
      <button
        v-for="mode of modes"
        :key="mode"
        type="button"
        :class="{ 'is-chosen': mode === state.mode }"
        :aria-pressed="mode === state.mode"
        @click="chooseMode(mode)"
      >
        <fa-icon :icon="modeTexts[mode][0]" fixed-width />
        <span>
          <strong>{{ modeTexts[mode][1] }}</strong>
          <small>{{ modeTexts[mode][2] }}</small>
        </span>
      </button>
    </div>

    <div v-if="label || hint" class="map-edit-hint" role="status">{{ label || hint }}</div>

    <map-edit-help
      v-if="help"
      :touch="state.touch"
      :closed="state.closed"
      :point-editable="pointEditable"
      :lines-editable="linesEditable"
      :modes="modes"
      :target="helpTarget"
      :map-element="root?.parentElement"
      @close="help = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch, type PropType } from 'vue';

import MapEditHelp from './MapEditHelp.vue';
import { deleteTitle, drawingModes, EDIT_KEYS, editButtons, editHints } from './map-edit-texts';
import type { DrawingMode, TrackEditorState } from './track-editor';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatNumber } from '@/js/length-format';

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
  | 'split'
  | 'delete';

const props = defineProps({
  state: { type: Object as PropType<TrackEditorState>, required: true },
  linesEditable: { type: Boolean, default: true },
  pointEditable: { type: Boolean, default: false },
  // a Done button: the page ends the edition (/map)
  closable: { type: Boolean, default: false },
  resettable: { type: Boolean, default: false },
  // the button of a new line with the main ones, not under "more" (MapEdit.newLineShown)
  newLineShown: { type: Boolean, default: false },
  // the drawing modes to choose from (MapEdit.modes)
  modes: { type: Array as PropType<DrawingMode[]>, default: () => [] },
  // where the help opens (MapEdit.helpTarget)
  helpTarget: { type: String, default: undefined },
});

const emit = defineEmits<{ action: [action: MapEditAction]; mode: [mode: DrawingMode] }>();

const { $gettext, $ngettext, $language } = useGlobalProperties();

const root = useTemplateRef<HTMLElement>('root');
const rail = useTemplateRef<HTMLElement>('rail');
const selectionRow = useTemplateRef<HTMLElement>('selectionRow');

// the row of the selection can be taller than one button (its text is on several lines on a narrow map): the rail, which
// starts under it, follows its measured height
let rowObserver: ResizeObserver | undefined;
watch(
  selectionRow,
  (row) => {
    rowObserver?.disconnect();
    rowObserver = undefined;
    if (!row) return rail.value?.style.removeProperty('--map-edit-selection-height');
    if (typeof ResizeObserver === 'undefined') return;
    rowObserver = new ResizeObserver(() =>
      rail.value?.style.setProperty('--map-edit-selection-height', `${row.offsetHeight}px`)
    );
    rowObserver.observe(row);
  },
  { flush: 'post' }
);
onBeforeUnmount(() => rowObserver?.disconnect());
const more = ref(false);
const help = ref(false);

// the modes: shown when there is nothing yet, until the first point
const modeTexts = computed(() => drawingModes($gettext));
const modesShown = ref(props.state.empty && props.state.drawing);
watch(
  () => props.state.positions,
  () => (modesShown.value = false)
);
function chooseMode(mode: DrawingMode) {
  modesShown.value = false;
  emit('mode', mode);
}

// the titles, with their keys
const titles = computed(() => {
  const buttons: Record<string, string> = editButtons($gettext, props.state.closed);
  for (const [name, key] of Object.entries(EDIT_KEYS)) buttons[name] += ` (${key})`;
  return buttons;
});

// the help opens by itself after a point drawn (not after a deletion), once in this browser (on any page)
const HELP_SEEN = 'MapEditHelp.seen';
watch(
  () => props.state.positions,
  (positions, before) => {
    const drawn = positions > before && (props.state.drawing || props.state.inserting);
    if (drawn && !localStorage.getItem(HELP_SEEN)) help.value = true;
  }
);
watch(help, (shown) => shown && localStorage.setItem(HELP_SEEN, '1'));

// X points, Y km, +Z m -T m: of the span selected, else of the whole track
const selectionText = computed(() => {
  const { selection, figures } = props.state;
  if (selection === 'point') return $gettext('The point of the document');
  if (selection === 'vertex' || figures.count === 1) return $gettext('1 point');
  const lang = $language.current;
  const text = `${figures.count} ${$gettext('points')}, ${formatNumber(figures.length / 1000, lang)} km`;
  return figures.up || figures.down ? `${text}, +${formatNumber(figures.up)}m -${formatNumber(figures.down)}m` : text;
});

// the label of a button under the mouse, at once in the place of the hint (a title would take seconds to show)
const label = ref<string | null>(null);
function onMouseOver(event: MouseEvent) {
  label.value = (event.target as Element).closest('button')?.getAttribute('aria-label') ?? null;
}

// what a click (or a tap) does where the pointer is
const hint = computed(() => {
  if (props.state.following) return $gettext('Looking for the path…');
  const action = props.state.action;
  return action && editHints($gettext, props.state.touch)[action];
});
</script>

<style scoped>
.map-edit-toolbar {
  display: contents;
}

/* a column at the top right, under the row of the selection (which can be there as soon as there is a point, and taller than
   a button: measured), over the credits at the bottom (the boxes of the credits, and of the scale and the legend under
   them, are measured too, C2cMap.vue); it scrolls when it is taller than the room left */
.map-edit-rail {
  --rail-top: calc(
    1em + var(--map-inset-top, 0px) + max(var(--map-button-size) + 4px, var(--map-edit-selection-height, 0px))
  );

  top: var(--rail-top);
  right: 0.5em;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: calc(
    100% - var(--rail-top) - 1.5em - 1px - var(--map-corner-height, 0px) - var(--map-credits-height, 0px) -
      var(--map-inset-bottom, 0px)
  );
  overflow-y: auto;
  /* room for the ring of the active buttons */
  padding: 3px;
}

/* the buttons keep their size, the rail scrolls */
.map-edit-rail button {
  flex-shrink: 0;
}

/* a finger needs more room between the buttons */
.ol-touch .map-edit-rail {
  gap: 4px;
}

/* a mode on (drawing, the rectangle selection...): unmistakable, a fluorescent green ring around a green button */
.map-edit-rail button.is-active,
.map-edit-selection button.is-active {
  background-color: #00a000;
  color: white;
  box-shadow:
    0 0 0 2px #39ff14,
    0 0 8px 2px #39ff14;
}

/* the selection, and the rail buttons that act on it: the same fluorescent green outline */
.map-edit-selection.is-selection,
.map-edit-rail button.is-selection {
  outline: 2px solid #39ff14;
  outline-offset: 1px;
}

.map-edit-rail button:disabled {
  opacity: 0.4;
  cursor: default;
}

.map-edit-rail button.is-done {
  background-color: #2ca02c;
  color: white;
}

/* on the left of the rail */
.map-edit-modes {
  top: calc(1em + var(--map-inset-top, 0px) + max(var(--map-button-size) + 4px, var(--map-edit-selection-height, 0px)));
  right: calc(1.2em + var(--map-button-size));
  z-index: 3;
  display: grid;
  gap: 2px;
  max-width: calc(100% - 2.5em - var(--map-button-size));
  padding: 4px;
  border-radius: var(--c2c-floating-radius);
  background: var(--app-surface);
  box-shadow: var(--c2c-floating-shadow);
}

.map-edit-modes button {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.7em;
  width: 100%;
  height: auto;
  padding: 0.45em 0.8em 0.45em 0.6em;
  border-radius: calc(var(--c2c-floating-radius) - 4px);
  background: none;
  color: var(--c2c-text);
  line-height: 1.25;
  text-align: left;

  strong,
  small {
    display: block;
    color: inherit;
  }

  /* not on the button: on a touch screen, its own size is the one of the icons (map-controls.css) */
  strong {
    font-size: 0.9rem;
  }

  small {
    color: var(--app-text-muted);
    font-size: 0.78rem;
    font-weight: normal;
  }
}

/* over the white text that map-controls.css gives the buttons of the map on hover and focus */
.map-edit-modes.ol-control button:is(:hover, :focus) {
  background: var(--c2c-white-ter);
  color: var(--c2c-text);
}

.map-edit-modes.ol-control button.is-chosen {
  background: var(--c2c-primary);
  color: white;

  small {
    color: inherit;
  }
}

.map-edit-text {
  font-weight: bold;
  line-height: 1;
}

.map-edit-selection {
  top: calc(0.5em + var(--map-inset-top, 0px));
  /* centred on the right of the search of a place (MapPlaceSearch.vue), never over it */
  left: calc(1.5em + var(--map-button-size) + var(--map-search-width));
  right: 0.5em;
  width: fit-content;
  margin-inline: auto;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 2px 2px 0.6em;
  white-space: nowrap;
  /* readable on any map, as the hint */
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}

.map-edit-selection-text {
  margin-right: 0.4em;
  /* on two lines on a narrow map */
  white-space: normal;
  font-size: 0.85em;
  font-weight: bold;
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
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  font-size: 0.85rem;
  text-align: center;
  pointer-events: none;
}
</style>
