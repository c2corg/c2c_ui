import { flushPromises, RouterLinkStub, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { defineComponent, nextTick } from 'vue';

import YetiView from './YetiView.vue';

import ValidationButton from '@/components/yeti/ValidationButton.vue';
import { YETI_LAYER_PANEL_ID } from '@/components/yeti/yeti-map-settings';
import { useYetixStore } from '@/components/yeti/yetix';
import http from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

// the query of the page (a link to a tab, or to the bulletin of a region), and what the view writes in it
const routeQuery = vi.hoisted(() => ({ value: {} as Record<string, string> }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({ name: 'yeti', query: routeQuery.value, params: {}, hash: '', fullPath: '/yeti' }),
  useRouter: () => ({ replace, currentRoute: { value: {} }, afterEach: () => () => {} }),
}));
afterEach(() => {
  routeQuery.value = {};
  replace.mockReset();
  window.localStorage.clear();
});

// the store of each test, in the Pinia src/test-setup.ts activates
let Yetix: ReturnType<typeof useYetixStore>;
beforeEach(() => {
  Yetix = useYetixStore();
});

// the map gives the extent sent to YETI
const YetiMapStub = defineComponent({
  name: 'YetiMap',
  setup(_, { expose }) {
    expose({ getExtent: () => [650000, 5750000, 652000, 5752000] });
    return () => null;
  },
});

const mountView = ($route = { query: {}, params: {}, fullPath: '/yeti' }) =>
  shallowMount(YetiView, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      mocks: { $route },
      directives: { translate: {} },
      // the panels hold the validation buttons
      stubs: { YetiMap: YetiMapStub, Panel: { template: '<div><slot /></div>' }, RouterLink: RouterLinkStub },
    },
  });

describe('YetiView FAQ link', () => {
  it('keeps the query of the page out of the FAQ path', () => {
    const wrapper = mountView({ query: { bulletin: 'FR-03' }, params: {}, fullPath: '/yeti?bulletin=FR-03' });

    const faqLink = wrapper.findAllComponents(RouterLinkStub).find((link) => link.classes('yetitabs-link'));
    expect(faqLink?.props('to')).toEqual({ name: 'yeti', params: { page: 'faq' }, query: { bulletin: 'FR-03' } });
  });
});

describe('YetiView disclaimer', () => {
  beforeEach(() => window.localStorage.clear());

  const disclaimerShown = (wrapper: ReturnType<typeof mountView>) => wrapper.find('.yeti-overlay form').exists();

  it('keeps the disclaimer accepted in the synced preferences', async () => {
    const wrapper = mountView();
    expect(disclaimerShown(wrapper)).toBe(true);

    await wrapper.find('.yeti-overlay form').trigger('submit');

    expect(disclaimerShown(wrapper)).toBe(false);
    expect(useSyncedPreferencesStore().get('yeti.disclaimer_accepted')).toBe(true);
  });

  it('hides the disclaimer accepted on another device', async () => {
    const wrapper = mountView();

    useSyncedPreferencesStore().set('yeti.disclaimer_accepted', true);
    await nextTick();

    expect(disclaimerShown(wrapper)).toBe(false);
  });

  it('moves the disclaimer accepted on this device only to the synced preferences', () => {
    getPreferences('Yeti').set('yeti-disclaimer', 'validated');

    const wrapper = mountView();

    expect(disclaimerShown(wrapper)).toBe(false);
    expect(useSyncedPreferencesStore().get('yeti.disclaimer_accepted')).toBe(true);
    getPreferences('Yeti').reload();
    expect(getPreferences('Yeti').get('yeti-disclaimer')).toBeUndefined();
  });
});

