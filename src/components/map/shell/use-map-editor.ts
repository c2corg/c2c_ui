// The edition of a geometry on the map (track-editor.ts, its code loaded with the first geometry to edit), for the owner
// of the map: it calls update() once the map is loaded, gives the toolbar (MapEditToolbar.vue) the state and onAction,
// and leaves the clicks of the map to the editor while editing().
import { onBeforeUnmount, shallowRef, watch } from 'vue';

import type { MapEditAction } from '../MapEditToolbar.vue';
import { sampleTerrain } from '../map-3d-terrain';
import type { TrackEditor, TrackEditorState } from '../track-editor';

import type { MapShell } from './use-map-shell';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { DEM_ZOOM } from '@/js/geo/elevation';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import { notify } from '@/js/toast';

// a geometry edited on the map, in degrees: the point of a document, its lines or the rings of its area; what can be
// changed. A new `key`: another geometry, its history starts again (else a new geometry given is a step of its history:
// an import, a change of the form)
export type MapEdit = {
  geometry: EditGeometry;
  pointEditable: boolean;
  linesEditable: boolean;
  color?: string;
  key?: string | number;
};

// a chunk of its own, asked again after a failure (network)
let editorModule: Promise<typeof import('../track-editor')> | null = null;
const loadEditor = () =>
  (editorModule ??= import('../track-editor').catch((error: unknown) => {
    editorModule = null;
    throw error;
  }));

export function useMapEditor(
  shell: Pick<MapShell, 'map' | 'loaded' | 'is3d' | 'online'>,
  options: {
    // what to edit, or nothing
    edit: () => MapEdit | null;
    onChange: (geometry: EditGeometry) => void;
    // the Done button
    onEnd: () => void;
  }
) {
  const { $gettext } = useGlobalProperties();
  // not reactive, as the map
  let editor: TrackEditor | null = null;
  const state = shallowRef<TrackEditorState | null>(null);
  // the geometry given first (for a key): the reset button goes back to it
  const initialGeometry = shallowRef<EditGeometry | null>(null);
  let editKey: unknown = undefined;
  let unmounted = false;

  // the elevations of the positions drawn or moved, from the terrain model (online only: the tiles are not downloaded)
  async function elevations(lngLats: [number, number][]): Promise<ArrayLike<number>> {
    if (!shell.online.value) return lngLats.map(() => NaN);
    return sampleTerrain(lngLats, DEM_ZOOM);
  }

  function destroy() {
    editor?.destroy();
    editor = null;
    state.value = null;
    initialGeometry.value = null;
    editKey = undefined;
  }

  async function update() {
    const map = shell.map();
    const edit = options.edit();
    if (!map) return;
    if (!edit) return destroy();
    const editorOptions = { pointEditable: edit.pointEditable, linesEditable: edit.linesEditable, color: edit.color };
    if (!editor) {
      const module = await loadEditor().catch((error: unknown) => console.warn(error));
      // another geometry given meanwhile (its own update goes on), or the map gone
      if (!module || unmounted || options.edit() !== edit || shell.map() !== map) return;
      editor ??= new module.TrackEditor(map, {
        ...editorOptions,
        elevations,
        onChange: options.onChange,
        onState: (value) => (state.value = value),
        texts: {
          insert: $gettext('Insert points after this one'),
          tooManyPositions: $gettext('Too many points: select a shorter part, or use a wider spacing'),
        },
        onNotice: (message) => notify(message, 'is-warning'),
      });
      editor.setPaused(shell.is3d.value);
    } else {
      editor.setOptions(editorOptions);
    }
    // the page gives back the geometry the editor gave: nothing new
    const sameGeometry = editKey === edit.key && initialGeometry.value !== null;
    if (sameGeometry && edit.geometry === editor.getGeometry()) return;
    if (!sameGeometry) {
      editKey = edit.key;
      initialGeometry.value = edit.geometry;
    }
    editor.setGeometry(edit.geometry, { undoable: sameGeometry });
  }

  function onAction(action: MapEditAction) {
    if (!editor || !state.value) return;
    if (action === 'done') {
      options.onEnd();
    } else if (action === 'reset') {
      if (!initialGeometry.value) return;
      editor.setGeometry(initialGeometry.value, { undoable: true });
      options.onChange(initialGeometry.value);
    } else {
      editor.apply(action);
    }
  }

  watch(options.edit, () => void shell.loaded().then(update));
  // at once: the editor must be paused before the camera moves in 3D
  watch(shell.is3d, (value) => editor?.setPaused(value), { flush: 'sync' });
  // before the map is removed (useMapShell, once unmounted)
  onBeforeUnmount(() => {
    unmounted = true;
    destroy();
  });

  // a geometry to edit: the clicks of the map are the editor's, also while its code loads
  const editing = () => options.edit() !== null;

  return { state, initialGeometry, editing, update, onAction };
}
