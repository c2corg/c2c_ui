import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import DocumentSheet from './DocumentSheet.vue';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/routes/:id', name: 'route', component: { render: () => null } },
    { path: '/:path(.*)*', component: { render: () => null } },
  ],
});

const to = { name: 'route', params: { id: 7 } };

const mountSheet = (props: Record<string, unknown> = {}, slots: Record<string, string> = {}) =>
  mount(DocumentSheet, {
    props: { title: 'Éperon de la Brenva', to, ...props },
    slots,
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true, Thumbnail: { template: '<img class="thumbnail-stub" />' } },
    },
  });

describe('DocumentSheet', () => {
  it('has the title as a link to the document, and no button to open it', () => {
    const wrapper = mountSheet({}, { subtitle: 'Route · Mont-Blanc' });

    expect(wrapper.find('h2 a').attributes('href')).toBe('/routes/7');
    expect(wrapper.find('h2 a').text()).toBe('Éperon de la Brenva');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('Route · Mont-Blanc');
    expect(wrapper.find('button:not(.document-sheet-close, .document-sheet-handle)').exists()).toBe(false);
  });

  it('has a title without a link for what has no page', () => {
    const wrapper = mountSheet({ to: undefined, thumbnail: { document_id: 3, filename: 'a.jpg' } });

    expect(wrapper.find('h2').text()).toBe('Éperon de la Brenva');
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('links the title to another site for what has its page there', () => {
    const link = mountSheet({ to: undefined, href: 'https://romma.example/1' }).find('h2 a');

    expect(link.attributes()).toMatchObject({ href: 'https://romma.example/1', target: '_blank', rel: 'noopener' });
  });

  it('links a thumbnail of the first image to the document, with a small open icon', () => {
    expect(mountSheet().find('.document-sheet-thumbnail').exists()).toBe(false);

    const wrapper = mountSheet({ thumbnail: { document_id: 3, filename: 'a.jpg' } });
    const thumbnail = wrapper.find('a.document-sheet-thumbnail');
    expect(thumbnail.attributes('href')).toBe('/routes/7');
    expect(thumbnail.find('.thumbnail-stub').exists()).toBe(true);
    expect(thumbnail.find('.document-sheet-thumbnail-open fa-icon-stub').attributes('icon')).toBe('external-link-alt');
  });

  it('shows the tiles, the summary and the actions', () => {
    const wrapper = mountSheet(
      {
        tiles: [
          { key: 'a', label: 'Altitude', value: '4810 m' },
          { key: 'b', label: 'Gain', value: '1142 m' },
        ],
        summary: 'A classic.',
      },
      { actions: '<button class="button">Show on the map</button>' }
    );

    expect(wrapper.findAll('.document-sheet-facts > div').map((tile) => tile.text())).toEqual([
      'Altitude 4810 m',
      'Gain 1142 m',
    ]);
    expect(wrapper.find('.document-sheet-summary').text()).toBe('A classic.');
    expect(wrapper.find('.document-sheet-buttons .button').text()).toBe('Show on the map');
  });

  it('closes, and tells when its links leave the view, with a plain click only', async () => {
    const wrapper = mountSheet({ thumbnail: { document_id: 3 } });

    await wrapper.find('.document-sheet-close').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);

    await wrapper.find('h2 a').trigger('click', { ctrlKey: true });
    await wrapper.find('h2 a').trigger('click', { metaKey: true });
    await wrapper.find('h2 a').trigger('click', { button: 1 });
    expect(wrapper.emitted('open')).toBeUndefined();
    await wrapper.find('h2 a').trigger('click');
    await wrapper.find('.document-sheet-thumbnail').trigger('click');
    expect(wrapper.emitted('open')).toHaveLength(2);
  });

  it('opens its links in another tab when asked', async () => {
    const wrapper = mountSheet({ openInNewTab: true });
    expect(wrapper.find('h2 a').attributes('target')).toBe('_blank');
    await wrapper.find('h2 a').trigger('click');
    expect(wrapper.emitted('open')).toBeUndefined();
  });

  it('ignores the pointer just after a tap opened it', () => {
    expect(mountSheet({ opening: true }).classes()).toContain('is-opening');
    expect(mountSheet().classes()).not.toContain('is-opening');
  });

  describe('sized by its top', () => {
    // a title of 80px, a sheet of 300px by its style, a content of 900px, in a window that has room for it
    function mountSized() {
      const wrapper = mountSheet();
      const sheet = wrapper.element as HTMLElement;
      const define = (element: Element, values: Record<string, () => unknown>) =>
        Object.entries(values).forEach(([key, get]) =>
          Object.defineProperty(element, key, { get, configurable: true })
        );
      define(sheet, {
        offsetHeight: () => Math.min(parseFloat(sheet.style.getPropertyValue('--sheet-height')) || 300, 900),
      });
      sheet.getBoundingClientRect = () => ({ bottom: 708 }) as DOMRect;
      const top = wrapper.find('.document-sheet-top');
      define(top.element, { offsetHeight: () => 80 });
      define(wrapper.find('.document-sheet-body').element, { scrollHeight: () => 820 });
      // the sheet is not in the document
      (wrapper.find('.document-sheet-handle').element as HTMLElement).setPointerCapture = () => {};
      const height = () => sheet.style.getPropertyValue('--sheet-height');
      // slowly, but for a flick: the finger stops before it leaves
      async function drag(by: number, target = '.document-sheet-title', pointerType = 'touch') {
        const fire = (type: string, clientY: number, time: number) => {
          const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
          Object.entries({ pointerId: 1, isPrimary: true, pointerType, timeStamp: time }).forEach(([key, value]) =>
            Object.defineProperty(event, key, { value })
          );
          wrapper.find(target).element.dispatchEvent(event);
        };
        fire('pointerdown', 500, 1000);
        fire('pointermove', 500 - by, 2000);
        fire('pointerup', 500 - by, 3000);
        await wrapper.vm.$nextTick();
      }
      return { wrapper, height, drag };
    }

    it('takes the room of the view when dragged up, and its own height back when dragged down', async () => {
      const { wrapper, height, drag } = mountSized();
      await drag(350);
      expect(height()).toBe('700px');
      await drag(-380);
      expect(height()).toBe('');
      expect(wrapper.emitted('close')).toBeUndefined();
    });

    it('shrinks to its title, then closes, when dragged down', async () => {
      const { wrapper, height, drag } = mountSized();
      await drag(-200);
      expect(height()).toBe('80px');
      expect(wrapper.classes()).toContain('is-title-only');
      await drag(-60);
      expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it('leaves a tap to the link of the title, not the click that ends a drag', async () => {
      const { wrapper, height, drag } = mountSized();
      await drag(3);
      expect(height()).toBe('');
      await wrapper.find('h2 a').trigger('click');
      expect(wrapper.emitted('open')).toHaveLength(1);
      await drag(350);
      await wrapper.find('h2 a').trigger('click');
      expect(wrapper.emitted('open')).toHaveLength(1);
    });

    it('is dragged by its handle only with a mouse, which selects the title', async () => {
      const { height, drag } = mountSized();
      await drag(350, '.document-sheet-title', 'mouse');
      expect(height()).toBe('');
      await drag(350, '.document-sheet-handle', 'mouse');
      expect(height()).toBe('700px');
    });

    it('is larger, or back, on a click on the handle, and for another document', async () => {
      const { wrapper, height } = mountSized();
      const handle = wrapper.find('.document-sheet-handle');
      await handle.trigger('click');
      expect(height()).toBe('700px');
      await handle.trigger('click');
      expect(height()).toBe('');
      await handle.trigger('click');
      await wrapper.setProps({ title: 'Another' });
      await wrapper.vm.$nextTick();
      expect(height()).toBe('');
    });
  });
});
