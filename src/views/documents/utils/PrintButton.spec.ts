import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import PrintButton from './PrintButton.vue';

const Empty = { template: '<div />' };

const mountOn = async (url: string, props: Record<string, unknown> = {}) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes', name: 'routes', component: Empty },
      { path: '/routes/print', name: 'routes-print', component: Empty },
      { path: '/outings', name: 'outings', component: Empty },
      { path: '/outings/print', name: 'outings-print', component: Empty },
      { path: '/waypoints/:id(\\d+)/:lang?/:title?', name: 'waypoint', component: Empty },
    ],
  });
  await router.push(url);
  await router.isReady();
  return mount(PrintButton, {
    props,
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      directives: { translate: {} },
      stubs: { FaIcon: true },
    },
  });
};

describe('PrintButton', () => {
  it('shows the full view of the results of the list page, with its query', async () => {
    const wrapper = await mountOn('/outings?a=14&offset=30');

    expect(wrapper.find('a').attributes('href')).toBe('/outings/print?a=14&offset=30');
  });

  it('shows the full view of the given results from a document page, not relative to its path', async () => {
    const wrapper = await mountOn('/waypoints/37668/fr/pointes-du-midi', {
      documentType: 'route',
      query: { w: 37668 },
    });

    expect(wrapper.find('a').attributes('href')).toBe('/routes/print?w=37668');
  });
});
