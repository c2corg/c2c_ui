import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { watch } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import DocumentsView from './DocumentsView.vue';
import DisplayModeSwitch from './utils/DisplayModeSwitch.vue';
import PageNavigation from './utils/PageNavigation.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import * as itinevertSearch from '@/js/composables/itinevert-search';
import { getPreferences } from '@/js/vue-plugins/local-storage';

const mountView = async (
  url = '/routes',
  total = 0,
  documents: object[] = [],
  $screen = { isMobile: false, isTablet: false }
) => {
  // what the API service returns: the response once loaded, and then(), which gives the response to its callback and
  // the object back, as ApiData
  const apiData = {
    data: { documents, total },
    then(callback: (loaded: { data: { total: number } }) => void) {
      callback({ data: apiData.data });
      return apiData;
    },
  };
  const getAll = vi.spyOn(c2c.route as DocumentService, 'getAll').mockReturnValue(apiData as never);
  vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockReturnValue(apiData as never);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes', name: 'routes', component: { render: () => null } },
      { path: '/waypoints', name: 'waypoints', component: { render: () => null } },
    ],
  });
  await router.push(url);
  const wrapper = shallowMount(DocumentsView, {
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $screen,
        } as never,
      },
      directives: { translate: {} },
      // the map, resized when its container changes
      stubs: { LazyMapView: { render: () => null, methods: { resize: mapResize } } },
    },
  });
  await flushPromises();
  return { wrapper, router, getAll };
};

const mapResize = vi.fn();

