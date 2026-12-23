import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import LinkHelper from './LinkHelper.vue';

const api = vi.hoisted(() => ({ getDocumentLink: vi.fn() }));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

const ModalCard = defineComponent({
  name: 'ModalCard',
  emits: ['hide'],
  setup(_, { slots, expose, emit }) {
    expose({ show: () => undefined, hide: () => emit('hide') });
    return () => h('div', [slots.title?.(), slots.default?.(), slots.footer?.()]);
  },
});

const InputDocument = defineComponent({
  name: 'InputDocument',
  props: ['documentType', 'modelValue', 'initialText', 'loadSuggestions', 'suggestionsHeader', 'placeholder'],
  emits: ['add'],
  setup(_, { expose }) {
    expose({ focus: () => undefined });
    return () => h('div', { class: 'input-document' });
  },
});

const hut = { type: 'w', document_id: 104115, locales: [{ lang: 'fr', title: 'Refuge des Écrins' }] };

const helperGlobal = () => ({
  config: {
    globalProperties: {
      $gettext: (text: string, params?: Record<string, string>) =>
        text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
      $filters: { uppercaseFirstLetter: (text: string) => text },
      $language: { current: 'fr' },
      $documentUtils: {
        getDocumentType: (letter: string) => ({ w: 'waypoint', r: 'route' })[letter],
        getDocumentTitle: (doc: { title?: string; title_prefix?: string | null; locales?: { title: string }[] }) => {
          const title = doc.title ?? doc.locales?.[0]?.title ?? '';
          return doc.title_prefix ? `${doc.title_prefix} : ${title}` : title;
        },
      },
    } as never,
  },
  stubs: { ModalCard, InputDocument, DocumentTitle: true, IconDocument: true },
  directives: { translate: {} },
});

const mountHelper = () => mount(LinkHelper, { props: { documents: [hut] }, global: helperGlobal() });

const show = async (wrapper: ReturnType<typeof mountHelper>, selected: string) => {
  (wrapper.vm as unknown as { show: (selected: string) => void }).show(selected);
  await flushPromises();
};

const written = (wrapper: ReturnType<typeof mountHelper>) => wrapper.find('.written code').text();

describe('LinkHelper', () => {
  beforeEach(() => {
    api.getDocumentLink.mockReset();
  });

  it('searches the selected words, the associated documents first, and links the document chosen', async () => {
    const wrapper = mountHelper();
    await show(wrapper, 'refuge des Écrins');

    const search = wrapper.getComponent(InputDocument);
    expect(search.props('initialText')).toBe('refuge des Écrins');
    expect(search.props('suggestionsHeader')).toBe('Associated with this document');
    await expect(search.props('loadSuggestions')()).resolves.toEqual([hut]);
    expect(wrapper.find('.written').exists()).toBe(false);

    search.vm.$emit('add', hut);
    await flushPromises();
    expect(written(wrapper)).toBe('[[waypoints/104115|refuge des Écrins]]');

    await wrapper.findAll('.buttons .button')[0]!.trigger('click');
    expect(wrapper.emitted('insert')).toEqual([['[[waypoints/104115|refuge des Écrins]]', null]]);
  });

  it('displays the title of the document when no words were selected', async () => {
    const wrapper = mountHelper();
    await show(wrapper, '');
    wrapper.getComponent(InputDocument).vm.$emit('add', hut);
    await flushPromises();
    expect(written(wrapper)).toBe('[[waypoints/104115|Refuge des Écrins]]');
  });

  it('writes an address of the site selected as a link to its document', async () => {
    api.getDocumentLink.mockResolvedValue({
      data: { document_id: 53811, link: 'routes/53811', document_type: 'r', title: 'Versant N', title_prefix: 'Dôme' },
    });
    const wrapper = mountHelper();
    await show(wrapper, 'https://www.camptocamp.org/routes/53811/fr/dome#descente');

    expect(wrapper.find('input[id$="-url"]').exists()).toBe(true);
    expect(api.getDocumentLink).toHaveBeenCalledWith(53811, 'fr');
    expect(wrapper.find('[role=status]').text()).toContain('“Dôme : Versant N”');
    expect(written(wrapper)).toBe('[[routes/53811#descente|Dôme : Versant N]]');
  });

  it('reads the document of the same address again when opened again', async () => {
    api.getDocumentLink.mockResolvedValue({
      data: { document_id: 53811, link: 'routes/53811', document_type: 'r', title: 'Versant N', title_prefix: 'Dôme' },
    });
    const wrapper = mountHelper();
    const url = 'https://www.camptocamp.org/routes/53811';
    await show(wrapper, url);
    expect(written(wrapper)).toBe('[[routes/53811|Dôme : Versant N]]');

    await show(wrapper, url);
    expect(written(wrapper)).toBe('[[routes/53811|Dôme : Versant N]]');
    expect(api.getDocumentLink).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice for the address of a dialog opened again before the answer', async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.getDocumentLink.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const wrapper = mountHelper();
    const url = 'https://www.camptocamp.org/routes/53811';
    (wrapper.vm as unknown as { show: (selected: string) => void }).show(url);
    (wrapper.vm as unknown as { show: (selected: string) => void }).show(url);
    expect(api.getDocumentLink).toHaveBeenCalledTimes(1);
    answer({
      data: { document_id: 53811, link: 'routes/53811', document_type: 'r', title: 'Versant N', title_prefix: 'Dôme' },
    });
    await flushPromises();
    expect(written(wrapper)).toBe('[[routes/53811|Dôme : Versant N]]');
  });

  it('writes an address of the site the API does not give as a web link, to make internal later', async () => {
    api.getDocumentLink.mockRejectedValue(new Error('offline'));
    const wrapper = mountHelper();
    const url = 'https://www.camptocamp.org/waypoints/104115';
    await show(wrapper, url);
    await wrapper.find('input[id$="-label"]').setValue('le refuge');

    await wrapper.findAll('.buttons .button')[0]!.trigger('click');
    expect(wrapper.emitted('insert')).toEqual([
      [`[le refuge](${url})`, { address: { documentId: 104115, anchor: null }, label: 'le refuge' }],
    ]);
  });

  it('gives each dialog of a form its own ids, its labels tied to its fields', async () => {
    // a form has a dialog for each of its text fields, all in the page
    const wrapper = mount(
      defineComponent({ render: () => h('div', [h(LinkHelper, { documents: [] }), h(LinkHelper, { documents: [] })]) }),
      { global: helperGlobal() }
    );
    const [first, second] = wrapper.findAllComponents(LinkHelper);
    for (const dialog of [first!, second!]) {
      (dialog.vm as unknown as { show: (selected: string) => void }).show('https://example.org');
    }
    await flushPromises();
    const ids = wrapper.findAll('[id]').map((e) => e.attributes('id'));
    expect(new Set(ids).size).toBe(ids.length);
    const label = second!.find('label[for$="-url"]');
    expect(second!.find(`[id="${label.attributes('for')}"]`).element.tagName).toBe('INPUT');
  });

  it('writes an address of another site as a web link', async () => {
    const wrapper = mountHelper();
    await show(wrapper, '');
    await wrapper.findAll('[role=tab]')[1]!.trigger('click');
    await wrapper.find('input[id$="-url"]').setValue('https://example.org/topo');
    await wrapper.find('input[id$="-label"]').setValue('le topo');
    expect(written(wrapper)).toBe('[le topo](https://example.org/topo)');
    expect(api.getDocumentLink).not.toHaveBeenCalled();
  });
});

