import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { type Component, defineComponent, h } from 'vue';

import NotFoundView from './NotFoundView.vue';

// a router-link showing its text and target
const RouterLink = defineComponent({
  props: { to: { type: [String, Object], required: true } },
  setup(props, { slots }) {
    return () => h('a', { 'data-to': JSON.stringify(props.to) }, slots.default?.());
  },
});

// an icon showing its name, and a layer of icons showing them
const FaIcon = defineComponent({
  props: { icon: { type: String, default: undefined } },
  setup(props) {
    return () => (props.icon ? h('i', { 'data-icon': props.icon }) : null);
  },
});
const FaLayers = defineComponent({
  setup(_props, { slots }) {
    return () => h('span', slots.default?.());
  },
});

// the document icons (icon-outing...), global components as in the site
const documentIcons = Object.fromEntries(
  Object.entries(
    import.meta.glob<Component>('@/components/generics/icons/document/*.vue', { eager: true, import: 'default' })
  ).map(([path, component]) => [path.split('/').pop()!.replace('.vue', ''), component])
);

const mountView = (props: { deleted?: boolean } = {}) =>
  mount(NotFoundView, {
    props,
    global: {
      components: { RouterLink, FaIcon, FaLayers, ...documentIcons },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
      directives: { translate: {} },
    },
  });

describe('NotFoundView', () => {
  it('links to the home and to each document list, with its name', () => {
    const wrapper = mount(NotFoundView, {
      global: {
        components: { RouterLink },
        config: {
          globalProperties: {
            $gettext: (text: string) => text,
            $filters: { uppercaseFirstLetter: (text: string) => text },
          } as never,
        },
        directives: { translate: {} },
      },
    });

    const links = wrapper.findAll('a[data-to]').map((link) => [JSON.parse(link.attributes('data-to')!), link.text()]);
    expect(links).toEqual([
      [{ name: 'home' }, 'Home'],
      ['outings', 'outings'],
      ['waypoints', 'waypoints'],
      ['routes', 'routes'],
      // was named "routes"
      ['articles', 'articles'],
      ['books', 'books'],
      ['xreports', 'xreports'],
      ['images', 'images'],
      ['areas', 'areas'],
    ]);
  });

  it('shows the icon of each link', () => {
    const wrapper = mountView();

    // a document icon used to get the icon attribute of the button, undefined, in place of its own icon
    const icons = wrapper
      .findAll('a[data-to]')
      .map((link) => link.findAll('i[data-icon]').map((icon) => icon.attributes('data-icon')));
    expect(icons).toHaveLength(9);
    icons.forEach((names) => expect(names.length).toBeGreaterThan(0));
    expect(icons[0]).toEqual(['home']);
    expect(icons[2]).toEqual(['map-marker-alt']);
  });

  it('says the page does not exist', () => {
    const text = mountView().text();

    expect(text).toContain('Ooops');
    expect(text).toContain('Page not found');
    expect(text).not.toContain('Document deleted');
  });

  it('says the document was deleted, with the same links', () => {
    const wrapper = mountView({ deleted: true });

    expect(wrapper.text()).toContain('Document deleted');
    expect(wrapper.text()).toContain('This document has been deleted and is no longer available.');
    expect(wrapper.find('h1').text()).toBe('Document deleted');
    expect(wrapper.text()).not.toContain('Ooops');
    expect(wrapper.text()).not.toContain('Page not found');
    expect(wrapper.findAll('a[data-to]')).toHaveLength(9);
  });
});
