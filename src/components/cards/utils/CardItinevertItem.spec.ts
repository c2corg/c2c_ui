import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getReachable = vi.fn();
const getCheck = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getReachable: (...args: unknown[]) => getReachable(...args),
  getCheck: (...args: unknown[]) => getCheck(...args),
}));

const { ensureItinevertSearch, ITINEVERT_CHECKABLE } = await import('@/js/composables/itinevert-search');
const { default: CardItinevertItem } = await import('./CardItinevertItem.vue');

const access = {
  id: 10,
  arrival: 500,
  departure: 1000,
  arrival_waypoint_id: 2,
  departure_waypoint_id: 3,
  time_on_site: 500,
  duration: 300,
};

const mountItem = (provide: Record<symbol, unknown> = {}) =>
  mount(CardItinevertItem, {
    props: { documentId: 10 },
    global: {
      provide,
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { FaIcon: true },
    },
  });

describe('CardItinevertItem', () => {
  beforeEach(async () => {
    getReachable.mockReset();
    getCheck.mockReset();
    getReachable.mockResolvedValue({
      data: {
        origin: 'stop_area:1',
        origin_lon: 5.7146,
        origin_lat: 45.1914,
        date: '2026-12-05',
        routes: [access],
        waypoints: [],
      },
    });
    await ensureItinevertSearch({});
    await ensureItinevertSearch({ itv: 'stop_area:1,2026-12-05', itvp: '5.715,45.191' });
  });

  it('shows the approximate times, with a button to check them', () => {
    const wrapper = mountItem();
    expect(wrapper.text()).toContain('08:20 → 16:40');
    expect(wrapper.find('button').text()).toBe('Check accessibility');
  });

  it('shows the arrival alone for a one-way trip, and checks the outbound alone', async () => {
    getReachable.mockResolvedValue({
      data: {
        origin: 'stop_area:1',
        origin_lon: 5.7146,
        origin_lat: 45.1914,
        date: '2026-12-05',
        routes: [{ ...access, departure: null, departure_waypoint_id: null, time_on_site: null }],
        waypoints: [],
      },
    });
    await ensureItinevertSearch({ itv: 'stop_area:1,2026-12-05,oneway', itvp: '5.715,45.191' });
    getCheck.mockResolvedValue({ data: { arrival: 540, departure: null, time_on_site: null } });
    const wrapper = mountItem();
    expect(wrapper.text()).toContain('Arrival 08:20');
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, null);
    expect(wrapper.text()).toContain('Arrival 09:00');
    expect(wrapper.text()).toContain('Reachable by public transport');
  });

  it('offers no check where the user entered no address nor date', () => {
    const wrapper = mountItem({ [ITINEVERT_CHECKABLE]: false });
    expect(wrapper.text()).toContain('08:20 → 16:40');
    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('shows the checked times, from the access waypoints of the route', async () => {
    getCheck.mockResolvedValue({ data: { arrival: 540, departure: 1020, time_on_site: 480 } });
    const wrapper = mountItem();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    // from the address of the search, on its date
    expect(getCheck).toHaveBeenCalledWith('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, 3);
    expect(wrapper.text()).toContain('09:00 → 17:00');
    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('proposes to try again when the check fails', async () => {
    getCheck.mockRejectedValue(new Error('busy'));
    const wrapper = mountItem();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(wrapper.find('button').text()).toBe('Try again');
    expect(wrapper.text()).toContain('08:20 → 16:40');
  });

  it('has no button left once the check answered there is no public transport', async () => {
    getCheck.mockResolvedValue({ data: { arrival: null, departure: null, time_on_site: null } });
    const wrapper = mountItem();
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('No public transport that day');
    expect(wrapper.find('button').exists()).toBe(false);
  });
});
