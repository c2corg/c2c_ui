import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import { ITINEVERT_ACTIVITIES } from '@/js/itinevert-levels';

const getHubs = vi.fn();
const getReachable = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubs: (...args: unknown[]) => getHubs(...args),
  getReachable: (...args: unknown[]) => getReachable(...args),
}));

const { default: ItinevertLandingSearch } = await import('./ItinevertLandingSearch.vue');
const { rememberPlace, useRecentPlaces } = await import('@/js/recent-places');
const { isFavouriteHub, rememberHub, useRecentHubs } = await import('@/js/recent-hubs');

const hub = { id: 'stop_area:1', name: 'Grenoble', lon: 5.7, lat: 45.1, lines: 12, modes: {}, cached: true };

const town = { geometry: { coordinates: [5.71464, 45.19143] } };

const mountForm = async (proposition: object = town) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { render: () => null } },
      { path: '/routes', name: 'routes', component: { render: () => null } },
    ],
  });
  await router.push('/');
  const wrapper = mount(ItinevertLandingSearch, {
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
        InputAddress: {
          emits: ['update:props'],
          setup: () => ({ proposition }),
          template: '<button type="button" class="town" @click="$emit(\'update:props\', proposition)" />',
        },
      },
    },
  });
  wrapper.find('.town').trigger('click');
  await flushPromises();
  return { wrapper, router };
};

// the buttons of the activities, in the order of the topoguide filter (ITINEVERT_ACTIVITIES)
const HIKING = ITINEVERT_ACTIVITIES.indexOf('hiking');
const SNOWSHOEING = ITINEVERT_ACTIVITIES.indexOf('snowshoeing');

