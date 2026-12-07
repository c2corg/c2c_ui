// Mounting the map in specs: jsdom, a router, the global properties of the app
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { vi } from 'vitest';
import type { Component } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import C2cMap from './C2cMap.vue';

// not implemented in jsdom
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
);

// what the app gives its components: the global properties, the offline store (whether there is a network), new for
// each component mounted
export const mapGlobal = () => ({
  plugins: [createPinia()],
  config: {
    globalProperties: {
      $gettext: (text: string) => text,
      $user: { isLogged: false },
      $language: { current: 'fr' },
      $documentUtils: {
        getDocumentTitle: () => '',
        getSortedAreaList: () => '',
        hasRating: () => false,
        getLocaleSmart: () => null,
        hasSameGeolocation: () => false,
        getDocumentType: (type: string) =>
          (({ w: 'waypoint', r: 'route', o: 'outing' }) as Record<string, string | undefined>)[type],
      },
      $filters: { uppercaseFirstLetter: (text: string) => text, stripMarkdown: (text: string) => text },
      $dateUtils: { toLocalizedString: (date: string) => date },
    } as never,
  },
  stubs: { FaIcon: true, InputSlider: true, BiodivInformation: true, SwissProtectionAreaInformation: true },
  directives: { translate: {} },
});

// the map, or a component rendering it
export const mountMap = async (props: Record<string, unknown> = {}, component: Component = C2cMap, path = '/') => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes/print', name: 'routes-print', component: { render: () => null } },
      { path: '/outings/:id', name: 'outing', component: { render: () => null } },
      { path: '/routes/:id', name: 'route', component: { render: () => null } },
      // the form of a new waypoint, whose preview shows the map
      { path: '/waypoints/add/:lang', name: 'waypoint-add', component: { render: () => null } },
      { path: '/:path*', name: 'waypoint', component: { render: () => null } },
    ],
  });
  await router.push(path);
  const global = mapGlobal();
  const wrapper = mount(component, {
    props,
    attachTo: document.body,
    global: { ...global, plugins: [router, ...global.plugins] },
  });
  return { wrapper };
};