describe('YetiView tabs', () => {
  it('shows the tabs once loaded', () => {
    mountView();

    expect((Yetix.tabs as { id: string }[]).map((tab) => tab.id)).toEqual(['layer', 'risk', 'route', 'meteo']);
  });

  it('opens the bulletin a route page links to', async () => {
    routeQuery.value = { bulletin: 'FR-03' };
    // jsdom does not scroll
    Element.prototype.scrollIntoView = vi.fn();
    mountView();
    await flushPromises();

    expect(Yetix.selectedBulletin).toEqual({ regionId: 'FR-03', name: '' });
    expect((Yetix.tabs as { id: string }[]).map((tab) => tab.id)).toContain('bulletin');
  });

  it('shows the tab of the bulletin again when the same region is clicked from another tab', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    mountView();
    const bulletin = { regionId: 'FR-03', name: 'Mont Blanc' };
    Yetix.setSelectedBulletin({ ...bulletin });
    await flushPromises();
    expect(Yetix.activeTab).toBe(4);

    Yetix.setActiveTab(1);
    Yetix.setSelectedBulletin({ ...bulletin });
    await flushPromises();
    expect(Yetix.activeTab).toBe(4);
  });

  it('ignores a bulletin that is no region id', () => {
    routeQuery.value = { bulletin: '<script>' };
    mountView();

    expect(Yetix.selectedBulletin).toBeNull();
  });

  it('counts the drawn route on its tab', async () => {
    mountView();

    Yetix.setFeatures([
      [
        [0, 0, 0],
        [1, 1, 0],
      ],
    ]);
    await nextTick();

    const routeTab = (Yetix.tabs as { id: string; counter?: { text: unknown } }[]).find((tab) => tab.id === 'route');
    expect(routeTab?.counter?.text).toBe(1);
  });
});

describe('YetiView tab in the URL', () => {
  const activeTabId = () => (Yetix.tabs as { id: string }[])[Yetix.activeTab].id;
  const writtenQuery = () => replace.mock.lastCall?.[0].query;

  it('opens the tab of a shared link', () => {
    routeQuery.value = { tab: 'meteo' };
    mountView();

    expect(activeTabId()).toBe('meteo');
    expect(replace).not.toHaveBeenCalled();
  });

  it('opens the first tab for an unknown one', () => {
    routeQuery.value = { tab: 'nope' };
    mountView();

    expect(activeTabId()).toBe('layer');
  });

  it('writes the tab chosen, keeping the rest of the query', async () => {
    routeQuery.value = { bbox: '1,2,3,4' };
    mountView();

    Yetix.setActiveTab(1);
    await flushPromises();

    expect(writtenQuery()).toEqual({ bbox: '1,2,3,4', tab: 'risk' });
  });

  it('writes nothing for the first tab', async () => {
    routeQuery.value = { tab: 'risk' };
    mountView();

    Yetix.setActiveTab(0);
    await flushPromises();

    expect(writtenQuery()).toEqual({});
  });

  it('writes the region of the bulletin whose tab is open', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    routeQuery.value = { tab: 'risk' };
    mountView();

    Yetix.setSelectedBulletin({ regionId: 'FR-03', name: 'Mont Blanc' });
    await flushPromises();

    expect(writtenQuery()).toEqual({ bulletin: 'FR-03' });
  });
});

describe('YetiView map', () => {
  it('shows the shared map, and leaves the Layers tab to it', () => {
    const wrapper = mountView();

    expect(wrapper.findComponent(YetiMapStub).exists()).toBe(true);
    expect(wrapper.find(`#${YETI_LAYER_PANEL_ID}`).exists()).toBe(true);
  });
});

describe('YetiView compute', () => {
  afterEach(() => vi.restoreAllMocks());

  const mountReadyView = async () => {
    const wrapper = mountView();
    Yetix.setMapZoom(14);
    Yetix.setBra('high', 2);
    Yetix.setMethod('type', 'mrd');
    await nextTick();
    return wrapper;
  };

  it('sends the danger and the method of the form to YETI', async () => {
    const get = vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: 'image' }));
    const wrapper = await mountReadyView();

    wrapper.findComponent(ValidationButton).vm.$emit('click');
    await flushPromises();

    const url = get.mock.calls[0][0];
    expect(url).toContain('methode=mrd;');
    expect(url).toContain('risque_haut=2;risque_bas=2;seuil_alti=0');
    expect(Yetix.yetiData).toBe('image');
  });

  it('tells the service is inactive when it does not answer', async () => {
    // a network error has no response
    vi.spyOn(http, 'get').mockRejectedValue(new Error('Network Error'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const wrapper = await mountReadyView();

    wrapper.findComponent(ValidationButton).vm.$emit('click');
    await flushPromises();

    expect(alert).toHaveBeenCalledWith('YETI Service: Service is inactive right now');
  });

  it('shows the error text of a rejected request', async () => {
    vi.spyOn(http, 'get').mockRejectedValue({
      response: {
        status: 400,
        data: '<ExceptionReport><Exception><ExceptionText>Bad bbox</ExceptionText></Exception></ExceptionReport>',
      },
    });
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const wrapper = await mountReadyView();

    wrapper.findComponent(ValidationButton).vm.$emit('click');
    await flushPromises();

    expect(alert).toHaveBeenCalledWith('YETI Service: Bad bbox');
  });
});
