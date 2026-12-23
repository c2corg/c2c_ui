import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

const getHubsOfPage = vi.fn();
const ensureItinevertSearch = vi.fn();
const getAll = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubsOfPage: (...args: unknown[]) => getHubsOfPage(...args),
}));
vi.mock('@/js/composables/itinevert-search', () => ({
  ensureItinevertSearch: (...args: unknown[]) => ensureItinevertSearch(...args),
}));
vi.mock('@/js/composables/hub-search', () => ({
  nextSaturday: () => '2026-12-26',
  useHubSearch: () => ({ errorMessageOf: (error: unknown) => `error: ${String(error)}` }),
}));
vi.mock('@/js/apis/c2c', () => ({ default: { route: { getAll: (...args: unknown[]) => getAll(...args) } } }));

const { default: ItinevertIdeas } = await import('./ItinevertIdeas.vue');

const hub = { id: 'stop_area:1', name: 'Gare de Grenoble', lon: 5.7, lat: 45.1, lines: 52, modes: {}, cached: true };
const routes = Array.from({ length: 10 }, (_, i) => ({ document_id: i + 1, type: 'r', locales: [] }));

const mountIdeas = async (props: Record<string, unknown> = { page: 281891 }) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { render: () => null } },
      { path: '/routes', name: 'routes', component: { render: () => null } },
    ],
  });
  await router.push('/');
  const wrapper = mount(ItinevertIdeas, {
    props,
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) =>
            typeof params === 'object' ? text.replace(/%\{(\w+)\}/g, (_, key: string) => params[key]) : text,
        } as never,
      },
      stubs: {
        FaIcon: true,
        IconActivity: true,
        RouterLink: { name: 'RouterLink', props: ['to'], template: '<a class="see-more"><slot /></a>' },
        DocumentCard: { props: ['document'], template: '<div class="idea">{{ document.document_id }}</div>' },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertIdeas', () => {
  beforeEach(() => {
    getHubsOfPage.mockReset().mockResolvedValue({ data: { insee: '38185', hubs: [hub] } });
    ensureItinevertSearch.mockReset().mockResolvedValue(null);
    getAll.mockReset().mockResolvedValue({ data: { documents: routes, total: 10 } });
  });

  it('asks the hubs of the page, and draws the ideas among its routes', async () => {
    const wrapper = await mountIdeas();

    expect(getHubsOfPage).toHaveBeenCalledWith(281891, '2026-12-26');
    expect(ensureItinevertSearch).toHaveBeenCalledWith({ itv: 'stop_area:1,2026-12-26' });
    expect(getAll).toHaveBeenCalledWith(
      expect.objectContaining({ act: 'hiking', hrat: 'T1,T2', itv: 'stop_area:1,2026-12-26', limit: 30 })
    );
    expect(wrapper.findAll('.idea')).toHaveLength(6);
  });

  it('draws as many ideas as asked', async () => {
    const wrapper = await mountIdeas({ page: 281891, count: 3 });

    expect(wrapper.findAll('.idea')).toHaveLength(3);
  });

  it('asks to associate access points when the page has no hub', async () => {
    getHubsOfPage.mockResolvedValue({ data: { insee: '38185', hubs: [] } });
    const wrapper = await mountIdeas();

    expect(wrapper.text()).toContain('Associate to this page the access points');
    expect(wrapper.findAll('.idea')).toHaveLength(0);
    expect(getAll).not.toHaveBeenCalled();
  });

  it('only tells where the ideas show when it is not on a page', async () => {
    const wrapper = await mountIdeas({});

    expect(wrapper.text()).toContain('The ideas of outings show on the page of a town.');
    expect(getHubsOfPage).not.toHaveBeenCalled();
  });

  it('shows the error of the search', async () => {
    ensureItinevertSearch.mockRejectedValue('boom');
    const wrapper = await mountIdeas();

    expect(wrapper.find('.itinevert-ideas-error').text()).toBe('error: boom');
  });

  it('links to the listing with the search and the filters', async () => {
    const wrapper = await mountIdeas();
    const link = wrapper.findComponent({ name: 'RouterLink' });

    expect(link.exists()).toBe(true);
    expect(link.props('to')).toEqual({
      name: 'routes',
      query: expect.objectContaining({ itv: 'stop_area:1,2026-12-26', act: 'hiking' }),
    });
  });

  it('reads the routes of another activity', async () => {
    const wrapper = await mountIdeas();
    await wrapper.findAll('.itinevert-ideas-activity')[1].trigger('click');
    await flushPromises();

    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ act: 'snowshoeing' }));
    expect(wrapper.findComponent({ name: 'RouterLink' }).props('to')).toMatchObject({
      query: expect.objectContaining({ act: 'snowshoeing' }),
    });
    // no new search: the same hub and date
    expect(ensureItinevertSearch).toHaveBeenCalledTimes(1);
  });

  it('reads the routes of another level', async () => {
    const wrapper = await mountIdeas();
    await wrapper.findAll('.itinevert-ideas-levels button')[3].trigger('click');
    await flushPromises();

    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ hrat: 'T4,T5' }));
  });
});
