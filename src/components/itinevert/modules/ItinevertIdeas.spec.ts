import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import { ITINEVERT_ACTIVITIES } from '@/js/itinevert-levels';

const getHubsOfPage = vi.fn();
const ensureItinevertSearch = vi.fn();
const getAll = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubsOfPage: (...args: unknown[]) => getHubsOfPage(...args),
}));
vi.mock('@/js/composables/itinevert-search', () => ({
  ITINEVERT_CHECKABLE: Symbol('itinevert-checkable'),
  ensureItinevertSearch: (...args: unknown[]) => ensureItinevertSearch(...args),
}));
vi.mock('@/js/composables/hub-search', () => ({
  nextSaturday: () => '2026-12-26',
  useHubSearch: () => ({ errorMessageOf: (error: unknown) => `error: ${String(error)}` }),
}));
vi.mock('@/js/apis/c2c', () => ({ default: { route: { getAll: (...args: unknown[]) => getAll(...args) } } }));

const { default: ItinevertIdeas } = await import('./ItinevertIdeas.vue');

const hub = { id: 'stop_area:1', name: 'Gare de Grenoble', lon: 5.7, lat: 45.1, lines: 52, modes: {}, cached: true };
const station = { ...hub, id: 'stop_area:2', name: 'Gare de Grenoble Universités' };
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
    // every activity and level by default
    expect(getAll).toHaveBeenCalledWith({ itv: 'stop_area:1,2026-12-26', limit: 30 });
    expect(wrapper.findAll('.idea')).toHaveLength(6);
    expect(wrapper.find('.itinevert-ideas-levels').exists()).toBe(false);
    // a single hub: nothing to choose
    expect(wrapper.find('.itinevert-ideas-hubs').exists()).toBe(false);
  });

  it('searches from every hub of the page, each route once, then from the one chosen', async () => {
    getHubsOfPage.mockResolvedValue({ data: { insee: '38185', hubs: [hub, station] } });
    getAll
      .mockResolvedValueOnce({ data: { documents: routes.slice(0, 4), total: 4 } })
      .mockResolvedValueOnce({ data: { documents: routes.slice(2, 6), total: 4 } });
    const wrapper = await mountIdeas();

    // the main hub last: its search is the one shared with the route cards
    expect(ensureItinevertSearch.mock.calls).toEqual([
      [{ itv: 'stop_area:2,2026-12-26' }],
      [{ itv: 'stop_area:1,2026-12-26' }],
    ]);
    expect(
      wrapper
        .findAll('.idea')
        .map((idea) => idea.text())
        .sort()
    ).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(wrapper.text()).toContain('From Gare de Grenoble, Gare de Grenoble Universités');

    await wrapper.findAll('.itinevert-ideas-hub')[2].trigger('click');
    await flushPromises();
    expect(getAll).toHaveBeenLastCalledWith({ itv: 'stop_area:2,2026-12-26', limit: 30 });
    expect(wrapper.findComponent({ name: 'RouterLink' }).props('to')).toEqual({
      name: 'routes',
      query: { itv: 'stop_area:2,2026-12-26' },
    });
  });

  it('draws as many ideas as asked', async () => {
    const wrapper = await mountIdeas({ page: 281891, count: 3 });

    expect(wrapper.findAll('.idea')).toHaveLength(3);
  });

  it('asks to associate a station when the page has no hub', async () => {
    getHubsOfPage.mockResolvedValue({ data: { insee: '38185', hubs: [] } });
    const wrapper = await mountIdeas();

    expect(wrapper.text()).toContain('associate to this page the access waypoint of a station');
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

  it('links to the listing with the search', async () => {
    const wrapper = await mountIdeas();

    expect(wrapper.findComponent({ name: 'RouterLink' }).props('to')).toEqual({
      name: 'routes',
      query: { itv: 'stop_area:1,2026-12-26' },
    });
  });

  it('reads the routes of another activity', async () => {
    const wrapper = await mountIdeas();
    await wrapper.findAll('.itinevert-ideas-activity')[ITINEVERT_ACTIVITIES.indexOf('snowshoeing')].trigger('click');
    await flushPromises();

    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ act: 'snowshoeing' }));
    expect(wrapper.findComponent({ name: 'RouterLink' }).props('to')).toMatchObject({
      query: expect.objectContaining({ act: 'snowshoeing' }),
    });
    // no new search: the same hub and date
    expect(ensureItinevertSearch).toHaveBeenCalledTimes(1);

    // a second click leaves the activity
    await wrapper.findAll('.itinevert-ideas-activity')[ITINEVERT_ACTIVITIES.indexOf('snowshoeing')].trigger('click');
    await flushPromises();
    expect(getAll).toHaveBeenLastCalledWith({ itv: 'stop_area:1,2026-12-26', limit: 30 });
  });

  it('ignores the routes of an activity chosen before the last one', async () => {
    const wrapper = await mountIdeas();
    let resolveHiking!: (value: unknown) => void;
    getAll
      .mockReturnValueOnce(new Promise((resolve) => (resolveHiking = resolve)))
      .mockResolvedValueOnce({ data: { documents: [{ document_id: 99, type: 'r', locales: [] }], total: 1 } });
    await wrapper.findAll('.itinevert-ideas-activity')[1].trigger('click');
    await wrapper.findAll('.itinevert-ideas-activity')[2].trigger('click');
    await flushPromises();
    resolveHiking({ data: { documents: routes, total: 10 } });
    await flushPromises();

    expect(wrapper.findAll('.idea').map((idea) => idea.text())).toEqual(['99']);
  });

  it('shows the routes again when a request succeeds after a failure', async () => {
    const wrapper = await mountIdeas();
    getAll.mockRejectedValueOnce('boom');
    await wrapper.findAll('.itinevert-ideas-activity')[1].trigger('click');
    await flushPromises();
    expect(wrapper.find('.itinevert-ideas-error').text()).toBe('error: boom');
    await wrapper.findAll('.itinevert-ideas-activity')[2].trigger('click');
    await flushPromises();

    expect(wrapper.find('.itinevert-ideas-error').exists()).toBe(false);
    expect(wrapper.findAll('.idea')).toHaveLength(6);
  });

  it('does not start a search once unmounted', async () => {
    let resolveHubs!: (value: unknown) => void;
    getHubsOfPage.mockReturnValueOnce(new Promise((resolve) => (resolveHubs = resolve)));
    const wrapper = await mountIdeas();
    wrapper.unmount();
    resolveHubs({ data: { insee: '38185', hubs: [hub] } });
    await flushPromises();

    expect(ensureItinevertSearch).not.toHaveBeenCalled();
  });

  it('reads the routes of another level', async () => {
    const wrapper = await mountIdeas();
    await wrapper.findAll('.itinevert-ideas-activity')[ITINEVERT_ACTIVITIES.indexOf('hiking')].trigger('click');
    await flushPromises();
    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ act: 'hiking', hrat: 'T1,T2' }));
    await wrapper.findAll('.itinevert-ideas-levels button')[3].trigger('click');
    await flushPromises();

    expect(getAll).toHaveBeenLastCalledWith(expect.objectContaining({ hrat: 'T4,T5' }));
  });
});
