import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import QueryItem from './QueryItem.vue';

import InputActivity from '@/components/generics/inputs/InputActivity.vue';
import InputCheckbox from '@/components/generics/inputs/InputCheckbox.vue';
import constants from '@/js/constants';
import { DATE_INPUT_SEARCH_DELAY } from '@/js/date-input';

// vue-multiselect, as far as the filter goes: its options and its value
const Multiselect = defineComponent({
  props: { options: { type: Array, default: () => [] }, modelValue: { type: String, default: undefined } },
  emits: ['update:modelValue'],
  render() {
    return h('div', { class: 'multiselect' }, (this.options as string[]).join('|'));
  },
});

const mountItem = async (fieldName: string, path = '/outings') => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/outings', name: 'outings', component: { render: () => h('div') } }],
  });
  await router.push(path);
  const wrapper = mount(QueryItem, {
    props: { field: constants.objectDefinitions.outing.fields[fieldName] },
    global: {
      plugins: [router],
      stubs: { Multiselect },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text.charAt(0).toUpperCase() + text.slice(1) },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, router };
};

describe('QueryItem', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('offers yes and no for the GPS track, without "no info": a document either has a track or not', async () => {
    const { wrapper } = await mountItem('has_track');

    expect(wrapper.find('label').text()).toBe('GPS Track');
    expect(wrapper.find('.multiselect').text()).toBe('yes|no');
  });

  it('keeps "no info" for the fields that can be unknown', async () => {
    const { wrapper } = await mountItem('has_track');
    expect(wrapper.find('.multiselect').text()).not.toContain('no info');

    const nullable = constants.objectDefinitions.route.fields.lift_access;
    const other = mount(QueryItem, {
      props: { field: nullable },
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => h('div') } }],
          }),
        ],
        stubs: { Multiselect },
        config: {
          globalProperties: {
            $gettext: (text: string) => text,
            $filters: { uppercaseFirstLetter: (text: string) => text },
          } as never,
        },
      },
    });
    await flushPromises();
    expect(other.find('.multiselect').text()).toBe('yes|no|no info');
  });

  type DateInput = ReturnType<ReturnType<typeof mount>['find']>;

  // what a Chromium date input gives, digit after digit, typing 30/11/2026 (or 11/30/2026): the year is last
  const typeYear = async (input: DateInput) => {
    for (const value of ['0002-11-30', '0020-11-30', '0202-11-30', '2026-11-30']) {
      await input.setValue(value);
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();
  };

  // and typing 2026/11/30, in the languages which write the year first (hu, zh_CN, eu): the day is last
  const typeDayLast = async (input: DateInput) => {
    for (const value of ['2026-11-03', '2026-11-30']) {
      await input.setValue(value);
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();
  };

  it('searches a start date once its year is typed, not at each digit', async () => {
    const { wrapper, router } = await mountItem('date_start');
    vi.useFakeTimers();
    const pushes: unknown[] = [];
    router.afterEach((to) => pushes.push(to.query.date));

    await typeYear(wrapper.find('input[type="date"]'));

    expect(pushes).toEqual(['2026-11-30']);
  });

  it('does not add a date typed just before leaving the page to the next one', async () => {
    const { wrapper, router } = await mountItem('dates');
    vi.useFakeTimers();
    const pushes: unknown[] = [];
    router.afterEach((to) => pushes.push(to.query.date));

    await wrapper.find('input[type="date"]').setValue('2026-11-30');
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();

    expect(pushes).toEqual([]);
  });

  it('searches a start date once its day is typed, when the year is first', async () => {
    const { wrapper, router } = await mountItem('date_start');
    vi.useFakeTimers();
    const pushes: unknown[] = [];
    router.afterEach((to) => pushes.push(to.query.date));

    await typeDayLast(wrapper.find('input[type="date"]'));

    expect(pushes).toEqual(['2026-11-30']);
  });

  it('searches a range of dates once its years are typed, and keeps the search of a wrong date', async () => {
    const { wrapper, router } = await mountItem('dates');
    vi.useFakeTimers();
    const pushes: unknown[] = [];
    router.afterEach((to) => pushes.push(to.query.date));
    const [start, end] = wrapper.findAll('input[type="date"]');

    await typeYear(start!);
    // typed in the order of another language: a five digit year
    await end!.setValue('12026-03-01');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();

    // a start date alone: from this date on
    expect(pushes).toEqual(['2026-11-30,']);
  });

  it('searches up to an end date alone, and shows it as the end date again', async () => {
    const { wrapper, router } = await mountItem('dates');
    vi.useFakeTimers();
    const [, end] = wrapper.findAll('input[type="date"]');

    await typeYear(end!);
    expect(router.currentRoute.value.query.date).toBe(',2026-11-30');

    // the link opened again
    vi.useRealTimers();
    const again = await mountItem('dates', '/outings?date=,2026-11-30');
    const inputs = again.wrapper.findAll('input[type="date"]');
    expect(inputs.map((input) => (input.element as HTMLInputElement).value)).toEqual(['', '2026-11-30']);
  });

  it('shows the lone date of an old link as the range of this very day, without changing the link', async () => {
    vi.useFakeTimers();
    const { wrapper, router } = await mountItem('dates', '/outings?date=2026-11-30');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();
    const inputs = wrapper.findAll('input[type="date"]');

    expect(inputs.map((input) => (input.element as HTMLInputElement).value)).toEqual(['2026-11-30', '2026-11-30']);
    // not rewritten as a range from this date on: the link still searches this very day
    expect(router.currentRoute.value.query.date).toBe('2026-11-30');
  });

  it('lists the routes accessible by public transport once checked, under the text of the route box', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/routes', name: 'routes', component: { render: () => h('div') } }],
    });
    await router.push('/routes');
    const wrapper = mount(QueryItem, {
      props: { field: constants.objectDefinitions.route.fields.public_transport_access },
      global: {
        plugins: [router],
        components: { InputCheckbox },
        config: { globalProperties: { $gettext: (text: string) => text } as never },
      },
    });
    await flushPromises();

    expect(wrapper.find('label').text()).toBe('Accessible by public transport');
    const checkbox = wrapper.find<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox.element.checked).toBe(false);

    await checkbox.setValue(true);
    await flushPromises();
    expect(router.currentRoute.value.query.rtp).toBe('true');

    await checkbox.setValue(false);
    await flushPromises();
    expect(router.currentRoute.value.query.rtp).toBeUndefined();
  });

  describe('on a key of its own (url-key)', () => {
    const mountActivities = async (path: string, props: Record<string, unknown> = {}) => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/outings', name: 'outings', component: { render: () => h('div') } }],
      });
      await router.push(path);
      const wrapper = mount(QueryItem, {
        props: { field: constants.objectDefinitions.outing.fields.activities, ...props },
        global: {
          plugins: [router],
          components: { InputActivity },
          config: { globalProperties: { $gettext: (text: string) => text } as never },
        },
      });
      await flushPromises();
      return { wrapper, router, query: () => router.currentRoute.value.query };
    };

    it('reads and writes that key, not the one of the field, replacing the page without going back to the first page', async () => {
      const { wrapper, router, query } = await mountActivities('/outings?act=hiking&offset=30&oact=skitouring', {
        urlKey: 'oact',
      });
      const push = vi.spyOn(router, 'push');
      // the activities of the key, not those of `act`
      expect(wrapper.findAll('.input-item[aria-pressed=true]')).toHaveLength(1);
      expect(wrapper.findAll('.input-item')[0].attributes('aria-pressed')).toBe('true');

      await wrapper.findAll('.input-item')[5].trigger('click');
      await flushPromises();
      expect(query()).toEqual({ act: 'hiking', offset: '30', oact: 'skitouring,hiking' });
      expect(push).not.toHaveBeenCalled();
    });

    it('is a filter of a list without it: the key of the field, a new entry of the history, the first page', async () => {
      const { wrapper, router, query } = await mountActivities('/outings?act=hiking&offset=30');
      const push = vi.spyOn(router, 'push');

      await wrapper.findAll('.input-item')[0].trigger('click');
      await flushPromises();
      expect(push).toHaveBeenCalledTimes(1);
      expect(query()).toEqual({ act: 'hiking,skitouring' });
    });

    it('can show the name of each activity', async () => {
      const { wrapper } = await mountActivities('/outings', { showLabels: true });
      expect(wrapper.findAll('.input-label')[0].text()).toBe('skitouring');
    });
  });
});
