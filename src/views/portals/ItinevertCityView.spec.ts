import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

const getHubs = vi.fn();
const getReachable = vi.fn();
const getAll = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubs: (...args: unknown[]) => getHubs(...args),
  getReachable: (...args: unknown[]) => getReachable(...args),
}));
vi.mock('@/js/apis/c2c', () => ({ default: { route: { getAll: (...args: unknown[]) => getAll(...args) } } }));

const { default: ItinevertCityView } = await import('./ItinevertCityView.vue');

const hub = { id: 'stop_area:1', name: 'Gare de Grenoble', lon: 5.7, lat: 45.1, lines: 52, modes: {}, cached: true };
const routes = Array.from({ length: 10 }, (_, i) => ({ document_id: i + 1, type: 'r', locales: [] }));

const mountView = async (city: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/itinevert', name: 'itinevert', component: { render: () => null } },
      { path: '/itinevert/:city', name: 'itinevert-city', component: ItinevertCityView },
    ],
  });
  await router.push(`/itinevert/${city}`);
  const wrapper = mount(ItinevertCityView, {
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) =>
            typeof params === 'object' ? text.replace(/%\{(\w+)\}/g, (_, key: string) => params[key]) : text,
          $language: { current: 'fr' },
        } as never,
      },
      stubs: {
        HtmlHeader: true,
        FaIcon: true,
        RouterLink: { props: ['to'], template: '<a><slot /></a>' },
        DocumentCard: { props: ['document'], template: '<div class="idea">{{ document.document_id }}</div>' },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertCityView', () => {
  beforeEach(() => {
    getHubs.mockReset().mockResolvedValue({ data: { insee: '38185', hubs: [hub] } });
    getReachable.mockReset().mockResolvedValue({ data: { origin: hub.id, date: '2026-12-26', routes: [] } });
    getAll.mockReset().mockResolvedValue({ data: { documents: routes, total: 10 } });
  });

  it('searches from the main hub of the town, with its insee code (the cache of the API)', async () => {
    const wrapper = await mountView('grenoble');

    expect(getHubs).toHaveBeenCalledWith(5.7146, 45.1914, expect.any(String), '38185');
    expect(wrapper.find('h1').text()).toBe('Without a car from Grenoble');
    expect(wrapper.find('.subtitle').text()).toContain('Gare de Grenoble');
    expect(getAll).toHaveBeenCalledWith(
      expect.objectContaining({
        act: 'hiking',
        hrat: 'T1,T2',
        hdif: '0,600',
        itv: expect.stringMatching(/^stop_area:1,/),
      })
    );
  });

  it('shows six ideas drawn among the routes, and others on demand', async () => {
    const wrapper = await mountView('grenoble');
    expect(wrapper.findAll('.idea')).toHaveLength(6);

    await wrapper.find('.itinevert-city-actions button').trigger('click');
    expect(wrapper.findAll('.idea')).toHaveLength(6);
  });

  it('reads the routes of another level', async () => {
    const wrapper = await mountView('grenoble');
    await wrapper.findAll('.itinevert-city-levels button')[3].trigger('click');
    await flushPromises();

    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ hrat: 'T4,T5' }));
    // no new search: the same hub and date
    expect(getReachable.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('invites to write the article of the members when there is none', async () => {
    const wrapper = await mountView('grenoble');

    expect(wrapper.find('.itinevert-city-word').text()).toContain('Write it');
  });

  it('shows the page of the town whose access points chose the hubs', async () => {
    getHubs.mockResolvedValue({ data: { insee: '38185', hubs: [hub, { ...hub, id: 'stop_area:2', page: 281891 }] } });
    const wrapper = await mountView('grenoble');

    const word = wrapper.find('.itinevert-city-word').text();
    expect(word).toContain('Edit');
    expect(word).not.toContain('Write it');
  });

  it('tells when the town has no page', async () => {
    const wrapper = await mountView('atlantis');

    expect(wrapper.find('.notification').exists()).toBe(true);
    expect(getHubs).not.toHaveBeenCalled();
  });
});
