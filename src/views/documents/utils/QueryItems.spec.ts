import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, type Component } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import AssociationQueryItem from './AssociationQueryItem.vue';
import QueryItem from './QueryItem.vue';
import QueryItems from './QueryItems.vue';
import QueryTags from './QueryTags.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

const waypoints = c2c.waypoint as DocumentService;
const routes = c2c.route as DocumentService;
const articles = c2c.article as DocumentService;

// a menu always open, with its items
const OpenMenu = defineComponent({
  render() {
    return h('div', this.$slots.default?.());
  },
});

const mountItems = async (path: string, stubs: Record<string, boolean | Component> = {}) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/outings', name: 'outings', component: { render: () => h('div') } },
      { path: '/articles', name: 'articles', component: { render: () => h('div') } },
      { path: '/waypoints', name: 'waypoints', component: { render: () => h('div') } },
    ],
  });
  await router.push(path);

  const wrapper = shallowMount(QueryItems, {
    global: {
      plugins: [router],
      stubs,
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $documentUtils: { getDocumentType: (type: string) => ({ w: 'waypoint', r: 'route', c: 'article' })[type] },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, router };
};

describe('QueryItems', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the documents of the association filters once for all the lists', async () => {
    const get = vi
      .spyOn(waypoints, 'get')
      .mockImplementation(
        (id) => Promise.resolve({ data: { document_id: id, type: 'w', title: 'Aiguille' } }) as never
      );

    const { wrapper } = await mountItems('/outings?w=501');
    const loaded = wrapper.emitted('documents-load')!.at(-1)![0] as { document_id: number; loading: boolean }[];
    expect(loaded).toMatchObject([{ document_id: 501, loading: false, title: 'Aiguille' }]);

    await mountItems('/outings?w=501');
    expect(get).toHaveBeenCalledOnce();
  });

  it('keeps the public transport filter while it is set, whatever the waypoint types chosen', async () => {
    const shown = async (path: string) => {
      const { wrapper } = await mountItems(path, { DropdownButton: OpenMenu });
      return wrapper.findAllComponents(QueryItem).map((item) => item.props('field').name);
    };
    expect(await shown('/waypoints?wtyp=summit&rtp=true')).toContain('public_transport_access');
    expect(await shown('/waypoints?wtyp=summit')).not.toContain('public_transport_access');
  });

  it('adds and removes association filters in the URL', async () => {
    vi.spyOn(waypoints, 'get').mockImplementation((id) => Promise.resolve({ data: { document_id: id } }) as never);
    const getRoute = vi
      .spyOn(routes, 'get')
      .mockImplementation((id) => Promise.resolve({ data: { document_id: id } }) as never);
    const { wrapper, router } = await mountItems('/outings?w=601');

    wrapper.findComponent(AssociationQueryItem).vm.$emit('add', { type: 'w', document_id: 602 });
    await flushPromises();
    expect(router.currentRoute.value.query.w).toBe('601,602');

    wrapper.findComponent(AssociationQueryItem).vm.$emit('add', { type: 'r', document_id: 7 });
    await flushPromises();
    expect(router.currentRoute.value.query.r).toBe('7');
    expect(getRoute).toHaveBeenCalledWith(7);
  });

  it('shows the article filter of the outings of an article', async () => {
    const get = vi
      .spyOn(articles, 'get')
      .mockImplementation(
        (id) => Promise.resolve({ data: { document_id: id, type: 'c', title: 'By fair means' } }) as never
      );

    const { wrapper } = await mountItems('/outings?c=1943275');
    const loaded = wrapper.emitted('documents-load')!.at(-1)![0] as { document_id: number; loading: boolean }[];
    expect(loaded).toMatchObject([{ document_id: 1943275, loading: false, title: 'By fair means' }]);
    expect(get).toHaveBeenCalledWith(1943275);
  });

  it('removes a filter whose document is still loading', async () => {
    vi.spyOn(articles, 'get').mockImplementation(() => new Promise(() => {}) as never);
    const { wrapper, router } = await mountItems('/outings?c=1943276');

    const [tag] = wrapper.findAllComponents(QueryTags)[0].props('documents') as { loading: boolean }[];
    expect(tag).toMatchObject({ document_id: 1943276, loading: true });
    wrapper.findAllComponents(QueryTags)[0].vm.$emit('remove', tag);
    await flushPromises();

    expect(router.currentRoute.value.query.c).toBeUndefined();
  });

  it('shows the title of a filter once its document is loaded, the first time', async () => {
    let resolve: (value: unknown) => void = () => {};
    vi.spyOn(waypoints, 'get').mockImplementation(() => new Promise((r) => (resolve = r)) as never);
    // the tags rendered, with their document title
    const { wrapper } = await mountItems('/outings?w=1947801', { QueryTags: false });
    const tag = () => wrapper.findAllComponents(QueryTags)[0].find('.tag');
    expect(tag().text()).toBe('1947801');

    resolve({ data: { document_id: 1947801, type: 'w', title: 'Ouvertures 2019' } });
    await flushPromises();

    expect(tag().text()).not.toContain('1947801');
    expect(tag().find('document-title-stub').exists()).toBe(true);
  });

  it('has no multi-criteria menu on mobile for a list without association filters', async () => {
    // the menus of the mobile toolbar, but its "more" menu
    const multiSearch = (wrapper: Awaited<ReturnType<typeof mountItems>>['wrapper']) =>
      wrapper.findAll('dropdown-button-stub.is-hidden-tablet:not(.is-pulled-right)');

    expect(multiSearch((await mountItems('/outings')).wrapper)).toHaveLength(1);
    // its menu would open empty: a blank box over the first result
    expect(multiSearch((await mountItems('/articles')).wrapper)).toHaveLength(0);
  });
});
