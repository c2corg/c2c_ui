import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, isProxy, nextTick, ref } from 'vue';

import MarkdownEditor from './MarkdownEditor.vue';

import { ApiData } from '@/js/apis/BaseApi';
import { LINK_SUGGESTIONS } from '@/js/composables/link-suggestions';
import cooker from '@/js/cooker';

const api = vi.hoisted(() => ({ getDocumentLink: vi.fn(), search: vi.fn(), outing: { getAll: vi.fn() } }));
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

  it('covers the text while its preview loads', async () => {
    vi.spyOn(cooker, 'cook').mockReturnValue(new ApiData(new Promise<never>(() => {})) as never);
    const wrapper = mountEditor('Text');

    await wrapper.find('button.eye').trigger('click');

    expect(wrapper.find('.preview loading-animation').exists()).toBe(true);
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
    options: {
      status?: string;
      list?: (typeof suggestion)[];
      field?: string | null;
      provided?: boolean;
      underlines?: boolean;
      text?: string | null;
    } = {}
  ) {
    const list = ref(options.list ?? [suggestion]);
    const provided = {
      status: ref(options.status ?? 'ready'),
      forField: (field: string) => list.value.filter((s) => s.field === field),
      drop: vi.fn((s: typeof suggestion) => (list.value = list.value.filter((x) => x !== s))),
      retry: vi.fn(),
      underlines: ref(options.underlines ?? true),
      setUnderlines: vi.fn(),
    };
    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: (options.text === undefined ? TEXT : options.text) as string,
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
          RouterLink: RouterLinkStub,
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

  it('lists each mention of a document, and leaves the others once one is linked', async () => {
    const text = 'Depuis le refuge des Écrins, revenir au refuge des Écrins.';
    const start = text.lastIndexOf('refuge');
    const again = { ...suggestion, start, end: start + suggestion.matched.length };
    const { wrapper, provided } = mountWithSuggestions({ text, list: [suggestion, again] });
    await button(wrapper).trigger('click');
    expect(wrapper.findAll('.suggestion')).toHaveLength(2);

    await wrapper.findAll('.suggestion')[1]!.findAll('button')[0]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Depuis le refuge des Écrins, revenir au [[waypoints/104115|refuge des Écrins]].',
    ]);
    expect(provided.drop).toHaveBeenCalledWith(again);
    expect(wrapper.findAll('.suggestion')).toHaveLength(1);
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

  it('opens the proposed document of a row in a new tab', async () => {
    const { wrapper } = mountWithSuggestions();
    await button(wrapper).trigger('click');
    const link = wrapper.get('.suggestion').getComponent(RouterLinkStub);
    expect(link.props('to')).toEqual({ name: 'waypoint', params: { id: 104115 } });
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('aria-label')).toBe('Open in a new tab');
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

  const clickAt = async (wrapper: ReturnType<typeof mountWithSuggestions>['wrapper'], position: number) => {
    const textarea = wrapper.get('textarea');
    (textarea.element as HTMLTextAreaElement).setSelectionRange(position, position);
    await textarea.trigger('click');
    await nextTick();
  };

  it('underlines the names to link over the text, hidden from the screen readers', async () => {
    const { wrapper } = mountWithSuggestions();
    const overlay = wrapper.get('.link-underlines');
    expect(overlay.attributes('aria-hidden')).toBe('true');
    expect(overlay.text()).toBe(TEXT);
    expect(overlay.find('mark').text()).toBe('refuge des Écrins');
    wrapper.unmount();

    // turned off by the user, or in the preview
    const off = mountWithSuggestions({ underlines: false }).wrapper;
    expect(off.find('.link-underlines').exists()).toBe(false);
    off.unmount();
  });

  it('follows the text typed', async () => {
    const { wrapper } = mountWithSuggestions();
    const textarea = wrapper.get('textarea');
    (textarea.element as HTMLTextAreaElement).value = TEXT.replace('Écrins', 'Ecrins');
    await textarea.trigger('input');
    // the words changed: no underline until the next answer
    expect(wrapper.find('.link-underlines mark').exists()).toBe(false);
    wrapper.unmount();
  });

  it('opens the card of underlined words clicked, and links them', async () => {
    const { wrapper, provided } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    const card = wrapper.get('.link-card');
    expect(card.attributes('role')).toBe('dialog');
    expect(card.text()).toContain('Refuge des Écrins');
    expect(card.find('.written').text()).toBe('[[waypoints/104115|refuge des Écrins]]');
    expect(wrapper.find('.link-underlines mark').classes()).toContain('is-current');
    // the focus stays in the text: typing goes on
    expect(document.activeElement).not.toBe(card.find('button').element);

    await card.find('button.is-primary').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Depuis le [[waypoints/104115|refuge des Écrins]], rejoindre le glacier.',
    ]);
    expect(provided.drop).toHaveBeenCalledWith(suggestion);
    expect(wrapper.find('.link-card').exists()).toBe(false);
    wrapper.unmount();
  });

  it('opens the proposed document in a new tab, the card and the text staying as they are', async () => {
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    const link = wrapper.get('.link-card').getComponent(RouterLinkStub);
    expect(link.props('to')).toEqual({ name: 'waypoint', params: { id: 104115 } });
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('aria-label')).toBe('Open in a new tab');

    await link.trigger('click');
    expect(wrapper.find('.link-card').exists()).toBe(true);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });

  it('keeps the card on its mention when the text moves, not on another one of the same name', async () => {
    // a second mention, 30 characters after the first
    const second = { ...suggestion, start: suggestion.start + 30, end: suggestion.end + 30 };
    const { wrapper, list } = mountWithSuggestions();
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
    const type = (value: string) => {
      textarea.value = value;
      textarea.dispatchEvent(new Event('input'));
    };
    const text = textarea.value.slice(0, suggestion.end) + ', ensuite le ' + suggestion.matched + '.';
    type(text);
    list.value = [suggestion, second];
    await nextTick();
    expect(text.slice(second.start, second.end)).toBe(suggestion.matched);
    await clickAt(wrapper, second.start + 2);

    // 25 characters before (an address pasted becomes a link): the first mention is now nearer to where the second was
    const added = 'x'.repeat(25);
    const shift = (s: typeof suggestion) => ({ ...s, start: s.start + added.length, end: s.end + added.length });
    type(added + text);
    list.value = [shift(suggestion), shift(second)];
    await nextTick();
    expect(wrapper.findAll('.link-underlines mark').map((mark) => mark.classes().includes('is-current'))).toEqual([
      false,
      true,
    ]);

    // its mention gone: no card, though the other one is still there
    type(added + text.slice(0, second.start) + 'refuge.');
    list.value = [shift(suggestion)];
    await nextTick();
    expect(wrapper.find('.link-card').exists()).toBe(false);
    wrapper.unmount();
  });

  it('closes the card on a click elsewhere or a key typed, and opens none when the underlines are off', async () => {
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    await clickAt(wrapper, 2);
    expect(wrapper.find('.link-card').exists()).toBe(false);

    await clickAt(wrapper, 15);
    await wrapper.get('textarea').trigger('keydown', { key: 'a' });
    expect(wrapper.find('.link-card').exists()).toBe(false);
    wrapper.unmount();

    const off = mountWithSuggestions({ underlines: false }).wrapper;
    await clickAt(off, 15);
    expect(off.find('.link-card').exists()).toBe(false);
    off.unmount();
  });

  it('closes the card on a pointer outside its editor, not on the card itself', async () => {
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    wrapper.get('.link-card button').element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await nextTick();
    expect(wrapper.find('.link-card').exists()).toBe(true);

    const other = document.createElement('input');
    document.body.appendChild(other);
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await nextTick();
    expect(wrapper.find('.link-card').exists()).toBe(false);
    other.remove();
    wrapper.unmount();
  });

  it('closes the card when the underlines go (preview, setting), and Alt+Enter opens none then', async () => {
    const { wrapper, provided } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    provided.underlines.value = false;
    await nextTick();
    expect(wrapper.find('.link-card').exists()).toBe(false);

    const textarea = wrapper.get('textarea');
    (textarea.element as HTMLTextAreaElement).setSelectionRange(12, 12);
    await textarea.trigger('keydown', { key: 'Enter', altKey: true });
    await nextTick();
    expect(wrapper.find('.link-card').exists()).toBe(false);
    wrapper.unmount();
  });

  it('shows in the card the document of a new answer for the same words', async () => {
    const { wrapper, list } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    const other = { ...hut, document_id: 38093, title: 'Refuge du Glacier Blanc' };
    list.value = [{ ...suggestion, target: other }];
    await nextTick();
    expect(wrapper.get('.link-card .written').text()).toBe('[[waypoints/38093|refuge des Écrins]]');
    wrapper.unmount();
  });

  it('on a phone, puts the bar right above the keyboard, from the top of the visual viewport', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 30, width: 390 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    vi.stubGlobal('innerHeight', 800);
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    await nextTick();
    const bar = wrapper.get('.link-card');
    expect(bar.classes()).toContain('is-bar');
    expect(bar.attributes('style')).toContain('top: 430px');
    expect(bar.attributes('style')).toContain('translateY(-100%)');

    // a browser which shrinks the page above the keyboard: the text focused tells it
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;
    textarea.focus();
    vi.stubGlobal('innerHeight', 500);
    Object.assign(viewport, { height: 500, offsetTop: 0 });
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(bar.attributes('style')).toContain('top: 500px');

    // the keyboard closed: above the bottom bar of the app (the CSS)
    textarea.blur();
    vi.stubGlobal('innerHeight', 800);
    Object.assign(viewport, { height: 800, offsetTop: 0 });
    viewport.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(bar.attributes('style') ?? '').not.toContain('top:');
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  // the sizes given by Chrome 159 on Android, the address bar (56px) hidden before the tap
  it('on a phone, keeps the bar above the keyboard when the address bar comes back with it', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 842, offsetTop: 0, width: 411, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    vi.stubGlobal('innerHeight', 841);
    const pageHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(785);
    const { wrapper } = mountWithSuggestions();
    await wrapper.find('.expand').trigger('click');
    (wrapper.get('textarea').element as HTMLTextAreaElement).focus();
    await clickAt(wrapper, 15);
    const bar = wrapper.get('.link-card');
    expect(bar.attributes('style')).toContain('top: 842px');

    // 490px said visible, 434px really
    pageHeight.mockReturnValue(841);
    Object.assign(viewport, { height: 490, offsetTop: 28 });
    viewport.dispatchEvent(new Event('resize'));
    await flushPromises();
    expect(bar.attributes('style')).toContain('top: 462px');
    expect((wrapper.element as HTMLElement).style.height).toBe('434px');

    // closed and opened again, the address bar shown: the right sizes
    pageHeight.mockReturnValue(785);
    vi.stubGlobal('innerHeight', 785);
    for (const height of [786, 434]) {
      Object.assign(viewport, { height, offsetTop: 0 });
      viewport.dispatchEvent(new Event('resize'));
      await flushPromises();
      expect(bar.attributes('style')).toContain(`top: ${height}px`);
      expect((wrapper.element as HTMLElement).style.height).toBe(`${height}px`);
    }
    wrapper.unmount();
    pageHeight.mockRestore();
    vi.unstubAllGlobals();
  });

  it('on a phone, a tap on the bar out of its buttons keeps the focus (and the keyboard) in the text', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    const tap = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    wrapper.get('.link-card').element.dispatchEvent(tap);
    expect(tap.defaultPrevented).toBe(true);
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  describe('the names to link, on a touch screen', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: coarse'), media: query }));
      // the underlined words
      vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
        { left: 100, right: 200, top: 50, bottom: 70 },
      ] as unknown as DOMRectList);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    // true when left to the browser: it focuses the text (its keyboard opens) and clicks
    async function touch(wrapper: ReturnType<typeof mountWithSuggestions>['wrapper'], x: number, y: number, moved = 0) {
      const area = wrapper.get('textarea').element;
      const event = (type: string, name: string, clientY: number) =>
        Object.assign(new Event(type, { bubbles: true, cancelable: true }), { [name]: [{ clientX: x, clientY }] });
      area.dispatchEvent(event('touchstart', 'touches', y));
      const left = area.dispatchEvent(event('touchend', 'changedTouches', y + moved));
      await nextTick();
      return left;
    }

    it('open their bar on a tap and are linked, the keyboard staying closed', async () => {
      const { wrapper } = mountWithSuggestions();
      const area = wrapper.get('textarea').element as HTMLTextAreaElement;
      const focused = vi.spyOn(area, 'focus');
      expect(await touch(wrapper, 150, 60)).toBe(false);
      expect(wrapper.get('.link-card').classes()).toContain('is-bar');

      await wrapper.get('.link-card button.is-primary').trigger('click');
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
        'Depuis le [[waypoints/104115|refuge des Écrins]], rejoindre le glacier.',
      ]);
      expect(focused).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(area);
      wrapper.unmount();
    });

    it('are changed in the link dialog, the keyboard staying closed', async () => {
      const { wrapper } = mountWithSuggestions();
      await touch(wrapper, 150, 60);
      await wrapper.get('.link-card').findAll('button')[1]!.trigger('click');
      wrapper.getComponent(LinkHelperStub).vm.$emit('replace', 10, 27, '[[waypoints/1|refuge]]');
      await nextTick();
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
        'Depuis le [[waypoints/1|refuge]], rejoindre le glacier.',
      ]);
      expect(document.activeElement).not.toBe(wrapper.get('textarea').element);
      wrapper.unmount();
    });

    it.each([
      ['on a touch screen, the keyboard staying closed', 'coarse', false],
      ['with a mouse, the focus going back to the text', 'fine', true],
    ])('are linked and changed from the panel %s', async (_, pointer, focused) => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes(`pointer: ${pointer}`),
        media: query,
      }));
      for (const action of ['link', 'change']) {
        const { wrapper } = mountWithSuggestions();
        const area = wrapper.get('textarea').element as HTMLTextAreaElement;
        await button(wrapper).trigger('click');
        await wrapper.findAll('.suggestion button')[action === 'link' ? 0 : 1]!.trigger('click');
        if (action === 'change') {
          wrapper.getComponent(LinkHelperStub).vm.$emit('replace', 10, 27, '[[waypoints/104115|refuge des Écrins]]');
          await nextTick();
        }
        expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
          'Depuis le [[waypoints/104115|refuge des Écrins]], rejoindre le glacier.',
        ]);
        expect(document.activeElement === area).toBe(focused);
        wrapper.unmount();
      }
    });

    it('close on a tap a keyboard already open', async () => {
      const { wrapper } = mountWithSuggestions();
      const area = wrapper.get('textarea').element as HTMLTextAreaElement;
      area.focus();
      await touch(wrapper, 150, 60);
      expect(document.activeElement).not.toBe(area);
      expect(wrapper.find('.link-card').exists()).toBe(true);
      wrapper.unmount();
    });

    it('are edited on a second tap, their bar closed', async () => {
      const { wrapper } = mountWithSuggestions();
      await touch(wrapper, 150, 60);
      expect(await touch(wrapper, 150, 60)).toBe(true);
      await clickAt(wrapper, 15);
      expect(wrapper.find('.link-card').exists()).toBe(false);
      wrapper.unmount();
    });

    it('leave a tap elsewhere and a scroll to the browser', async () => {
      const { wrapper } = mountWithSuggestions();
      expect(await touch(wrapper, 20, 60)).toBe(true);
      expect(await touch(wrapper, 150, 60, 40)).toBe(true);
      expect(wrapper.find('.link-card').exists()).toBe(false);
      wrapper.unmount();
    });
  });

  it('uses the bar of a phone on a touch screen in landscape too', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: coarse'), media: query }));
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    expect(wrapper.get('.link-card').classes()).toContain('is-bar');
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('opens the card with Alt+Enter, its Link button focused, and Esc goes back to the text', async () => {
    const { wrapper } = mountWithSuggestions();
    const textarea = wrapper.get('textarea');
    (textarea.element as HTMLTextAreaElement).setSelectionRange(12, 12);
    await textarea.trigger('keydown', { key: 'Enter', altKey: true });
    await nextTick();
    const card = wrapper.get('.link-card');
    expect(document.activeElement).toBe(card.find('button.is-primary').element);

    await card.trigger('keydown', { key: 'Escape' });
    expect(wrapper.find('.link-card').exists()).toBe(false);
    expect(document.activeElement).toBe(textarea.element);
    expect((textarea.element as HTMLTextAreaElement).selectionStart).toBe(27);
    wrapper.unmount();
  });

  it('changes the words of the card in the link dialog', async () => {
    const { wrapper } = mountWithSuggestions();
    await clickAt(wrapper, 15);
    await wrapper.get('.link-card').findAll('button')[1]!.trigger('click');
    const dialog = wrapper.getComponent(LinkHelperStub);
    expect((dialog.vm as unknown as { showChange: ReturnType<typeof vi.fn> }).showChange).toHaveBeenCalledWith(
      TEXT,
      suggestion
    );
    wrapper.unmount();
  });

  it('shows a field without text, null in the API', () => {
    const { wrapper } = mountWithSuggestions({ list: [], text: null });
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('');
    wrapper.unmount();
  });

  it('links and changes from the card in a text stored with \\r\\n', async () => {
    // the positions are those of the text of the textarea
    const shown = `Accès\n\n${TEXT}`;
    const moved = { ...suggestion, start: suggestion.start + 7, end: suggestion.end + 7 };
    for (const action of ['link', 'change'] as const) {
      const { wrapper } = mountWithSuggestions({ list: [moved], text: shown.replaceAll('\n', '\r\n') });
      await nextTick();
      expect(wrapper.get('.link-underlines mark').text()).toBe(suggestion.matched);
      await clickAt(wrapper, moved.start + 2);
      await wrapper.get('.link-card').findAll('button')[action === 'link' ? 0 : 1]!.trigger('click');
      if (action === 'link') {
        expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toContain(`|${suggestion.matched}]]`);
      } else {
        const dialog = wrapper.getComponent(LinkHelperStub).vm as unknown as { showChange: ReturnType<typeof vi.fn> };
        expect(dialog.showChange).toHaveBeenCalledWith(shown, moved);
      }
      wrapper.unmount();
    }
  });

  it('saves the switch of the underlines as a preference of the user', async () => {
    const { wrapper, provided } = mountWithSuggestions();
    await button(wrapper).trigger('click');
    await wrapper.get('.underline-switch input').setValue(false);
    expect(provided.setUnderlines).toHaveBeenCalledWith(false);
    wrapper.unmount();
  });
});

