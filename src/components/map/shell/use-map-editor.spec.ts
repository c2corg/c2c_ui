import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, ref, shallowRef } from 'vue';

import { FakeMap } from '../maplibre-mock';
import { mapGlobal } from '../test-utils';

import { type MapEdit, useMapEditor } from './use-map-editor';

vi.mock('maplibre-gl', () => import('../maplibre-mock'));

// the composable alone, on a fake map: no C2cMap, no router
function mountEditor(edit = shallowRef<MapEdit | null>(null)) {
  const map = new FakeMap({ style: { version: 8, sources: {}, layers: [] }, container: document.createElement('div') });
  const shell = {
    map: () => map as never,
    loaded: () => Promise.resolve(),
    is3d: ref(false),
    online: computed(() => false),
  };
  const onChange = vi.fn();
  const onEnd = vi.fn();
  let editor!: ReturnType<typeof useMapEditor>;
  const wrapper = mount(
    defineComponent({
      setup() {
        editor = useMapEditor(shell, { edit: () => edit.value, onChange, onEnd });
        return () => null;
      },
    }),
    { global: mapGlobal() }
  );
  const editLayers = () => map.style.layers.filter((layer) => layer.id.startsWith('edit-'));
  const click = (lng: number, lat: number) =>
    map.fire('click', { point: { x: lng * 1000, y: lat * 1000 }, lngLat: { lng, lat }, originalEvent: {} });
  return { wrapper, map, shell, edit, editor, onChange, onEnd, editLayers, click };
}

const emptyEdit: MapEdit = {
  geometry: { point: null, lines: [] },
  pointEditable: false,
  linesEditable: true,
  key: 'k',
};

describe('useMapEditor', () => {
  it('loads the editor with the first geometry, edits with the clicks, removes its layers when nothing is edited', async () => {
    const { wrapper, edit, editor, onChange, editLayers, click } = mountEditor();
    expect(editor.editing()).toBe(false);

    edit.value = emptyEdit;
    // the clicks are the editor's at once, while its code loads
    expect(editor.editing()).toBe(true);
    await vi.waitFor(() => expect(editLayers().length).toBeGreaterThan(0));

    click(6.8, 45.9);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(editor.state.value?.canUndo).toBe(true);

    edit.value = null;
    await flushPromises();
    expect(editLayers()).toEqual([]);
    expect(editor.state.value).toBeNull();
    wrapper.unmount();
  });

  it('gives the buttons to the editor, the reset and the end to the page', async () => {
    const { wrapper, edit, editor, onChange, onEnd, click } = mountEditor();
    edit.value = emptyEdit;
    await vi.waitFor(() => expect(editor.state.value).not.toBeNull());
    click(6.8, 45.9);

    editor.onAction('undo');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(editor.state.value?.canRedo).toBe(true);

    editor.onAction('reset');
    expect(onChange).toHaveBeenLastCalledWith(emptyEdit.geometry);

    editor.onAction('done');
    expect(onEnd).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('pauses in 3D: the clicks no longer edit', async () => {
    const { wrapper, edit, editor, shell, onChange, click } = mountEditor();
    edit.value = emptyEdit;
    await vi.waitFor(() => expect(editor.state.value).not.toBeNull());

    shell.is3d.value = true;
    click(6.8, 45.9);
    expect(onChange).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('takes its layers off the map when the owner is unmounted', async () => {
    const { wrapper, edit, editLayers } = mountEditor();
    edit.value = emptyEdit;
    await vi.waitFor(() => expect(editLayers().length).toBeGreaterThan(0));

    wrapper.unmount();
    expect(editLayers()).toEqual([]);
  });
});
