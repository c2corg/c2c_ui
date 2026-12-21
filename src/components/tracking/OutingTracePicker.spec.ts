import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OutingTracePicker from './OutingTracePicker.vue';

import trackingService, { type Activity } from '@/js/apis/tracking-service';
import * as toastModule from '@/js/toast';

const RouterLink = { props: ['to'], template: '<a :href="`/${to.name}`"><slot /></a>' };
const pad = (n: number) => String(n).padStart(2, '0');
// local days and times, as the site shows them
const toLocalizedString = (value: Date | string, format: string) => {
  const date = new Date(value);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return format === 'HH:mm' ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
};
const global = {
  config: {
    globalProperties: {
      $gettext: (text: string) => text,
      $user: { id: 7 },
      $language: { current: 'fr' },
      $dateUtils: { toLocalizedString },
    } as never,
  },
  stubs: { RouterLink, FaIcon: true },
};

// 29 November 2026, 18:00 local time
const NOW = new Date(2026, 10, 29, 18, 0);
const activity = (id: number, date: Date) =>
  ({ id, date: date.toISOString(), name: `activity ${id}`, type: {} }) as unknown as Activity;
const TODAY_1 = activity(1, new Date(2026, 10, 29, 8, 0));
const TODAY_2 = activity(2, new Date(2026, 10, 29, 14, 0));
const YESTERDAY = activity(3, new Date(2026, 10, 28, 9, 0));
const OLDER = activity(4, new Date(2026, 10, 20, 9, 0));

const mountPicker = async (activities: Activity[], day: string | null = null, configured = true) => {
  vi.spyOn(trackingService, 'getStatus').mockResolvedValue({
    data: { strava: configured ? 'configured' : 'not-configured' },
  } as never);
  vi.spyOn(trackingService, 'getActivities').mockResolvedValue({ data: activities } as never);
  const wrapper = mount(OutingTracePicker, { props: { pickedId: null, day }, global });
  await flushPromises();
  return wrapper;
};
const names = (wrapper: Awaited<ReturnType<typeof mountPicker>>) =>
  wrapper.findAll('.trace-picker-name').map((name) => name.text());

describe('OutingTracePicker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('proposes the activities of today, latest first, not the older ones', async () => {
    const wrapper = await mountPicker([OLDER, TODAY_1, YESTERDAY, TODAY_2]);

    expect(wrapper.find('.label').text()).toBe('Recorded today by your activity tracker');
    expect(names(wrapper)).toEqual(['activity 2', 'activity 1']);
  });

  it('proposes the activities of yesterday when there is none today', async () => {
    const wrapper = await mountPicker([OLDER, YESTERDAY]);

    expect(wrapper.find('.label').text()).toBe('Recorded yesterday by your activity tracker');
    expect(names(wrapper)).toEqual(['activity 3']);
  });

  it('proposes nothing older: "Upload a GPS track" is there for them', async () => {
    const wrapper = await mountPicker([OLDER]);

    expect(wrapper.html()).toBe('<!--v-if-->');
  });

  it('proposes the activities of the start day the outing has', async () => {
    const wrapper = await mountPicker([OLDER, TODAY_1, YESTERDAY], '2026-11-20');

    expect(wrapper.find('.label').text()).toMatch(/^Recorded by your activity tracker on /);
    expect(names(wrapper)).toEqual(['activity 4']);
    // the start day filled by the picked activity of today: still today
    await wrapper.setProps({ day: '2026-11-29' });
    expect(wrapper.find('.label').text()).toBe('Recorded today by your activity tracker');
    await wrapper.setProps({ day: '2026-11-25' });
    expect(wrapper.find('.trace-picker').exists()).toBe(false);
  });

  it('lists an activity abroad on the day and at the time of its place', async () => {
    // 22:30 in Canada, the next day in Europe
    const abroad = { ...activity(5, NOW), date: '2026-11-20T22:30:00-05:00' } as Activity;
    const wrapper = await mountPicker([abroad], '2026-11-20');

    expect(names(wrapper)).toEqual(['activity 5']);
    expect(wrapper.find('.trace-picker-time').text()).toBe('22:30');
  });

  it('opens the upload window for an older activity or a GPS file', async () => {
    const wrapper = await mountPicker([TODAY_1]);

    await wrapper.find('.trace-picker-more').trigger('click');

    expect(wrapper.emitted('more')).toHaveLength(1);
  });

  it('invites to connect an account', async () => {
    const wrapper = await mountPicker([], null, false);

    expect(wrapper.find('a').attributes('href')).toBe('/trackers');
  });

  it('tells the user, and logs, when the activities cannot be retrieved', async () => {
    const error = new Error('down');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const toast = vi.spyOn(toastModule, 'toast').mockImplementation(() => undefined);
    vi.spyOn(trackingService, 'getStatus').mockRejectedValue(error);

    const wrapper = mount(OutingTracePicker, { props: { pickedId: null, day: null }, global });
    await flushPromises();

    expect(consoleError).toHaveBeenCalledWith('Error retrieving tracking activities :', error);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }));
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('emits the picked activity with its track, not right after the list appeared', async () => {
    vi.spyOn(trackingService, 'getActivityGeometry').mockResolvedValue({
      data: { type: 'LineString', coordinates: [[1, 2]] },
    } as never);
    const wrapper = await mountPicker([TODAY_1]);

    await wrapper.find('button').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('pick')).toBeUndefined();

    vi.setSystemTime(NOW.getTime() + 1500);
    await wrapper.find('button').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('pick')).toEqual([
      [{ activity: TODAY_1, geometry: { type: 'LineString', coordinates: [[1, 2]] } }],
    ]);
  });
});