describe('DocumentsView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // the list mode is remembered
    window.localStorage.clear();
    getPreferences('DocumentsView').reload();
  });

  it('shows what the URL says (view=), else the stored view, and writes the view chosen in the URL', async () => {
    getPreferences('DocumentsView').set('route.displayMode', 'map');
    const { wrapper, router, getAll } = await mountView('/routes?act=hiking&view=result');
    const displayModeSwitch = wrapper.findComponent(DisplayModeSwitch);

    expect(displayModeSwitch.props('modelValue')).toBe('result');
    expect(getAll).toHaveBeenCalledWith({ act: 'hiking' });

    displayModeSwitch.vm.$emit('update:modelValue', 'both');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ act: 'hiking' });
    expect(displayModeSwitch.props('modelValue')).toBe('both');

    displayModeSwitch.vm.$emit('update:modelValue', 'map');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ act: 'hiking', view: 'map' });
    expect(getPreferences('DocumentsView').get('route.displayMode')).toBe('map');
    // how the list is shown is not a new search
    expect(getAll).toHaveBeenCalledTimes(1);

    // back to a URL without a view: the stored one
    await router.replace({ query: { act: 'hiking' } });
    await flushPromises();
    expect(displayModeSwitch.props('modelValue')).toBe('map');
  });

  it('ignores an unknown view in the URL', async () => {
    const { wrapper } = await mountView('/routes?view=nope');

    expect(wrapper.findComponent(DisplayModeSwitch).props('modelValue')).toBe('both');
  });

  it('offers to filter with the map, always filters when the results are hidden (without the switch)', async () => {
    const map = async (url: string, isMobile = false) =>
      (await mountView(url, 0, [], { isMobile, isTablet: false })).wrapper.findComponent({ ref: 'mapInstance' });
    const filter = (found: Awaited<ReturnType<typeof map>>) => {
      const attrs = found.vm.$attrs;
      return {
        control: attrs['show-filter-control'],
        forced: attrs['force-filter'],
      };
    };

    expect(filter(await map('/routes'))).toEqual({ control: true, forced: false });
    expect(filter(await map('/routes?view=map'))).toEqual({ control: false, forced: true });
    // the phone layout: the map is hidden under the results
    expect(filter(await map('/routes', true))).toEqual({ control: true, forced: false });
  });

  it('writes the view in the URL before the map is told the results are hidden or shown', async () => {
    // the map writes its bbox in the URL when the filter is forced or released: from the query with the new view
    const { wrapper, router } = await mountView('/routes?act=hiking');
    const displayModeSwitch = wrapper.findComponent(DisplayModeSwitch);
    const seen: unknown[] = [];
    watch(
      () => wrapper.findComponent({ ref: 'mapInstance' }).vm.$attrs['force-filter'],
      () => seen.push(router.currentRoute.value.query.view),
      { flush: 'sync' }
    );

    displayModeSwitch.vm.$emit('update:modelValue', 'map');
    await flushPromises();
    displayModeSwitch.vm.$emit('update:modelValue', 'both');
    await flushPromises();

    expect(seen).toEqual(['map', undefined]);
  });

  it('gives the map the layers of winter when the list is filtered on an activity of winter', async () => {
    const snowOverlays = async (url: string) =>
      (await mountView(url)).wrapper.findComponent({ ref: 'mapInstance' }).vm.$attrs['snow-overlays'];

    expect(await snowOverlays('/routes')).toBe(false);
    expect(await snowOverlays('/routes?act=hiking,rock_climbing')).toBe(false);
    expect(await snowOverlays('/routes?act=hiking,skitouring')).toBe(true);
    // and follows the filter
    const { wrapper, router } = await mountView('/routes?act=hiking');
    await router.replace({ query: { act: 'snowshoeing' } });
    await flushPromises();
    expect(wrapper.findComponent({ ref: 'mapInstance' }).vm.$attrs['snow-overlays']).toBe(true);
  });

  it('reads the routes reachable by public transport once their search is computed', async () => {
    let computed: (value: null) => void = () => {};
    const ensure = vi
      .spyOn(itinevertSearch, 'ensureItinevertSearch')
      .mockImplementation((query) =>
        query.itv ? new Promise((resolve) => (computed = resolve)) : Promise.resolve(null)
      );
    const { wrapper, getAll } = await mountView('/routes?itv=stop_area:1,2026-12-05&itvp=5.715,45.191', 100);

    expect(ensure).toHaveBeenCalledWith(expect.objectContaining({ itv: 'stop_area:1,2026-12-05' }));
    // the listing waits for the search
    expect(getAll).not.toHaveBeenCalled();
    computed(null);
    await flushPromises();
    // the address of the search is for the UI only: not sent to the listing
    expect(getAll).toHaveBeenCalledWith({ itv: 'stop_area:1,2026-12-05' });
    expect(wrapper.findComponent(PageNavigation).props('documents')).toMatchObject({ total: 100 });
  });

  it('asks the listing of a search with the query of that search, not the one of a later search', async () => {
    const computed: Record<string, (value: null) => void> = {};
    vi.spyOn(itinevertSearch, 'ensureItinevertSearch').mockImplementation(
      (query) => new Promise((resolve) => (computed[String(query.itv)] = resolve))
    );
    const { router, getAll } = await mountView('/routes?itv=stop_area:1,2026-12-05', 100);
    await router.replace({ query: { itv: 'stop_area:2,2026-12-05' } });
    await flushPromises();
    computed['stop_area:1,2026-12-05'](null);
    await flushPromises();

    expect(getAll).toHaveBeenCalledTimes(1);
    expect(getAll).toHaveBeenCalledWith({ itv: 'stop_area:1,2026-12-05' });
  });

  it('follows the address of the search alone, without reading the listing again', async () => {
    const ensure = vi.spyOn(itinevertSearch, 'ensureItinevertSearch').mockResolvedValue(null);
    const { router, getAll } = await mountView('/routes?itv=stop_area:1,2026-12-05&itvp=5.715,45.191', 100);
    ensure.mockClear();
    await router.replace({ query: { itv: 'stop_area:1,2026-12-05', itvp: '6.000,45.000' } });
    await flushPromises();

    expect(ensure).toHaveBeenCalledWith(expect.objectContaining({ itvp: '6.000,45.000' }));
    expect(getAll).toHaveBeenCalledTimes(1);
  });

  it('forgets the search when it is left', async () => {
    vi.spyOn(itinevertSearch, 'ensureItinevertSearch').mockResolvedValue(null);
    const reset = vi.spyOn(itinevertSearch, 'resetItinevertSearch');
    const { wrapper } = await mountView('/routes', 100);
    wrapper.unmount();

    expect(reset).toHaveBeenCalled();
  });

  it('shows the pagination below the results, when there are several pages', async () => {
    const { wrapper } = await mountView('/routes', 100);

    expect(wrapper.findComponent(PageNavigation).props('documents')).toMatchObject({ total: 100 });
  });

  it('goes to the page an offset in the middle of a page belongs to, before loading it', async () => {
    const { router, getAll } = await mountView('/routes?offset=45', 100);

    expect(router.currentRoute.value.query).toEqual({ offset: '30', limit: '30' });
    expect(getAll).toHaveBeenCalledTimes(1);
    expect(getAll).toHaveBeenCalledWith({ offset: '30', limit: '30' });
  });

  it('goes to the last page when the offset is past the results', async () => {
    const { router } = await mountView('/routes?offset=240&limit=30', 45);

    expect(router.currentRoute.value.query).toEqual({ offset: '30', limit: '30' });
  });

  it('does not send the settings of the map to the API, nor reload the results when they change', async () => {
    const { router, getAll } = await mountView('/routes?act=hiking&layer=ign&overlays=outing', 100);

    expect(getAll).toHaveBeenCalledTimes(1);
    expect(getAll).toHaveBeenCalledWith({ act: 'hiking' });

    await router.replace({ query: { act: 'hiking', layer: 'esri', slopes: 'ign' } });
    await flushPromises();
    expect(getAll).toHaveBeenCalledTimes(1);

    await router.replace({ query: { act: 'skitouring', layer: 'esri' } });
    await flushPromises();
    expect(getAll).toHaveBeenCalledTimes(2);
    expect(getAll).toHaveBeenLastCalledWith({ act: 'skitouring' });
  });

  it('switches between the map and the results with a button on mobile', async () => {
    const { wrapper } = await mountView('/routes', 0, [], { isMobile: true, isTablet: false });
    const toggle = () => wrapper.find('button[title="Show the map"], button[title="Show results"]');

    expect(toggle().attributes('title')).toBe('Show the map');
    await toggle().trigger('click');
    // the view is written in the URL first
    await flushPromises();
    expect(wrapper.find('.result-section').classes()).toContain('mobile-mode-map');
    expect(toggle().attributes('title')).toBe('Show results');
  });

  describe('documents on the map while a search loads', () => {
    // a search whose response is given when the test wants it (an ApiData, as the API services return)
    const pendingSearch = () => {
      let respond!: (documents: object[] | Error) => void;
      const apiData = new ApiData(
        new Promise<never>((resolve, reject) => {
          respond = (documents) =>
            documents instanceof Error
              ? reject(documents)
              : resolve({ data: { documents, total: documents.length } } as never);
        })
      );
      return { apiData: apiData as never, respond };
    };
    const shownOnMap = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) =>
      wrapper.findComponent({ ref: 'mapInstance' }).vm.$attrs.documents as { document_id: number }[];
    const ids = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) =>
      shownOnMap(wrapper).map((document) => document.document_id);

    it('keeps the documents of the previous search until those of the new one come', async () => {
      const { wrapper, router, getAll } = await mountView('/routes?act=hiking', 2, [
        { document_id: 1 },
        { document_id: 2 },
      ]);
      expect(ids(wrapper)).toEqual([1, 2]);

      const next = pendingSearch();
      getAll.mockReturnValue(next.apiData);
      await router.replace({ query: { act: 'skitouring' } });
      await flushPromises();

      // loading: the results show it, the map does not blink
      expect(wrapper.findComponent({ name: 'SkeletonCard' }).exists()).toBe(true);
      expect(ids(wrapper)).toEqual([1, 2]);

      next.respond([{ document_id: 3 }]);
      await flushPromises();
      expect(ids(wrapper)).toEqual([3]);
      expect(wrapper.findComponent({ name: 'SkeletonCard' }).exists()).toBe(false);
    });

    it('ignores the response of a search replaced by another one', async () => {
      const { wrapper, router, getAll } = await mountView('/routes?act=hiking', 1, [{ document_id: 1 }]);
      const slow = pendingSearch();
      const fast = pendingSearch();

      getAll.mockReturnValue(slow.apiData);
      await router.replace({ query: { act: 'skitouring' } });
      await flushPromises();
      getAll.mockReturnValue(fast.apiData);
      await router.replace({ query: { act: 'alpineclimbing' } });
      await flushPromises();

      fast.respond([{ document_id: 3 }]);
      await flushPromises();
      expect(ids(wrapper)).toEqual([3]);

      // the first search answers last: it is not the page's any more
      slow.respond([{ document_id: 2 }]);
      await flushPromises();
      expect(ids(wrapper)).toEqual([3]);
      // nor the results
      expect(wrapper.findComponent(PageNavigation).props('documents')).toMatchObject({
        documents: [{ document_id: 3 }],
      });
    });

    it('empties the map when a search fails', async () => {
      const { wrapper, router, getAll } = await mountView('/routes?act=hiking', 1, [{ document_id: 1 }]);
      const next = pendingSearch();
      getAll.mockReturnValue(next.apiData);
      await router.replace({ query: { act: 'skitouring' } });
      await flushPromises();
      expect(ids(wrapper)).toEqual([1]);

      next.respond(new Error('500'));
      await flushPromises();
      expect(ids(wrapper)).toEqual([]);
    });

    it('does not keep the documents of another type', async () => {
      const { wrapper, router } = await mountView('/routes', 1, [{ document_id: 1 }]);
      const next = pendingSearch();
      vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockReturnValue(next.apiData);

      await router.replace('/waypoints');
      await flushPromises();
      expect(ids(wrapper)).toEqual([]);

      next.respond([{ document_id: 4 }]);
      await flushPromises();
      expect(ids(wrapper)).toEqual([4]);
    });
  });

  describe('splitter between the results and the map', () => {
    const stored = () => JSON.parse(window.localStorage.getItem('DocumentsView.preferences') ?? '{}');
    const store = (data: object) => {
      window.localStorage.setItem('DocumentsView.preferences', JSON.stringify(data));
      getPreferences('DocumentsView').reload();
    };

    it('is only on desktop', async () => {
      expect((await mountView()).wrapper.find('[role="separator"]').exists()).toBe(true);
      expect(
        (await mountView('/routes', 0, [], { isMobile: false, isTablet: true })).wrapper
          .find('[role="separator"]')
          .exists()
      ).toBe(false);
    });

    it('keeps the widths of the Bulma classes until a width is chosen', async () => {
      const { wrapper } = await mountView();

      expect(wrapper.find('.documents-container').classes()).toContain('is-8');
      expect(wrapper.find('.documents-container').classes()).not.toContain('has-custom-width');
    });

    it('gives the results the stored width of the cards or of the list, within the limits', async () => {
      store({ resultsGridWidth: 40, resultsListWidth: 95 });
      const { wrapper } = await mountView();
      const container = () => wrapper.find<HTMLElement>('.documents-container');

      expect(container().classes()).toContain('has-custom-width');
      expect(container().element.style.getPropertyValue('--results-width')).toBe('40%');
      expect(wrapper.find('[role="separator"]').attributes('aria-valuenow')).toBe('40');

      await wrapper.find('.header-right > span.has-cursor-pointer').trigger('click');
      expect(container().element.style.getPropertyValue('--results-width')).toBe('75%');
    });

    it('changes the width with the arrow keys, and stores it', async () => {
      store({ resultsGridWidth: 50 });
      const { wrapper } = await mountView();
      const separator = wrapper.find('[role="separator"]');

      await separator.trigger('keydown', { key: 'ArrowRight' });
      await separator.trigger('keydown', { key: 'ArrowRight' });
      await separator.trigger('keydown', { key: 'ArrowLeft' });

      expect(separator.attributes('aria-valuenow')).toBe('52');
      expect(stored()).toEqual({ resultsGridWidth: 52 });
    });

    it('follows the pointer when dragged, and stores the width when dropped', async () => {
      const { wrapper } = await mountView();
      const rect = (left: number, right: number) => ({ left, right, width: right - left }) as DOMRect;
      vi.spyOn(wrapper.find('.result-section').element, 'getBoundingClientRect').mockReturnValue(rect(0, 1000));
      vi.spyOn(wrapper.find('.documents-container').element, 'getBoundingClientRect').mockReturnValue(rect(0, 600));
      const separator = wrapper.find('[role="separator"]');
      // jsdom has no active pointer, so a real pointer capture throws
      vi.spyOn(separator.element, 'setPointerCapture').mockReturnValue(undefined);
      const pointer = async (type: string, clientX = 0) => {
        separator.element.dispatchEvent(new MouseEvent(type, { button: 0, clientX }));
        await flushPromises();
      };

      // grabbed 4px right of the edge of the results
      await pointer('pointerdown', 604);
      await pointer('pointermove', 304);
      expect(wrapper.find('.result-section').classes()).toContain('is-resizing');
      expect(wrapper.find<HTMLElement>('.documents-container').element.style.getPropertyValue('--results-width')).toBe(
        '30%'
      );
      await vi.waitFor(() => expect(mapResize).toHaveBeenCalled());
      await pointer('pointermove', 100);
      await pointer('pointerup');

      expect(wrapper.find('.result-section').classes()).not.toContain('is-resizing');
      expect(stored()).toEqual({ resultsGridWidth: 25 });
    });

    it('goes back to the default width on double click', async () => {
      store({ resultsGridWidth: 40, resultsListWidth: 60 });
      const { wrapper } = await mountView();

      await wrapper.find('[role="separator"]').trigger('dblclick');

      expect(wrapper.find('.documents-container').classes()).not.toContain('has-custom-width');
      expect(stored()).toEqual({ resultsListWidth: 60 });
    });

    it('shows one card per row when the results are narrow', async () => {
      store({ resultsGridWidth: 30 });
      const observers: ResizeObserverCallback[] = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: ResizeObserverCallback) {
            observers.push(callback);
          }
          observe() {}
          disconnect() {}
        }
      );
      const { wrapper } = await mountView('/routes', 2, [{ document_id: 1 }, { document_id: 2 }]);
      vi.spyOn(wrapper.find('.result-section').element, 'clientWidth', 'get').mockReturnValue(1500);
      vi.spyOn(wrapper.find<HTMLElement>('.documents-container').element, 'offsetWidth', 'get').mockReturnValue(450);
      observers.forEach((callback) => callback([], {} as ResizeObserver));
      await flushPromises();

      expect(wrapper.find('.card-container').classes()).toContain('is-full');
      expect(wrapper.find('.card-container').classes()).not.toContain('is-half-desktop');
      vi.unstubAllGlobals();
    });
  });
});
