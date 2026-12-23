import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, isProxy } from 'vue';

import MarkdownEditor from './MarkdownEditor.vue';

import { ApiData } from '@/js/apis/BaseApi';

const api = vi.hoisted(() => ({ getDocumentLink: vi.fn() }));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const EditorButton = defineComponent({
  name: 'EditorButton',
  props: ['icon'],
  emits: ['click'],
  setup:
    (props, { emit }) =>
    () =>
      h('button', { class: props.icon, onClick: () => emit('click') }),
});

const mountEditor = (modelValue: string, images: { document_id: number; locales?: { title: string }[] }[] = []) =>
  mount(MarkdownEditor, {
    props: { modelValue, images },
    attachTo: document.body,
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $language: { current: 'fr' },
          $documentUtils: {
            getDocumentTitle: (doc: { title: string; title_prefix?: string | null }) =>
              doc.title_prefix ? `${doc.title_prefix} : ${doc.title}` : doc.title,
          },
        } as never,
      },
      stubs: { EditorButton, LinkHelper: true, Markdown: true, Thumbnail: true, IconActivity: true },
      directives: { translate: {} },
    },
  });

describe('MarkdownEditor', () => {
  it('keeps its selection helper (around the textarea) as it is, not proxied', () => {
    const wrapper = mountEditor('Text');

    const { selection } = wrapper.vm as unknown as { selection: object };
    expect(selection).toBeTruthy();
    expect(isProxy(selection)).toBe(false);
  });

  it('shows the value, and follows it', async () => {
    const wrapper = mountEditor('Text');
    const textarea = wrapper.find('textarea').element;
    expect(textarea.value).toBe('Text');

    await wrapper.setProps({ modelValue: 'Other text' });
    expect(textarea.value).toBe('Other text');
  });

  it('gives its text while it is typed, the caret staying where it is when the parent gives it back', async () => {
    const wrapper = mountEditor('Avant');
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;

    textarea.value = 'Avant, tapé';
    textarea.setSelectionRange(3, 3);
    await wrapper.get('textarea').trigger('input');
    expect(wrapper.emitted('update:modelValue')).toEqual([['Avant, tapé']]);

    // v-model: the same text back
    await wrapper.setProps({ modelValue: 'Avant, tapé' });
    expect(textarea.selectionStart).toBe(3);
    wrapper.unmount();
  });

  it('puts the selected text in bold, then back', async () => {
    const wrapper = mountEditor('a bold word');
    const textarea = wrapper.find('textarea').element;
    textarea.setSelectionRange(2, 6);

    await wrapper.find('button.bold').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['a **bold** word']);

    await wrapper.find('button.bold').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['a bold word']);
    wrapper.unmount();
  });

  it('makes a list of the selected lines', async () => {
    const wrapper = mountEditor('one\ntwo');
    wrapper.find('textarea').element.setSelectionRange(0, 7);

    await wrapper.find('button.list-ul').trigger('click');

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['* one\n* two']);
    wrapper.unmount();
  });

  it('inserts an image of the document with its id and its title, the cursor after it', async () => {
    const wrapper = mountEditor('Before', [{ document_id: 12, locales: [{ title: 'The summit' }] }]);
    const textarea = wrapper.find('textarea').element;
    textarea.setSelectionRange(6, 6);

    await wrapper.find('button.image').trigger('click');
    await wrapper.find('.image-choice').trigger('click');

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Before\n\n[img=12 right]The summit[/img]\n\n']);
    expect(textarea.selectionStart).toBe(textarea.value.length);
    expect(wrapper.find('.helper-panel').exists()).toBe(false);
    wrapper.unmount();
  });

  it('says how to add images when the document has none, and still inserts the code of another one', async () => {
    const wrapper = mountEditor('');

    await wrapper.find('button.image').trigger('click');
    expect(wrapper.find('.image-choice').exists()).toBe(false);
    expect(wrapper.find('.helper-panel').text()).toContain('This document has no image yet');

    await wrapper.find('.helper-panel button.is-text').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['\n\n[img=IMAGE_ID right]Legend[/img]\n\n']);
    wrapper.unmount();
  });

  it('inserts the chosen emoji at the cursor', async () => {
    const wrapper = mountEditor('Great day');
    wrapper.find('textarea').element.setSelectionRange(5, 5);

    await wrapper.find('button.grin').trigger('click');
    await wrapper.find('.emoji-choice[title=":sunglasses:"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Great:sunglasses: day']);

    await wrapper.find('button.grin').trigger('click');
    await wrapper.find('.emoji-choice[title=":rock_climbing:"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Great:sunglasses::rock_climbing: day']);
    wrapper.unmount();
  });

  describe('a full address of a document of the site', () => {
    const ADDRESS = 'https://www.camptocamp.org/summits/12/fr/x';
    const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
    const link = { document_id: 12, link: 'waypoints/12', document_type: 'w', title: 'Granier', title_prefix: null };

    beforeEach(() => api.getDocumentLink.mockReset());

    const paste = async (wrapper: ReturnType<typeof mountEditor>, text: string) => {
      const event = new Event('paste', { cancelable: true }) as ClipboardEvent;
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
      wrapper.find('textarea').element.dispatchEvent(event);
      await flushPromises();
      return event;
    };

    it('pasted, is written [[type/id|title]] once the API gives the document', async () => {
      api.getDocumentLink.mockReturnValue(answer(link));
      const wrapper = mountEditor('See  then');
      wrapper.find('textarea').element.setSelectionRange(4, 4);
      const event = await paste(wrapper, ADDRESS);

      expect(event.defaultPrevented).toBe(true);
      expect(api.getDocumentLink).toHaveBeenCalledWith(12, 'fr');
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['See [[waypoints/12|Granier]] then']);
      wrapper.unmount();
    });

    it('is left as written when it changed meanwhile', async () => {
      let resolve: (value: unknown) => void = () => {};
      api.getDocumentLink.mockReturnValue(new ApiData(new Promise((r) => (resolve = r)) as never));
      const wrapper = mountEditor('');
      await paste(wrapper, ADDRESS);
      const textarea = wrapper.find('textarea').element;
      textarea.value = 'edited';
      resolve({ data: link });
      await flushPromises();
      expect(textarea.value).toBe('edited');
      wrapper.unmount();
    });

    it('is left as written when the API fails', async () => {
      // a plain function, not a spy: a spy settles the ApiData it returns (a thenable), rejected
      const spy = api.getDocumentLink;
      let asked = 0;
      api.getDocumentLink = (() => {
        asked++;
        const refused = Promise.reject(new Error('404'));
        refused.catch(() => undefined);
        return new ApiData(refused as never);
      }) as never;
      const wrapper = mountEditor('');
      await paste(wrapper, ADDRESS);
      expect(asked).toBe(1);
      expect(wrapper.find('textarea').element.value).toBe(ADDRESS);
      wrapper.unmount();
      api.getDocumentLink = spy;
    });

    it('is left to the browser in the parentheses of a [label](...)', async () => {
      const wrapper = mountEditor('[the summit](');
      wrapper.find('textarea').element.setSelectionRange(13, 13);
      const event = await paste(wrapper, ADDRESS);
      expect(event.defaultPrevented).toBe(false);
      expect(api.getDocumentLink).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('is not touched when not a page of a document', async () => {
      const wrapper = mountEditor('');
      const event = await paste(wrapper, 'https://www.camptocamp.org/routes?bbox=1,2,3,4');
      expect(event.defaultPrevented).toBe(false);
      expect(api.getDocumentLink).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('written by the link window before the API gave its document, becomes [[type/id|text]] when it does', async () => {
      api.getDocumentLink.mockReturnValue(answer(link));
      const wrapper = mountEditor('');
      const { insertLink } = wrapper.vm as unknown as {
        insertLink: (written: string, pending: { address: object; label: string | null } | null) => void;
      };
      insertLink(`[the summit](${ADDRESS})`, { address: { documentId: 12, anchor: null }, label: 'the summit' });
      await flushPromises();
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['[[waypoints/12|the summit]]']);
      wrapper.unmount();
    });

    it('writes what the link window gives, in place of the selection, the cursor after it', async () => {
      const wrapper = mountEditor('Depuis le refuge, monter');
      const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
      textarea.setSelectionRange(10, 16);
      const { insertLink } = wrapper.vm as unknown as { insertLink: (written: string, pending: null) => void };
      insertLink('[[waypoints/104115|refuge]]', null);
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Depuis le [[waypoints/104115|refuge]], monter']);
      expect(textarea.selectionStart).toBe(37);
      expect(api.getDocumentLink).not.toHaveBeenCalled();
      wrapper.unmount();
    });
  });
});

