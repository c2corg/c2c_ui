import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import OverlayActivityFilter from './OverlayActivityFilter.vue';
import OverlayActivityTags from './OverlayActivityTags.vue';
import { DISPLAY_URL_KEYS, MAP_URL_KEYS, MAP_STATE_URL_KEYS, withoutDisplaySettings } from './map-url-keys';
import { overlayActivities, overlayActivityFilters } from './overlay-activities';

import InputActivity from '@/components/generics/inputs/InputActivity.vue';

describe('the activities of the overlays in the query', () => {
  it('are those of the key `oact`, once each, in the order of the filters of the lists', () => {
    expect(overlayActivities({})).toEqual([]);
    expect(overlayActivities({ oact: '' })).toEqual([]);
    expect(overlayActivities({ oact: 'hiking,skitouring,hiking' })).toEqual(['skitouring', 'hiking']);
    expect(overlayActivities({ oact: ['skitouring'] })).toEqual(['skitouring']);
    // an activity that does not exist is not asked of the API
    expect(overlayActivities({ oact: 'surfing, hiking,' })).toEqual(['hiking']);
    // not those of the search of the page
    expect(overlayActivities({ act: 'hiking' })).toEqual([]);
  });

  it('are the filter `act` of both overlays, comma separated as the listings take it, or no filter', () => {
    expect(overlayActivityFilters([])).toEqual({ outing: null, route: null });
    expect(overlayActivityFilters(['skitouring', 'hiking'])).toEqual({
      outing: { act: 'skitouring,hiking' },
      route: { act: 'skitouring,hiking' },
    });
  });

  it('are no search filter of the waypoints, and no setting of the map that the map itself would write', () => {
    expect(withoutDisplaySettings({ oact: 'hiking', act: 'skitouring', wtyp: 'summit' })).toEqual({
      act: 'skitouring',
      wtyp: 'summit',
    });
    expect(DISPLAY_URL_KEYS).toContain('oact');
    // a change of it leaves the page where it is, as the other keys of the map
    expect(MAP_STATE_URL_KEYS).toContain('oact');
    // the map rewrites MAP_URL_KEYS from what it shows (map-url-state.ts), which would erase it
    expect(MAP_URL_KEYS).not.toContain('oact');
  });
});

const mountWidget = async (component: object, path: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/map', name: 'waypoints-map', component: { render: () => null } }],
  });
  await router.push(path);
  // the widget of the lists, loaded by the page with its first input
  const wrapper = mount(component, {
    global: {
      plugins: [router],
      components: {
        InputActivity,
        IconActivity: () => h('i'),
      },
      config: {
        globalProperties: {
          $gettext: (text: string, context?: string | Record<string, string>) =>
            typeof context === 'object' ? text.replace('%{name}', context.name) : text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, router, query: () => router.currentRoute.value.query };
};

describe('OverlayActivityFilter', () => {
  it('toggles the activities in the URL at once, under its own key and without touching the others', async () => {
    const { wrapper, router, query } = await mountWidget(
      OverlayActivityFilter,
      '/map?bbox=1,2,3,4&act=hiking&overlays=outing'
    );
    const pressed = () => wrapper.findAll('.input-item[aria-pressed=true]').map((item) => item.text());
    expect(wrapper.findAll('.input-item')).toHaveLength(11);
    expect(pressed()).toEqual([]);
    const push = vi.spyOn(router, 'push');
    const replace = vi.spyOn(router, 'replace');

    await wrapper.findAll('.input-item')[0].trigger('click');
    await flushPromises();
    expect(query()).toEqual({ bbox: '1,2,3,4', act: 'hiking', overlays: 'outing', oact: 'skitouring' });
    expect(pressed()).toEqual(['skitouring']);

    await wrapper.findAll('.input-item')[5].trigger('click');
    await flushPromises();
    expect(query().oact).toBe('skitouring,hiking');

    // one entry of the history: the page is replaced
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(2);

    await wrapper.findAll('.input-item')[0].trigger('click');
    await flushPromises();
    expect(query().oact).toBe('hiking');
    expect(query().act).toBe('hiking');
  });

  it('shows as ticked what the overlays are filtered by, however the URL writes it', async () => {
    const { wrapper, query } = await mountWidget(OverlayActivityFilter, '/map?oact=%20hiking%20,hiking,surfing');
    const pressed = () => wrapper.findAll('.input-item[aria-pressed=true]').map((item) => item.text());
    expect(pressed()).toEqual(['hiking']);

    // one click takes it off, each of its occurrences
    await wrapper.find('.input-item[aria-pressed=true]').trigger('click');
    await flushPromises();
    expect(query()).toEqual({});
    expect(pressed()).toEqual([]);
  });

  it('clears them, and offers to clear only when there are some', async () => {
    const { wrapper, query } = await mountWidget(OverlayActivityFilter, '/map?bbox=1,2,3,4&oact=skitouring,hiking');
    const clear = wrapper.find('.overlay-activity-clear');
    expect(wrapper.findAll('.input-item[aria-pressed=true]')).toHaveLength(2);
    expect(clear.attributes('disabled')).toBeUndefined();

    await clear.trigger('click');
    await flushPromises();
    expect(query()).toEqual({ bbox: '1,2,3,4' });
    expect(wrapper.find('.overlay-activity-clear').attributes('disabled')).toBeDefined();
  });

  it('is a group of toggle buttons for the keyboard', async () => {
    const { wrapper, query } = await mountWidget(OverlayActivityFilter, '/map?bbox=1,2,3,4');
    const first = wrapper.findAll('.input-item')[0];
    expect(first.attributes('role')).toBe('button');
    expect(first.attributes('tabindex')).toBe('0');
    expect(first.attributes('aria-pressed')).toBe('false');
    await first.trigger('keydown.space');
    await flushPromises();
    expect(query().oact).toBe('skitouring');
    expect(wrapper.findAll('.input-item')[0].attributes('aria-pressed')).toBe('true');
  });
});

describe('OverlayActivityTags', () => {
  it('shows nothing without activities', async () => {
    const { wrapper } = await mountWidget(OverlayActivityTags, '/map?bbox=1,2,3,4');
    expect(wrapper.find('.overlay-activity-tags').exists()).toBe(false);
  });

  it('shows each activity, takes one off, and clears them all', async () => {
    const { wrapper, query } = await mountWidget(OverlayActivityTags, '/map?bbox=1,2,3,4&oact=hiking,skitouring');
    expect(wrapper.findAll('.tag').map((tag) => tag.text())).toEqual(['skitouring', 'hiking']);
    expect(wrapper.find('.tag .delete').attributes('aria-label')).toBe('Remove skitouring');

    await wrapper.find('.tag .delete').trigger('click');
    await flushPromises();
    expect(query()).toEqual({ bbox: '1,2,3,4', oact: 'hiking' });
    expect(wrapper.findAll('.tag')).toHaveLength(1);

    await wrapper.find('.overlay-activity-clear').trigger('click');
    await flushPromises();
    expect(query()).toEqual({ bbox: '1,2,3,4' });
    expect(wrapper.find('.overlay-activity-tags').exists()).toBe(false);
  });
});
