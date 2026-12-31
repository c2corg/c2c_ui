// Mounting the map in specs: jsdom, a router, the global properties of the app
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { vi } from 'vitest';
import { type Component, reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import C2cMap from './C2cMap.vue';

import InputCheckbox from '@/components/generics/inputs/InputCheckbox.vue';

// not implemented in jsdom
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
);

// the map, or a component rendering it
export const mountMap = async (
  props: Record<string, unknown> = {},
  component: Component = C2cMap,
  path = '/',
  stubs: Record<string, boolean> = {}
) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes/print', name: 'routes-print', component: { render: () => null } },
      { path: '/outings/:id', name: 'outing', component: { render: () => null } },
      { path: '/routes/:id', name: 'route', component: { render: () => null } },
      // the form of a new waypoint, whose preview shows the map
      { path: '/waypoints/add/:lang', name: 'waypoint-add', component: { render: () => null } },
      { path: '/waypoints/:id', name: 'waypoint', component: { render: () => null } },
      // the portal of the avalanche risk, with the route of a document
      { path: '/yeti/:document_id(\\d+)?/:page?', name: 'yeti', component: { render: () => null } },
      { path: '/:path*', name: 'other', component: { render: () => null } },
    ],
  });
  await router.push(path);
  const wrapper = mount(component, {
    props,
    attachTo: document.body,
    global: {
      // the offline store, which says whether there is a network
      plugins: [router, createPinia()],
      config: {
        globalProperties: {
          // the values of `%{name}` when given (the second argument is a context when it is a string)
          $gettext: (text: string, values?: unknown) =>
            typeof values === 'object' && values
              ? text.replace(/%\{(\w+)\}/g, (_, name) => String((values as Record<string, unknown>)[name]))
              : text,
          $ngettext: (one: string, many: string, n: number) => (n === 1 ? one : many).replace('%{n}', String(n)),
          $user: { isLogged: false },
          // reactive as the store: the specs change it
          $language: reactive({ current: 'fr' }),
          $documentUtils: {
            getDocumentTitle: (document: { title?: string }) => document.title ?? '',
            getSortedAreaList: () => '',
            hasRating: () => false,
            getLocaleSmart: () => null,
            hasSameGeolocation: () => false,
            getDocumentType: (type: string) =>
              (({ w: 'waypoint', r: 'route', o: 'outing' }) as Record<string, string | undefined>)[type],
          },
          $filters: { uppercaseFirstLetter: (text: string) => text, stripMarkdown: (text: string) => text },
          $dateUtils: {
            toLocalizedString: (date: string) => date,
            month: (index: number) =>
              ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][index],
            // one run of months, possibly across the new year
            hasSinglePeriod: (period: boolean[]) => {
              const runs = period.map(Number).join('').split(/0+/).filter(Boolean).length;
              return runs <= 1 || (runs === 2 && period[0] && period[11]);
            },
          },
        } as never,
      },
      // the options of the overlays are real checkboxes (globally registered in the app)
      components: { InputCheckbox },
      stubs: {
        FaIcon: true,
        InputSlider: true,
        // the tiles without the arrows of the row (LayerRow.spec.ts): its observer would take the place of that of the
        // map in the specs which fake ResizeObserver
        LayerRow: { template: '<div class="layer-group layer-group--row"><slot /></div>' },
        ...stubs,
      },
      directives: { translate: {} },
    },
  });
  return { wrapper, router };
};