describe('MarkdownEditor in full screen, with an on-screen keyboard', () => {
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 800, scale: 1 });
  const change = async (values: Partial<{ offsetTop: number; height: number; scale: number }>, event = 'resize') => {
    Object.assign(viewport, values);
    viewport.dispatchEvent(new Event(event));
    await flushPromises();
  };

  beforeEach(() => {
    Object.assign(viewport, { offsetTop: 0, height: 800, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fills the visible area, its text staying in place on the screen', async () => {
    const wrapper = mountEditor('Text');
    const { style } = wrapper.element as HTMLElement;
    const textarea = wrapper.find('textarea').element;
    expect(style.height).toBe('');

    await wrapper.find('.expand').trigger('click');
    expect([style.top, style.height]).toEqual(['0px', '800px']);

    await change({ height: 400 });
    expect([style.top, style.height]).toEqual(['0px', '400px']);

    await change({ offsetTop: 150 }, 'scroll');
    expect([style.top, style.height]).toEqual(['150px', '400px']);
    expect(textarea.scrollTop).toBe(150);

    // the keyboard closed
    await change({ offsetTop: 0, height: 800 });
    expect([style.top, style.height]).toEqual(['0px', '800px']);
    expect(textarea.scrollTop).toBe(0);

    await wrapper.find('.compress').trigger('click');
    await change({ height: 400 });
    expect([style.top, style.height]).toEqual(['', '']);
    wrapper.unmount();
  });

  it('stays at the end of the text when the keyboard closes', async () => {
    const wrapper = mountEditor('Text');
    await wrapper.find('.expand').trigger('click');
    await change({ offsetTop: 300, height: 400 });

    // a text of 2000px: as a browser does, the scroll is kept within what the height of the editor leaves
    const editor = wrapper.element as HTMLElement;
    let scroll = 1600;
    const clamp = (value: number) => Math.max(0, Math.min(value, 2000 - parseFloat(editor.style.height)));
    Object.defineProperty(wrapper.find('textarea').element, 'scrollTop', {
      get: () => (scroll = clamp(scroll)),
      set: (value: number) => (scroll = clamp(value)),
    });

    await change({ offsetTop: 0, height: 800 });
    expect(wrapper.find('textarea').element.scrollTop).toBe(1200);
    wrapper.unmount();
  });

  it('does not follow a zoom with the fingers', async () => {
    const wrapper = mountEditor('Text');
    await wrapper.find('.expand').trigger('click');
    await change({ offsetTop: 100, height: 300, scale: 2 });
    expect((wrapper.element as HTMLElement).style.height).toBe('800px');
    wrapper.unmount();
  });
});
