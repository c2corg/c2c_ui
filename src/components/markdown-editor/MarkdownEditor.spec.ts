import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, isProxy, nextTick, ref } from 'vue';

import MarkdownEditor from './MarkdownEditor.vue';

import { ApiData } from '@/js/apis/BaseApi';
import { LINK_SUGGESTIONS } from '@/js/composables/link-suggestions';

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

describe('MarkdownEditor, Missing links', () => {
  const TEXT = 'Depuis le refuge des Écrins, rejoindre le glacier.';
  const hut = {
    document_id: 104115,
    document_type: 'w',
    waypoint_type: 'hut',
    title: 'Refuge des Écrins',
    title_prefix: null,
    elevation: 3175,
    areas: [{ document_id: 14400, area_type: 'range', title: 'Écrins' }],
  };
  const suggestion = {
    field: 'description',
    start: 10,
    end: 27,
    matched: 'refuge des Écrins',
    mentions: [],
    target: hut,
  };

  const LinkHelperStub = defineComponent({
    name: 'LinkHelper',
    emits: ['insert', 'replace'],
    setup(_, { expose }) {
      expose({ show: vi.fn(), showChange: vi.fn() });
      return () => h('div');
    },
  });

  function mountWithSuggestions(
    options: { status?: string; list?: (typeof suggestion)[]; field?: string | null; provided?: boolean } = {}
  ) {
    const list = ref(options.list ?? [suggestion]);
    const provided = {
      status: ref(options.status ?? 'ready'),
      forField: (field: string) => list.value.filter((s) => s.field === field),
      drop: vi.fn((s: typeof suggestion) => (list.value = list.value.filter((x) => x !== s))),
      retry: vi.fn(),
    };
    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: TEXT,
        suggestionField: options.field === undefined ? 'description' : (options.field ?? undefined),
      },
      attachTo: document.body,
      global: {
        provide: options.provided === false ? {} : { [LINK_SUGGESTIONS as symbol]: provided },
        config: {
          globalProperties: {
            $gettext: (text: string, params?: Record<string, string>) =>
              text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
            $filters: { uppercaseFirstLetter: (text: string) => text },
            $language: { current: 'fr' },
            $documentUtils: {
              getDocumentType: () => 'waypoint',
              getDocumentTitle: (doc: { title: string; title_prefix?: string | null }) =>
                doc.title_prefix ? `${doc.title_prefix} : ${doc.title}` : doc.title,
            },
          } as never,
        },
        stubs: {
          EditorButton,
          LinkHelper: LinkHelperStub,
          Markdown: true,
          Thumbnail: true,
          IconActivity: true,
          IconWaypointType: true,
          IconDocument: true,
          FaIcon: true,
        },
        directives: { translate: {} },
      },
    });
    return { wrapper, provided, list };
  }

  const button = (wrapper: ReturnType<typeof mountWithSuggestions>['wrapper']) => wrapper.find('.missing-links-button');

  it('shows the count of the field in its button, only where suggestions are given', async () => {
    const { wrapper } = mountWithSuggestions();
    expect(button(wrapper).attributes('aria-label')).toBe('Missing links: 1');
    expect(button(wrapper).attributes('aria-expanded')).toBe('false');
    expect(button(wrapper).find('.count').text()).toBe('1');
    // not the link icon of the button next to it, which inserts a link
    expect(button(wrapper).find('fa-icon-stub').attributes('icon')).toBe('lightbulb');
    wrapper.unmount();

    for (const options of [{ provided: false }, { field: null }, { status: 'skipped' }]) {
      const other = mountWithSuggestions(options).wrapper;
      expect(button(other).exists()).toBe(false);
      other.unmount();
    }
  });

  it('lists the suggestions of the field, and links one in the text', async () => {
    const { wrapper, provided } = mountWithSuggestions();
    await button(wrapper).trigger('click');
    expect(button(wrapper).attributes('aria-expanded')).toBe('true');

    const row = wrapper.find('.suggestion');
    expect(row.find('.excerpt').text()).toBe('Depuis le refuge des Écrins, rejoindre le glacier.');
    expect(row.find('.excerpt strong').text()).toBe('refuge des Écrins');
    expect(row.find('.suggestion-target').text()).toContain('Refuge des Écrins');
    expect(row.find('.details').text()).toBe('3175 m · Écrins');

    await row.findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Depuis le [[waypoints/104115|refuge des Écrins]], rejoindre le glacier.',
    ]);
    expect(provided.drop).toHaveBeenCalledWith(suggestion);
    expect(wrapper.find('[aria-live]').text()).toBe('Linked to Refuge des Écrins. 0 left.');
    expect(wrapper.find('.missing-links .note').text()).toBe('No missing link found in this text.');
    wrapper.unmount();
  });

  it('shows the words in the text', async () => {
    const { wrapper } = mountWithSuggestions();
    await button(wrapper).trigger('click');
    await wrapper.find('.suggestion').findAll('button')[2]!.trigger('click');
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
    expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([10, 27]);
    expect(document.activeElement).toBe(textarea);
    wrapper.unmount();
  });

  it('changes a suggestion in the link dialog, and writes what it gives', async () => {
    const { wrapper, provided } = mountWithSuggestions();
    await button(wrapper).trigger('click');
    await wrapper.find('.suggestion').findAll('button')[1]!.trigger('click');
    const dialog = wrapper.getComponent(LinkHelperStub);
    expect((dialog.vm as unknown as { showChange: ReturnType<typeof vi.fn> }).showChange).toHaveBeenCalledWith(
      TEXT,
      suggestion
    );

    dialog.vm.$emit('replace', 4, 27, '[[waypoints/104115|le refuge des Écrins]]');
    await nextTick();
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Depu[[waypoints/104115|le refuge des Écrins]], rejoindre le glacier.',
    ]);
    expect(provided.drop).toHaveBeenCalledWith(suggestion);
    wrapper.unmount();
  });

  it('writes the change where the words went if the text changed while the dialog was open, else nothing', async () => {
    for (const [now, expected] of [
      ['Ah. ' + TEXT, 'Ah. Depu[[waypoints/104115|le refuge des Écrins]], rejoindre le glacier.'],
      [TEXT.replace('refuge', 'gîte'), undefined],
    ] as const) {
      const { wrapper, provided } = mountWithSuggestions();
      await button(wrapper).trigger('click');
      await wrapper.find('.suggestion').findAll('button')[1]!.trigger('click');
      // a pasted address became a link meanwhile
      (wrapper.get('textarea').element as HTMLTextAreaElement).value = now;
      wrapper.getComponent(LinkHelperStub).vm.$emit('replace', 4, 27, '[[waypoints/104115|le refuge des Écrins]]');
      await flushPromises();
      const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
      expect(textarea.value).toBe(expected ?? now);
      expect(wrapper.find('[aria-live]').text()).toBe(expected ? 'Link written.' : '');
      // the suggestion stays in the list when nothing is written
      expect(provided.drop).toHaveBeenCalledTimes(expected ? 1 : 0);
      wrapper.unmount();
    }
  });

  it('writes the change between two pasted addresses that became links while the dialog was open', async () => {
    const ADDRESS = 'https://www.camptocamp.org/summits/12/fr/x';
    const LINK = '[[waypoints/12|Granier]]';
    const resolves: ((value: unknown) => void)[] = [];
    api.getDocumentLink.mockReset();
    api.getDocumentLink.mockImplementation(
      () => new ApiData(new Promise((resolve) => resolves.push(resolve)) as never)
    );
    const { wrapper, provided, list } = mountWithSuggestions();
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
    for (const at of [0, ADDRESS.length + TEXT.length]) {
      textarea.setSelectionRange(at, at);
      const event = new Event('paste', { cancelable: true }) as ClipboardEvent;
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => ADDRESS } });
      textarea.dispatchEvent(event);
    }
    expect(textarea.value).toBe(ADDRESS + TEXT + ADDRESS);
    const shifted = { ...suggestion, start: suggestion.start + ADDRESS.length, end: suggestion.end + ADDRESS.length };
    list.value = [shifted];
    await button(wrapper).trigger('click');
    await wrapper.find('.suggestion').findAll('button')[1]!.trigger('click');

    const data = { document_id: 12, link: 'waypoints/12', document_type: 'w', title: 'Granier', title_prefix: null };
    // the one after the words first: the other one is still where it was pasted
    resolves[1]!({ data });
    await flushPromises();
    resolves[0]!({ data });
    await flushPromises();
    expect(textarea.value).toBe(LINK + TEXT + LINK);
    wrapper
      .getComponent(LinkHelperStub)
      .vm.$emit('replace', ADDRESS.length + 4, ADDRESS.length + 27, '[[waypoints/104115|le refuge des Écrins]]');
    await flushPromises();

    expect(textarea.value).toBe(LINK + 'Depu[[waypoints/104115|le refuge des Écrins]], rejoindre le glacier.' + LINK);
    // the suggestion where it went, not where it was when the dialog opened
    expect(provided.drop).toHaveBeenCalledWith(
      expect.objectContaining({ start: suggestion.start + LINK.length, end: suggestion.end + LINK.length })
    );
    wrapper.unmount();
  });

  it('writes nothing for words no more in the text', async () => {
    const moved = { ...suggestion, start: 0, end: 17 };
    const { wrapper, provided } = mountWithSuggestions({ list: [moved] });
    await button(wrapper).trigger('click');
    await wrapper.find('.suggestion').findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(provided.drop).toHaveBeenCalledWith(moved);
    wrapper.unmount();
  });

  it('says when the suggestions are unavailable, and asks again', async () => {
    const { wrapper, provided } = mountWithSuggestions({ status: 'error', list: [] });
    expect(button(wrapper).attributes('aria-label')).toBe('Missing links: unavailable');
    await button(wrapper).trigger('click');
    await wrapper.find('.missing-links .note button').trigger('click');
    expect(provided.retry).toHaveBeenCalled();
    wrapper.unmount();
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