describe('LinkHelper, changing a suggestion', () => {
  const text = 'Départ de la gare du Buet à Vallorcine.\nRetour au Buet.';
  const buet = text.indexOf('Buet');
  const again = text.lastIndexOf('Buet');
  const hamlet = {
    document_id: 104355,
    document_type: 'w',
    waypoint_type: 'access',
    title: 'Le Buet (lieu-dit)',
    title_prefix: null,
    elevation: 1330,
    areas: [],
  };
  const suggestion = {
    field: 'description',
    start: buet,
    end: buet + 4,
    matched: 'Buet',
    mentions: [[again, again + 4]] as [number, number][],
    target: hamlet,
  };

  const open = async () => {
    const wrapper = mountHelper();
    (wrapper.vm as unknown as { showChange: (text: string, s: typeof suggestion) => void }).showChange(
      text,
      suggestion
    );
    await flushPromises();
    return wrapper;
  };

  it('starts from the document suggested, the associated ones after it', async () => {
    const wrapper = await open();
    expect(wrapper.text()).toContain('Change the link « Buet »');
    expect(wrapper.find('[role=tab]').exists()).toBe(false);
    expect(written(wrapper)).toBe('[[waypoints/104355|Buet]]');
    const search = wrapper.getComponent(InputDocument);
    const proposed = await search.props('loadSuggestions')();
    expect(proposed.map((d: { document_id: number }) => d.document_id)).toEqual([104355, 104115]);

    // another document
    search.vm.$emit('add', hut);
    await flushPromises();
    expect(written(wrapper)).toBe('[[waypoints/104115|Buet]]');
  });

  it('widens the words, moves the link to another place, and gives what to write', async () => {
    const wrapper = await open();
    const word = (w: string) => wrapper.findAll('.word').find((b) => b.text() === w)!;
    await word('gare').trigger('click');
    expect(written(wrapper)).toBe('[[waypoints/104355|gare du Buet]]');
    expect(word('du').attributes('aria-pressed')).toBe('true');

    const places = wrapper.findAll('input[type=radio]');
    expect(places).toHaveLength(2);
    await places[1]!.setValue(true);
    expect(written(wrapper)).toBe('[[waypoints/104355|Buet]]');
    expect(wrapper.findAll('.word').map((b) => b.text())).toEqual(['Retour', 'au', 'Buet']);

    await wrapper.findAll('.buttons .button')[0]!.trigger('click');
    expect(wrapper.emitted('replace')).toEqual([[again, again + 4, '[[waypoints/104355|Buet]]']]);
    expect(wrapper.emitted('insert')).toBeUndefined();
  });
});
