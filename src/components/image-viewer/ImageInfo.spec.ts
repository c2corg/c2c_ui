import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';

import ImageInfo from './ImageInfo.vue';

const getCooked = vi.hoisted(() => vi.fn());

vi.mock('@/js/apis/c2c', () => ({
  default: { image: { getCooked }, getApiLang: (lang: string) => lang },
}));

// the link and title of an associated document: its type and id, then its title
const DocumentLink = defineComponent({
  props: { document: { type: Object, required: true } },
  setup:
    (props, { slots }) =>
    () =>
      h('a', { 'data-type': props.document.type, 'data-id': props.document.document_id }, slots.default?.()),
});
const DocumentTitle = defineComponent({
  props: { document: { type: Object, required: true } },
  setup: (props) => () => h('span', props.document.locales[0].title),
});
const IconDocument = defineComponent({
  props: { documentType: { type: String, required: true } },
  setup: (props) => () => h('i', { 'data-icon': props.documentType }),
});

const doc = (type: string, id: number, title: string) => ({ type, document_id: id, locales: [{ title }] });

async function shown(associations: Record<string, unknown[]>) {
  getCooked.mockReturnValue({ data: { cooked: {}, associations } });
  const wrapper = mount(ImageInfo, {
    global: {
      components: { DocumentLink, DocumentTitle, IconDocument },
      config: {
        globalProperties: {
          $language: { current: 'fr' },
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text[0].toUpperCase() + text.slice(1) },
        } as never,
      },
    },
  });
  (wrapper.vm as unknown as { show: (id: number) => void }).show(42);
  await nextTick();
  return wrapper;
}

describe('ImageInfo', () => {
  it('lists the documents of the image, outings first, with their type icon', async () => {
    const wrapper = await shown({
      waypoints: [doc('w', 3, 'Presles')],
      routes: [doc('r', 2, 'Fissure en Arc')],
      outings: [doc('o', 1, 'Belle journée')],
      books: [doc('b', 4, 'Topo Vercors')],
    });

    expect(getCooked).toHaveBeenCalledWith(42, 'fr', { view: true });
    expect(wrapper.text()).toContain('Associations');
    const links = wrapper.findAll('a');
    expect(links.map((link) => link.text())).toEqual(['Belle journée', 'Fissure en Arc', 'Presles', 'Topo Vercors']);
    expect(links.map((link) => link.find('i').attributes('data-icon'))).toEqual([
      'outing',
      'route',
      'waypoint',
      'book',
    ]);
  });

  it('leaves out areas, other images and users', async () => {
    const wrapper = await shown({
      areas: [doc('a', 5, 'Isère')],
      images: [doc('i', 6, 'Another image')],
      users: [doc('u', 7, 'Alice')],
    });

    expect(wrapper.findAll('a')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Associations');
  });

  it('keeps the wheel in the panel: the viewer closes on a wheel elsewhere', async () => {
    const wrapper = await shown({ routes: [doc('r', 2, 'Fissure en Arc')] });
    const onWindowWheel = vi.fn();
    window.addEventListener('wheel', onWindowWheel);
    window.document.body.appendChild(wrapper.element);

    wrapper.find('.image-info').element.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    expect(onWindowWheel).not.toHaveBeenCalled();
    window.document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
    expect(onWindowWheel).toHaveBeenCalledOnce();

    window.removeEventListener('wheel', onWindowWheel);
    wrapper.unmount();
  });
});
