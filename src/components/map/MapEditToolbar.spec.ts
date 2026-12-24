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
  mode: 'paths',
  following: false,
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

  describe('the drawing modes', () => {
    const modes = ['paths', 'straight', 'freehand'];
    const menu = (wrapper: ReturnType<typeof mountToolbar>) => wrapper.find('.map-edit-modes');

    it('are not offered to a page that does not ask for them', () => {
      const wrapper = mountToolbar({ state: { ...state, drawing: true } });
      expect(menu(wrapper).exists()).toBe(false);
      expect(wrapper.find('[aria-label^="Drawing mode"]').exists()).toBe(false);
    });

    it('are shown to choose from when nothing is drawn yet, until the first point', async () => {
      const wrapper = mountToolbar({ modes, state: { ...state, drawing: true } });
      expect(
        menu(wrapper)
          .findAll('strong')
          .map((name) => name.text())
      ).toEqual(['Paths', 'Off-trail', 'Freehand']);
      expect(menu(wrapper).find('[aria-pressed=true]').text()).toContain('Paths');
      await wrapper.setProps({ state: { ...state, drawing: true, empty: false, positions: 1 } });
      expect(menu(wrapper).exists()).toBe(false);
    });

    it('are chosen behind the button of the current one, and the menu closes', async () => {
      const wrapper = mountToolbar({ modes });
      expect(menu(wrapper).exists()).toBe(false);
      await wrapper.find('[aria-label="Drawing mode: Paths"]').trigger('click');
      await menu(wrapper).findAll('button')[2].trigger('click');
      expect(wrapper.emitted('mode')).toEqual([['freehand']]);
      expect(menu(wrapper).exists()).toBe(false);
    });

    it('say that a path is being looked for', () => {
      expect(
        mountToolbar({ state: { ...state, following: true } })
          .find('.map-edit-hint')
          .text()
      ).toContain('Looking');
    });
  });
});
