import { flushPromises, shallowMount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import RouteView from './RouteView.vue';
import TransportsBox from './utils/boxes/TransportsBox.vue';
import LabelValue from './utils/field-viewers/LabelValue.vue';

import { ApiData } from '@/js/apis/BaseApi';
import { fakeNgettext } from '@/js/gettext-test-utils';

const route = {
  document_id: 12,
  type: 'r',
  quality: 'fine',
  activities: ['hiking'],
  cooked: { lang: 'fr', title: 'Mont Blanc' },
  locales: [{ lang: 'fr', title: 'Mont Blanc' }],
  associations: { waypoints: [], routes: [], images: [], articles: [], books: [], recent_outings: [], xreports: [] },
  areas: [],
  available_langs: ['fr'],
  geometry: null,
};

const Empty = { render: () => null };

vi.mock('@/js/apis/c2c', () => ({
  default: new Proxy(
    {},
    { get: () => ({ getCooked: () => new ApiData(Promise.resolve({ data: structuredClone(route) } as never)) }) }
  ),
}));

const mountAt = async (path: string, props = {}) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes/print', name: 'routes-print', component: Empty },
      { path: '/routes/:id(\\d+)/:lang?/:title?', name: 'route', component: Empty },
    ],
  });
  await router.push(path);
  const wrapper = shallowMount(RouteView, {
    props,
    global: {
      plugins: [router],
      stubs: { LoadingNotification: true, FieldView: true, LabelValue: false, EditLink: true, RouterLink: true },
      config: {
        globalProperties: {
          $gettext: (s: string) => s,
          $ngettext: fakeNgettext,
          $screen: { isMobile: false },
          $filters: { uppercaseFirstLetter: (s: string) => s },
          $language: { current: 'fr', getIsoLanguageTerritory: (lang: string) => lang },
          $user: { isLogged: false, isModerator: false },
          $imageViewer: { clear: vi.fn() },
          $documentUtils: {
            getDocumentTitle: () => 'Mont Blanc',
            getLocaleSmart: (doc: { cooked: object }) => doc.cooked,
            hasRating: () => false,
          },
        } as never,
      },
      directives: { translate: {} },
    },
  });
  await flushPromises();
  expect(wrapper.find('.columns').exists()).toBe(true);
  return wrapper;
};

describe('RouteView', () => {
  it('shows the public transport box on screen, but does not print it', async () => {
    const box = (await mountAt('/routes/12/fr')).findComponent(TransportsBox);

    expect(box.exists()).toBe(true);
    expect(box.classes()).toContain('no-print');
  });

  it('has no public transport box in the printing view', async () => {
    const wrapper = await mountAt('/routes/print', { draft: structuredClone(route) });

    expect(wrapper.findComponent(TransportsBox).exists()).toBe(false);
  });

  it.each([
    [['1'], '1 day'],
    [['1', '2'], '1, 2 days'],
    [['10+'], '10+ days'],
  ])('gives the durations %j as %s', async (durations, text) => {
    const wrapper = await mountAt('/routes/print', { draft: { ...structuredClone(route), durations } });
    const field = wrapper.findAllComponents(LabelValue).find((label) => label.props('label') === 'durations');

    expect(field?.text()).toBe(`durations ${text}`);
  });
});
