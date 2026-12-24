import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

const getHubs = vi.fn();
const getReachable = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubs: (...args: unknown[]) => getHubs(...args),
  getReachable: (...args: unknown[]) => getReachable(...args),
}));

const { default: HubSearchForm } = await import('./HubSearchForm.vue');
const { ensureItinevertSearch, useItinevertSearch } = await import('@/js/composables/itinevert-search');

const hub = { id: 'stop_area:1', name: 'Grenoble', lon: 5.7, lat: 45.1, lines: 12, modes: {}, cached: true };
const answer = {
  origin: hub.id,
  origin_name: 'Grenoble',
  origin_lon: 5.7146,
  origin_lat: 45.1914,
  origin_insee: '38185',
  date: '2026-12-19',
  routes: [],
  waypoints: [],
};

const mountForm = async (url: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/routes', name: 'routes', component: { render: () => null } }],
  });
  await router.push(url);
  await ensureItinevertSearch(router.currentRoute.value.query);
  const wrapper = mount(HubSearchForm, {
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: {
        FaIcon: true,
        HubSelect: true,
        InputAddress: {
          props: ['defaultAddress'],
          template: '<span class="town">{{ defaultAddress?.geometry.coordinates.join(",") }}</span>',
        },
      },
    },
  });
  await flushPromises();
  return { wrapper, router };
};

describe('HubSearchForm', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    getHubs.mockReset().mockResolvedValue({ data: { insee: '38185', hubs: [hub] } });
    getReachable.mockReset().mockResolvedValue({ data: answer });
    await ensureItinevertSearch({});
    useItinevertSearch().panelOpen.value = false;
  });

  it('follows the address of the url when only it changes (back to another address)', async () => {
    const { wrapper, router } = await mountForm('/routes?itv=stop_area:1,2026-12-19&itvp=5.715,45.191');
    expect(wrapper.find('.town').text()).toBe('5.715,45.191');
    await router.push({ query: { itv: 'stop_area:1,2026-12-19', itvp: '6.000,45.000' } });
    await ensureItinevertSearch(router.currentRoute.value.query);
    await flushPromises();

    expect(wrapper.find('.town').text()).toBe('6,45');
  });

  it('does not change the url with a search still computed once the search is removed', async () => {
    const { wrapper, router } = await mountForm('/routes?itv=stop_area:1,2026-12-19&itvp=5.715,45.191');
    let computed!: (value: unknown) => void;
    getReachable.mockReturnValueOnce(new Promise((resolve) => (computed = resolve)));
    // a search of another date, still computed
    await wrapper.find('input[type=date]').setValue('2026-12-26');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(getReachable).toHaveBeenCalledTimes(2);
    await wrapper.find('.hub-search-actions .button:not(.is-primary)').trigger('click');
    await flushPromises();
    computed({ data: answer });
    await flushPromises();

    expect(router.currentRoute.value.query.itv).toBeUndefined();
  });
});
