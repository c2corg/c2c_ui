import { mount } from '@vue/test-utils';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import OutingsStatsPart from './OutingsStatsPart.vue';

import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';

const outings = [
  { date_start: '2020-02-01', activities: ['skitouring'], height_diff_up: 1200, ski_rating: '3.1' },
  { date_start: '2021-07-14', activities: ['rock_climbing'], height_diff_up: 300, rock_free_rating: '6a' },
  // three days, the last two in July
  { date_start: '2021-06-30', date_end: '2021-07-02', activities: ['hiking'] },
];

const mountStats = async (activity: string | null = null) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/outings-stats', name: 'outings-stats', component: { render: () => h('div') } },
      { path: '/outings', name: 'outings', component: { render: () => h('div') } },
    ],
  });
  await router.push('/outings-stats?u=12');

  const wrapper = mount(OutingsStatsPart, {
    props: { outings, activity },
    attachTo: document.body,
    global: {
      plugins: [router],
      directives: { translate: {} },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $language: { current: 'en' },
          $dateUtils: { month: (month: number) => `m${month}` },
        } as never,
      },
    },
  });
  // the graphs are drawn once d3 is loaded
  await vi.waitFor(() => expect(wrapper.findAll('svg')).toHaveLength(10), { timeout: 10000 });
  return wrapper;
};

// the links of the graphs, decoded
const links = (wrapper: Awaited<ReturnType<typeof mountStats>>) =>
  wrapper
    .findAll('a')
    .map((link) => decodeURIComponent(link.attributes('xlink:href') ?? link.attributes('href') ?? ''));

describe('OutingsStatsPart', () => {
  // jsdom has no layout: the legends measure their text, the graphs take the width of their element
  const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;
  beforeAll(() => {
    Object.assign(SVGElement.prototype, { getBBox: () => ({ x: 0, y: 0, width: 50, height: 10 }) });
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 600 });
  });
  afterAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth);
  });

  it('links the graphs to the outings list, keeping the filters of the page', async () => {
    const wrapper = await mountStats();

    expect(links(wrapper)).toEqual(
      expect.arrayContaining([
        '/outings?u=12&act=skitouring',
        '/outings?u=12&date=2020-01-01,2020-12-31',
        '/outings?u=12&date=2021-01-01,2021-12-31&act=rock_climbing',
      ])
    );
    wrapper.unmount();
  });

  it('keeps the activity of its tab in the links', async () => {
    const wrapper = await mountStats('skitouring');

    expect(
      links(wrapper)
        .filter(Boolean)
        .every((link) => link.includes('act=skitouring'))
    ).toBe(true);
    wrapper.unmount();
  });

  it('counts the days of the outings by year and by month', async () => {
    const wrapper = await mountStats();
    const monthBars = () => wrapper.findAll('svg')[1].findAll('rect').length;
    const byOutings = monthBars();

    const [outingsButton, daysButton] = wrapper.findAll('.buttons button');
    expect(outingsButton.attributes('aria-pressed')).toBe('true');
    await daysButton.trigger('click');

    // the hiking outing also has a bar in July
    await vi.waitFor(() => expect(monthBars()).toBe(byOutings + 1));
    expect(daysButton.attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });

  // the names of the parts of the stacks of a graph, as the tooltips give them
  const partLabels = (wrapper: Awaited<ReturnType<typeof mountStats>>, graph: number) =>
    wrapper
      .findAll('svg')
      [graph].findAll('[aria-label]')
      .map((part) => part.attributes('aria-label'));

  // the totals above the stacks of a graph
  const totals = (wrapper: Awaited<ReturnType<typeof mountStats>>, graph: number) =>
    wrapper
      .findAll('svg')
      [graph].findAll('.totals text')
      .map((total) => total.text());

  it('shows the total of each stack above it', async () => {
    const wrapper = await mountStats();

    expect(totals(wrapper, 0)).toEqual(['1', '2']); // by year: 2020, 2021
    expect(totals(wrapper, 2)).toEqual(['1200\u00a0m', '300\u00a0m']); // height difference, in meters
    wrapper.unmount();
  });

  it('names each part of a stack, with its value in the unit of the graph and the total of its stack', async () => {
    const wrapper = await mountStats();

    expect(partLabels(wrapper, 0)).toEqual(
      expect.arrayContaining([
        '2020 · skitouring, 1 outing',
        '2021 · rock_climbing, 1 outing, Total: 2 outings',
        '2021 · hiking, 1 outing, Total: 2 outings',
      ])
    );
    expect(partLabels(wrapper, 2)).toContain('2020 · skitouring, 1200\u00a0m');

    await wrapper.findAll('.buttons button')[1].trigger('click');
    await vi.waitFor(() => expect(partLabels(wrapper, 1)).toContain('m6 · hiking, 2 days, Total: 3 days'));
    expect(partLabels(wrapper, 1)).toContain('m5 · hiking, 1 day');
    wrapper.unmount();
  });

  it('shows the tooltip of a part on hover, and on a first tap before following its link', async () => {
    const wrapper = await mountStats();
    const svg = wrapper.findAll('svg')[0].element;
    const tooltip = wrapper.findAll('.stats-tooltip')[0].element as HTMLElement;
    const link = svg.querySelector('a[aria-label^="2021 · hiking"]')!;
    const part = link.querySelector('rect')!;
    const pointer = (type: string, pointerType: string) =>
      part.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { pointerType }));
    const click = () => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      part.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(tooltip.hidden).toBe(true);
    pointer('pointerover', 'mouse');
    expect(tooltip.hidden).toBe(false);
    // not the total of the stack, which is not the one of the part
    expect(tooltip.textContent).toBe('2021 · hiking1 outing');
    expect(part.classList).toContain('is-active');
    pointer('pointerout', 'mouse');
    expect(tooltip.hidden).toBe(true);

    // a mouse click follows the link
    pointer('pointerdown', 'mouse');
    expect(click()).toBe(false);

    // a first tap shows the tooltip, a second one follows the link
    pointer('pointerdown', 'touch');
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); // a tap may focus the link before its click
    expect(click()).toBe(true);
    expect(tooltip.hidden).toBe(false);
    pointer('pointerdown', 'touch');
    expect(click()).toBe(false);

    // the keyboard
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(tooltip.hidden).toBe(false);
    link.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(tooltip.hidden).toBe(true);
    wrapper.unmount();
  });
});
