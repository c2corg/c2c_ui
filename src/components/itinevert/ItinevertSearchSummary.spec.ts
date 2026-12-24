import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { shallowRef } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

const search = shallowRef<Record<string, unknown> | null>(null);

vi.mock('@/js/composables/itinevert-search', () => ({ useItinevertSearch: () => ({ search }) }));

const { default: ItinevertSearchSummary } = await import('./ItinevertSearchSummary.vue');

const interpolate = (text: string, params: Record<string, string>) =>
  text.replace(/%\{(\w+)\}/g, (_, key: string) => params[key]);

const mountSummary = async (url: string, total?: number) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes', name: 'routes', component: { render: () => null } },
      { path: '/itinevert', name: 'itinevert', component: { render: () => null } },
    ],
  });
  await router.push(url);
  return mount(ItinevertSearchSummary, {
    props: { total },
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) => (params ? interpolate(text, params) : text),
          $ngettext: (one: string, many: string, n: number) => interpolate(n === 1 ? one : many, { n: String(n) }),
          $language: { current: 'en' },
        } as never,
      },
      stubs: { FaIcon: true },
    },
  });
};

describe('ItinevertSearchSummary', () => {
  it('reminds the search of the listing, with its number of routes and the way back', async () => {
    search.value = { origin: 'stop_area:1', origin_name: 'Gare de Grenoble', date: '2026-12-26' };
    const wrapper = await mountSummary('/routes?itv=stop_area:1,2026-12-26', 42);

    expect(wrapper.text()).toContain('From Gare de Grenoble, on Saturday, December 26: 42 routes reachable');
    expect(wrapper.find('.itinevert-summary-back').text()).toBe('Back to Itinévert');
  });

  it('shows nothing while the search of another date of the same hub is still shown', async () => {
    search.value = { origin: 'stop_area:1', origin_name: 'Gare de Grenoble', date: '2026-12-26' };
    const wrapper = await mountSummary('/routes?itv=stop_area:1,2027-01-02', 42);

    expect(wrapper.find('.itinevert-summary').exists()).toBe(false);
  });

  it('shows nothing without a search in the url', async () => {
    search.value = { origin: 'stop_area:1', origin_name: 'Gare de Grenoble', date: '2026-12-26' };
    const wrapper = await mountSummary('/routes');

    expect(wrapper.find('.itinevert-summary').exists()).toBe(false);
  });
});