describe('ItinevertLandingSearch', () => {
  beforeEach(() => {
    window.localStorage.clear();
    getHubs.mockReset().mockResolvedValue({ data: { insee: '38185', hubs: [hub] } });
    getReachable.mockReset().mockResolvedValue({ data: { origin: hub.id, date: '2026-12-19', routes: [] } });
  });

  it('redirects to the routes listing with the search, the activity and the filters of the level', async () => {
    const { wrapper, router } = await mountForm();
    await wrapper.findAll('.landing-level')[1].trigger('click');
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(getReachable).toHaveBeenCalledWith({ origin: 'stop_area:1', date: '2026-12-19' });
    expect(router.currentRoute.value.name).toBe('routes');
    expect(router.currentRoute.value.query).toEqual({
      act: 'hiking',
      hrat: 'T1,T3',
      hdif: '0,1200',
      itv: 'stop_area:1,2026-12-19',
      itvp: '5.715,45.191',
    });
  });

  it('starts with the first level, and has the activity alone when the user chooses the filters', async () => {
    const { wrapper, router } = await mountForm();
    expect(wrapper.findAll('.landing-level')[0].attributes('aria-pressed')).toBe('true');
    await wrapper.findAll('.landing-activity')[SNOWSHOEING].trigger('click');
    await wrapper.findAll('.landing-level')[4].trigger('click');
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({
      act: 'snowshoeing',
      itv: 'stop_area:1,2026-12-19',
      itvp: '5.715,45.191',
    });
  });

  it('tells what each level filters, the dangerous one in red', async () => {
    const { wrapper } = await mountForm();
    const cards = wrapper.findAll('.landing-level');
    expect(cards[0].find('.landing-level-filters').text()).toBe('T1 to T2 · < 600 m');
    expect(cards[3].find('.landing-level-filters').text()).toBe('T4 to T5');
    expect(cards[3].classes()).toContain('is-dangerous');
    await cards[3].trigger('click');
    expect(cards[3].classes()).toContain('is-selected');
    expect(cards[3].attributes('aria-pressed')).toBe('true');
    expect(cards[0].attributes('aria-pressed')).toBe('false');
  });

  it('chooses the activity with its icon button', async () => {
    const { wrapper, router } = await mountForm();
    const buttons = wrapper.findAll('.landing-activity');
    expect(buttons).toHaveLength(11);
    expect(buttons[HIKING].attributes('aria-pressed')).toBe('true');
    await buttons[SNOWSHOEING].trigger('click');
    expect(buttons[SNOWSHOEING].attributes('aria-pressed')).toBe('true');
    expect(buttons[HIKING].attributes('aria-pressed')).toBe('false');
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.query.act).toBe('snowshoeing');
  });

  it('hides the levels of an activity without rating, and searches with the activity only', async () => {
    const { wrapper, router } = await mountForm();
    await wrapper.findAll('.landing-activity')[ITINEVERT_ACTIVITIES.indexOf('paragliding')].trigger('click');
    expect(wrapper.find('.landing-search-levels').exists()).toBe(false);
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({
      act: 'paragliding',
      itv: 'stop_area:1,2026-12-19',
      itvp: '5.715,45.191',
    });
  });

  it('shows when the search of the hub is not computed yet', async () => {
    getHubs.mockResolvedValue({ data: { insee: '38185', hubs: [{ ...hub, cached: false }] } });
    const { wrapper } = await mountForm();
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();

    expect(wrapper.find('.landing-search-new').exists()).toBe(true);
  });

  it('reads the hubs again when the date changes (their cache is that of a date)', async () => {
    const { wrapper } = await mountForm();
    getHubs.mockClear();
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();

    expect(getHubs).toHaveBeenCalledTimes(1);
    expect(getHubs).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), '2026-12-19', '38185');
  });

  it('stays on the page with a message when the search fails', async () => {
    getReachable.mockRejectedValue({ response: { data: { errors: [{ description: 'date_out_of_range' }] } } });
    const { wrapper, router } = await mountForm();
    await wrapper.find('input[type=date]').setValue('2026-12-20');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('home');
    expect(wrapper.find('.landing-search-error').text()).toContain('not known yet');
  });

  it('starts from a place chosen before: its town, from the cache of the API, and its hub', async () => {
    const other = { ...hub, id: 'stop_area:2', name: 'Grenoble Universités' };
    getHubs.mockResolvedValue({ data: { insee: '38185', hubs: [hub, other] } });
    const place = { label: 'Grenoble', lon: 5.7146, lat: 45.1914, insee: '38185', hub: 'stop_area:2' };
    rememberPlace(place);
    const { wrapper } = await mountForm({ geometry: { coordinates: [place.lon, place.lat] }, place });

    expect(getHubs).toHaveBeenCalledWith(place.lon, place.lat, expect.any(String), '38185');
    expect((wrapper.find('select').element as HTMLSelectElement).value).toBe('stop_area:2');
  });

  it('keeps the town and the hub of a place chosen', async () => {
    rememberPlace({ label: 'Grenoble', lon: 5.71464, lat: 45.19143 });
    await mountForm();

    expect(useRecentPlaces().recent.value[0]).toMatchObject({
      insee: '38185',
      hub: 'stop_area:1',
      hubName: 'Grenoble',
    });
  });

  it('keeps the hub of a search, with its town', async () => {
    const { wrapper } = await mountForm();
    await wrapper.find('input[type=date]').setValue('2026-12-19');
    await flushPromises();
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(useRecentHubs().recent.value).toEqual([
      { id: 'stop_area:1', name: 'Grenoble', lon: 5.7, lat: 45.1, insee: '38185' },
    ]);
  });

  it('searches from a hub searched from before, without its town', async () => {
    const voiron = { id: 'stop_area:9', name: 'Voiron', lon: 5.59, lat: 45.36, insee: '38563' };
    rememberHub(voiron);
    const { wrapper } = await mountForm();
    getHubs.mockResolvedValue({ data: { insee: '38563', hubs: [{ ...hub, ...voiron }] } });
    const select = wrapper.find('select');
    expect(select.findAll('optgroup').map((group) => group.attributes('label'))).toEqual([
      'Recent hubs',
      'Hubs of the town',
    ]);
    await select.setValue('stop_area:9');
    await flushPromises();

    // the hubs of its town, from the cache of the API
    expect(getHubs).toHaveBeenLastCalledWith(5.59, 45.36, expect.any(String), '38563');
    expect((select.element as HTMLSelectElement).value).toBe('stop_area:9');
  });

  it('adds the hub chosen to the favourites', async () => {
    const { wrapper } = await mountForm();
    await wrapper.find('.hub-select-favourite').trigger('click');

    expect(isFavouriteHub('stop_area:1')).toBe(true);
  });
});