describe('MarkdownEditor, [[ autocomplete', () => {
  const hut = { document_id: 37614, type: 'w', waypoint_type: 'hut', elevation: 3613, title: 'Refuge des Cosmiques' };
  const summit = { document_id: 37323, type: 'w', waypoint_type: 'summit', elevation: 3842, title: 'Aiguille du Midi' };
  const route = { document_id: 53872, type: 'r', title: 'Éperon des Cosmiques', title_prefix: 'Aiguille du Midi' };

  function mountAutocomplete(options: { text?: string; edited?: { lang: string; type: string; id: number } } = {}) {
    const provided = {
      status: ref('skipped'),
      forField: () => [],
      drop: vi.fn(),
      retry: vi.fn(),
      underlines: ref(true),
      setUnderlines: vi.fn(),
      edited: ref(options.edited ?? { lang: 'it', type: 'r', id: 53872 }),
    };
    return mount(MarkdownEditor, {
      props: { modelValue: options.text ?? '', documents: [hut, summit, route], suggestionField: 'description' },
      attachTo: document.body,
      global: {
        provide: { [LINK_SUGGESTIONS as symbol]: provided },
        config: {
          globalProperties: {
            $gettext: (text: string, params?: Record<string, string>) =>
              text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
            $ngettext: (one: string, many: string, n: number) => (n === 1 ? one : many).replace('%{n}', String(n)),
            $filters: { uppercaseFirstLetter: (text: string) => text },
            $user: { id: 286 },
            $language: { current: 'fr' },
            $documentUtils: {
              getDocumentType: (letter: string) => ({ w: 'waypoint', r: 'route', o: 'outing' })[letter],
              getDocumentTitle: (doc: { title: string; title_prefix?: string | null }) =>
                doc.title_prefix ? `${doc.title_prefix} : ${doc.title}` : doc.title,
            },
          } as never,
        },
        stubs: {
          EditorButton,
          LinkHelper: true,
          Markdown: true,
          Thumbnail: true,
          IconActivity: true,
          IconWaypointType: true,
          IconDocument: true,
        },
        directives: { translate: {} },
      },
    });
  }

  type Wrapper = ReturnType<typeof mountAutocomplete>;
  const area = (wrapper: Wrapper) => wrapper.get('textarea').element as HTMLTextAreaElement;

  // typed: the text, the caret at its end (or at `caret`), then the input event
  async function type(wrapper: Wrapper, text: string, caret = text.length) {
    const textarea = area(wrapper);
    textarea.focus();
    textarea.value = text;
    textarea.setSelectionRange(caret, caret);
    await wrapper.get('textarea').trigger('input');
    await nextTick();
  }

  const key = (wrapper: Wrapper, key: string, options: Record<string, unknown> = {}) =>
    wrapper.get('textarea').trigger('keydown', { key, ...options });

  beforeEach(() => {
    api.search.mockReset();
    api.search.mockResolvedValue({ data: { waypoints: { documents: [] }, routes: { documents: [] } } });
    api.outing.getAll.mockReset();
    api.outing.getAll.mockResolvedValue({ data: { documents: [], total: 0 } });
  });

  it('opens on [[ with the associated documents, the edited one left out, tied to the text for screen readers', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Retour par le [[');
    const listbox = wrapper.get('[role="listbox"]');
    const options = listbox.findAll('[role="option"]');
    expect(options.map((o) => o.find('strong').text())).toEqual(['Refuge des Cosmiques', 'Aiguille du Midi']);
    expect(options[0]!.text()).toContain('hut · 3613 m');
    const textarea = wrapper.get('textarea');
    expect(textarea.attributes('aria-autocomplete')).toBe('list');
    expect(textarea.attributes('aria-controls')).toBe(listbox.attributes('id'));
    expect(textarea.attributes('aria-activedescendant')).toBe(options[0]!.attributes('id'));
    expect(options[0]!.attributes('aria-selected')).toBe('true');
    wrapper.unmount();
  });

  it('writes the link of the option chosen with the arrows, in place of the [[ and the words typed', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Retour par le [[aig puis');
    // the caret after the words
    await type(wrapper, 'Retour par le [[aig puis', 19);
    await key(wrapper, 'ArrowDown');
    await key(wrapper, 'ArrowUp');
    await key(wrapper, 'Enter');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Retour par le [[waypoints/37323|Aiguille du Midi]] puis',
    ]);
    // the title selected, to correct it
    expect([area(wrapper).selectionStart, area(wrapper).selectionEnd]).toEqual([32, 48]);
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await nextTick();
    expect(wrapper.find('[aria-live]').text()).toBe('Linked to Aiguille du Midi.');
    wrapper.unmount();
  });

  // Tab in the text: whether it was handled (else it leaves the field)
  function tab(wrapper: Wrapper, options: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true, ...options });
    area(wrapper).dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('goes after the ]] on Tab, once the title of the link is corrected or not', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[midi puis', 11);
    // picked with Tab too
    expect(tab(wrapper)).toBe(true);
    expect([area(wrapper).selectionStart, area(wrapper).selectionEnd]).toEqual([23, 39]);
    await type(wrapper, 'Voir [[waypoints/37323|le Midi]] puis', 30);
    expect(tab(wrapper, { shiftKey: true })).toBe(false);
    expect(tab(wrapper)).toBe(true);
    expect([area(wrapper).selectionStart, area(wrapper).selectionEnd]).toEqual([32, 32]);
    expect(area(wrapper).value).toBe('Voir [[waypoints/37323|le Midi]] puis');
    // the next one leaves the text
    expect(tab(wrapper)).toBe(false);
    wrapper.unmount();
  });

  it('leaves Tab alone in the title of a link once the caret or the focus left it', async () => {
    const wrapper = mountAutocomplete({ text: '[[waypoints/37323|Aiguille du Midi]]' });
    area(wrapper).focus();
    area(wrapper).setSelectionRange(20, 20);
    expect(tab(wrapper)).toBe(false);

    await type(wrapper, '[[midi');
    await key(wrapper, 'Enter');
    area(wrapper).setSelectionRange(2, 2);
    await wrapper.get('textarea').trigger('click');
    area(wrapper).setSelectionRange(20, 20);
    expect(tab(wrapper)).toBe(false);

    await type(wrapper, '[[midi');
    await key(wrapper, 'Enter');
    area(wrapper).blur();
    area(wrapper).focus();
    area(wrapper).setSelectionRange(20, 20);
    expect(tab(wrapper)).toBe(false);
    wrapper.unmount();
  });

  it('puts the caret after the link on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    const wrapper = mountAutocomplete();
    await type(wrapper, '[[midi');
    await wrapper.get('[role="option"]').trigger('click');
    expect([area(wrapper).selectionStart, area(wrapper).selectionEnd]).toEqual([36, 36]);
    expect(tab(wrapper)).toBe(false);
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('writes the title of a route without its prefix when the words typed are all in it', async () => {
    for (const [typed, label] of [
      ['eperon', 'Éperon des Cosmiques'],
      ['midi eperon', 'Aiguille du Midi : Éperon des Cosmiques'],
    ]) {
      const wrapper = mountAutocomplete({ edited: { lang: 'fr', type: 'r', id: 1 } });
      await type(wrapper, `[[${typed}`);
      await key(wrapper, 'Enter');
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([`[[routes/53872|${label}]]`]);
      wrapper.unmount();
    }
  });

  it('replaces a ]] already after the words, and links with a tap on an option', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[ref]]', 10);
    await wrapper.get('[role="option"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Voir [[waypoints/37614|Refuge des Cosmiques]]']);
    wrapper.unmount();
  });

  it('searches the site in the language edited: waypoints and routes, and for an outing those of the user', async () => {
    vi.useFakeTimers();
    const wrapper = mountAutocomplete();
    await type(wrapper, '[[pointe lach');
    await vi.advanceTimersByTimeAsync(400);
    expect(api.search).toHaveBeenCalledWith({ q: 'pointe lach', t: 'w,r', limit: 7, l: 'it', pl: 'it' });
    expect(api.outing.getAll).not.toHaveBeenCalled();
    wrapper.unmount();

    const outing = mountAutocomplete({ edited: { lang: 'de', type: 'o', id: 1 } });
    await type(outing, '[[pointe lach');
    await vi.advanceTimersByTimeAsync(400);
    expect(api.search).toHaveBeenLastCalledWith({ q: 'pointe lach', t: 'w,r', limit: 7, l: 'de', pl: 'de' });
    expect(api.outing.getAll).toHaveBeenCalledWith({ q: 'pointe lach', u: 286, limit: 7, pl: 'de' });
    outing.unmount();
    vi.useRealTimers();
  });

  it('closes on Esc, without leaving the full screen, and opens again on Ctrl+Space only', async () => {
    const wrapper = mountAutocomplete();
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    await type(wrapper, 'Voir [[ref');
    await key(wrapper, 'Escape');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    expect(outside).not.toHaveBeenCalled();
    await type(wrapper, 'Voir [[refu');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await key(wrapper, ' ', { ctrlKey: true });
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
    document.removeEventListener('keydown', outside);
    wrapper.unmount();
  });

  it('closes when the caret leaves the [[, a ] is typed, or the text loses the focus', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[ref');
    area(wrapper).setSelectionRange(2, 2);
    await wrapper.get('textarea').trigger('click');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);

    await type(wrapper, 'Voir [[ref');
    await type(wrapper, 'Voir [[ref]');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);

    await type(wrapper, 'Voir [[ref]] [[');
    await wrapper.get('textarea').trigger('blur');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('lets Enter write a newline when there is nothing to pick', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[xyz');
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    area(wrapper).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    wrapper.unmount();
  });

  it('leaves the Enter of an input method composing a word to it', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[');
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, cancelable: true });
    area(wrapper).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('closes when Up moves the caret out of the [[, the list having no option', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Ligne\nVoir [[xyz');
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
    await key(wrapper, 'ArrowUp');
    area(wrapper).setSelectionRange(2, 2);
    await wrapper.get('textarea').trigger('keyup', { key: 'ArrowUp' });
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('writes the link where the [[ is now, the text having changed without typing', async () => {
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Une adresse longue. Voir [[ref');
    // the parent gives a shorter text before it (a pasted address made a link), the caret kept after the words
    await wrapper.setProps({ modelValue: 'Un lien. Voir [[ref' });
    area(wrapper).setSelectionRange(19, 19);
    await wrapper.get('[role="option"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([
      'Un lien. Voir [[waypoints/37614|Refuge des Cosmiques]]',
    ]);
    wrapper.unmount();
  });

  // words of the text selected, then Ctrl+Space
  async function openOnSelection(wrapper: Wrapper, words: string) {
    const textarea = area(wrapper);
    textarea.focus();
    const start = textarea.value.indexOf(words);
    textarea.setSelectionRange(start, start + words.length);
    await key(wrapper, ' ', { ctrlKey: true });
    await nextTick();
  }
  const search = (wrapper: Wrapper) => wrapper.get('.wikilink-list input');

  it('on selected words, Ctrl+Space searches them, then what is typed, and links them as they are', async () => {
    const wrapper = mountAutocomplete({ text: 'Dormir au refuge ce soir' });
    await openOnSelection(wrapper, 'refuge ');
    const input = search(wrapper).element as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('refuge');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 6]);
    expect(search(wrapper).attributes('aria-activedescendant')).toBe(wrapper.get('[role="option"]').attributes('id'));
    expect(wrapper.get('mark.is-linked').text()).toBe('refuge');

    await search(wrapper).setValue('midi');
    expect(area(wrapper).value).toBe('Dormir au refuge ce soir');
    expect(wrapper.findAll('[role="option"] strong').map((o) => o.text())).toEqual(['Aiguille du Midi']);
    await search(wrapper).trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Dormir au [[waypoints/37323|refuge]] ce soir']);
    expect(document.activeElement).toBe(area(wrapper));
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);
    wrapper.unmount();
  });

  it('gives the text and its selection back on Esc', async () => {
    const wrapper = mountAutocomplete({ text: 'Dormir au refuge ce soir' });
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    await openOnSelection(wrapper, 'refuge');
    outside.mockClear();
    await search(wrapper).trigger('keydown', { key: 'Escape' });
    expect(outside).not.toHaveBeenCalled();
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);
    expect(document.activeElement).toBe(area(wrapper));
    expect([area(wrapper).selectionStart, area(wrapper).selectionEnd]).toEqual([10, 16]);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    document.removeEventListener('keydown', outside);
    wrapper.unmount();
  });

  it('closes when the text changes under it, the same word now at the place of the selected one', async () => {
    const wrapper = mountAutocomplete({ text: 'Long. refuge refuge' });
    await openOnSelection(wrapper, 'refuge');
    await wrapper.setProps({ modelValue: 'refuge refuge' });
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);
    expect(document.activeElement).toBe(area(wrapper));
    wrapper.unmount();
  });

  it('closes on Esc from its close button on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    const wrapper = mountAutocomplete({ text: 'Dormir au refuge' });
    await openOnSelection(wrapper, 'refuge');
    const close = wrapper.get('.wikilink-list button.close');
    (close.element as HTMLElement).focus();
    await close.trigger('keydown', { key: 'Escape' });
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);
    expect(document.activeElement).toBe(area(wrapper));
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('does not send the form on Enter without a document, and closes when the search loses the focus', async () => {
    const wrapper = mountAutocomplete({ text: 'La voie xyz' });
    await openOnSelection(wrapper, 'xyz');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
    search(wrapper).element.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(wrapper.find('.wikilink-list').exists()).toBe(true);

    area(wrapper).focus();
    await nextTick();
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);

    // typed in the text: no search field
    await type(wrapper, 'Voir [[ref');
    expect(wrapper.find('.wikilink-list input').exists()).toBe(false);
    wrapper.unmount();
  });

  it('on a phone, is a bar above the keyboard, a tap on it keeping the focus in the text', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 30, width: 390 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query }));
    const wrapper = mountAutocomplete();
    await type(wrapper, 'Voir [[');
    await nextTick();
    const bar = wrapper.get('.wikilink-list');
    expect(bar.classes()).toContain('is-bar');
    expect(bar.attributes('style')).toContain('top: 430px');

    // a taller keyboard, without an event of the visual viewport: placed again at the next key
    Object.assign(viewport, { height: 330 });
    await type(wrapper, 'Voir [[r');
    expect(bar.attributes('style')).toContain('top: 360px');
    // or told to the window only
    Object.assign(viewport, { height: 300 });
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(bar.attributes('style')).toContain('top: 330px');

    const press = new MouseEvent('mousedown', { cancelable: true, bubbles: true });
    bar.element.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);

    await bar.get('button.close').trigger('click');
    expect(wrapper.find('.wikilink-list').exists()).toBe(false);
    expect(document.activeElement).toBe(area(wrapper));
    wrapper.unmount();
    vi.unstubAllGlobals();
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
