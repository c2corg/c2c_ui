import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import MapEditToolbar from './MapEditToolbar.vue';
import { editButtons } from './map-edit-texts';
import type { TrackEditorState } from './track-editor';

const $gettext = (text: string) => text;
const state: TrackEditorState = {
  canUndo: false,
  canRedo: false,
  drawing: false,
  inserting: false,
  rectangle: false,
  touch: false,
  moving: false,
  busy: false,
  selection: null,
  selectionCount: 0,
  figures: { length: 0, positions: 0, ascent: 0, descent: 0, minElevation: 0, maxElevation: 0 } as never,
  positions: 0,
  canSplit: false,
  canMerge: false,
  hasTimes: false,
  empty: true,
  lines: 0,
  closed: false,
  action: null,
};

const mountToolbar = (props: Record<string, unknown> = {}) =>
  mount(MapEditToolbar, {
    props: { state, ...props },
    global: { config: { globalProperties: { $gettext, $ngettext: $gettext, $language: { current: 'en' } } as never } },
  });

const newLine = editButtons($gettext, false).newLine;
const newLineButton = (wrapper: ReturnType<typeof mountToolbar>) =>
  wrapper.findAll('button').filter((button) => button.attributes('aria-label') === newLine);

describe('MapEditToolbar', () => {
  it('keeps the button of a new line under "more", where the pages that do not ask for it have it', async () => {
    const wrapper = mountToolbar();
    expect(newLineButton(wrapper)).toHaveLength(0);
    await wrapper.find('button[aria-expanded]').trigger('click');
    expect(newLineButton(wrapper)).toHaveLength(1);
  });

  it('puts it with the main buttons when the page asks, once, and tells the action', async () => {
    const wrapper = mountToolbar({ newLineShown: true });
    expect(newLineButton(wrapper)).toHaveLength(1);
    await newLineButton(wrapper)[0].trigger('click');
    expect(wrapper.emitted('action')).toEqual([['new-line']]);
    await wrapper.find('button[aria-expanded]').trigger('click');
    expect(newLineButton(wrapper)).toHaveLength(1);
  });

  it('has no button of a new line for a page that does not edit lines', () => {
    expect(newLineButton(mountToolbar({ newLineShown: true, linesEditable: false }))).toHaveLength(0);
  });
});
