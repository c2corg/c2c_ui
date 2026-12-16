import { flushPromises, RouterLinkStub, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { defineComponent, h, inject, nextTick } from 'vue';

import YetiView from './YetiView.vue';

import ValidationButton from '@/components/yeti/ValidationButton.vue';
import { YETI_LAYER_PANEL_ID, YETI_MAPLIBRE_KEY } from '@/components/yeti/yeti-maplibre';
import { useYetixStore } from '@/components/yeti/yetix';
import http from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';

// the query of the page (a route page links to the bulletin of its region)
const routeQuery = vi.hoisted(() => ({ value: {} as Record<string, string> }));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({ query: routeQuery.value, params: {}, fullPath: '/yeti' }),
}));
afterEach(() => {
  routeQuery.value = {};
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

describe('YetiView map', () => {
  it('shows the OpenLayers map and its layers panel by default', () => {
    const wrapper = mountView();

    expect(wrapper.findComponent(YetiMapStub).exists()).toBe(true);
    expect(wrapper.find(`#${YETI_LAYER_PANEL_ID}`).exists()).toBe(false);
    expect(wrapper.findComponent({ name: 'SubPanelLayers' }).exists()).toBe(true);
  });

  it('leaves the Layers tab to the shared map when the flag is on, for the next visits too', () => {
    routeQuery.value = { 'yeti-maplibre': '1' };
    const wrapper = mountView();

    expect(wrapper.findComponent(YetiMapStub).exists()).toBe(false);
    expect(wrapper.find(`#${YETI_LAYER_PANEL_ID}`).exists()).toBe(true);
    expect(wrapper.findComponent({ name: 'SubPanelLayers' }).exists()).toBe(false);

    routeQuery.value = {};
    expect(mountView().find(`#${YETI_LAYER_PANEL_ID}`).exists()).toBe(true);
  });
});

describe('YetiView map choice for the panels', () => {
  // a panel that reads what the view gives
  const Panel = defineComponent({
    name: 'SubPanelCourse',
    setup() {
      const maplibre = inject(YETI_MAPLIBRE_KEY, false);
      return () => h('i', { class: 'given' }, String(maplibre));
    },
  });
  const mountWithPanel = () =>
    shallowMount(YetiView, {
      global: {
        config: { globalProperties: { $gettext: (text: string) => text } as never },
        mocks: { $route: { query: {}, params: {}, fullPath: '/yeti' } },
        directives: { translate: {} },
        stubs: {
          YetiMap: YetiMapStub,
          Panel: { template: '<div><slot /></div>' },
          RouterLink: RouterLinkStub,
          SubPanelCourse: Panel,
        },
      },
    });

  it('gives the panels the map it mounted, not the preference as it is when they read it', async () => {
    routeQuery.value = { 'yeti-maplibre': '1' };
    const wrapper = mountWithPanel();
    expect(wrapper.find('.given').text()).toBe('true');
    // another tab turned the flag off since
    window.localStorage.setItem('Yeti.preferences', JSON.stringify({ 'yeti-maplibre': false }));
    await wrapper.vm.$forceUpdate();
    expect(wrapper.find('.given').text()).toBe('true');
    wrapper.unmount();
  });
  it('gives false for the OpenLayers map', () => {
    expect(mountWithPanel().find('.given').text()).toBe('false');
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
