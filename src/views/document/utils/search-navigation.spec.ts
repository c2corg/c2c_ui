import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';
import { createRouter, createWebHistory, useRoute } from 'vue-router';

import SearchNavigationArrows from './SearchNavigationArrows.vue';
import SearchNavigationBox from './boxes/SearchNavigationBox.vue';
import { provideSearchNavigation } from './search-navigation';

import DocumentLink from '@/components/generics/links/DocumentLink.vue';
import { readSearchContext, saveSearchContext, SEARCH_CONTEXT_STATE, type SearchContext } from '@/js/search-context';

const getAll = vi.hoisted(() => vi.fn());
vi.mock('@/js/apis/c2c', () => ({ default: { route: { getAll } } }));

const doc = (document_id: number) => ({
  document_id,
  type: 'r',
  locales: [{ lang: 'fr', title: `Voie ${document_id}` }],
});
const docs = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => doc(from + i));

const store = (fields: Partial<SearchContext> = {}) =>
  saveSearchContext({
    id: 'a',
    documentType: 'route',
    query: { w: '5' },
    documents: docs(1, 3),
    start: 0,
    end: 3,
    total: 3,
    ...fields,
  });

const Page = defineComponent({
  setup() {
    const route = useRoute();
    provideSearchNavigation(
      () => Number(route.params.id),
      computed(() => route.name === 'route')
    );
    return () => [h(SearchNavigationArrows), h(SearchNavigationBox)];
  },
});

async function mountAt(path: string, searchContext?: string) {
  // without the state of the page before
  window.history.replaceState(null, '', '/');
  const component = { render: () => null };
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/routes', name: 'routes', component },
      { path: '/routes/:id(\\d+)/:lang?', name: 'route', component },
      { path: '/routes/version/:id', name: 'route-version', component },
    ],
  });
  await router.push({ path, ...(searchContext ? { state: { [SEARCH_CONTEXT_STATE]: searchContext } } : {}) });
  const wrapper = mount(Page, {
    global: {
      plugins: [router],
      components: {
        DocumentLink,
        DocumentTitle: { props: ['document'], template: '<i>{{ document.document_id }}</i>' },
      },
      stubs: { FaIcon: true },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $language: { current: 'fr' },
          $documentUtils: {
            getDocumentType: () => 'route',
            getDocumentTitle: () => 'Voie',
            getLocaleSmart: () => null,
          },
        } as never,
      },
    },
  });
  await flushPromises();
  const arrow = (label: string) => wrapper.find(`.search-navigation a[aria-label="${label}"]`);
  const shown = () => wrapper.findAll('.result').map((result) => Number(result.text()));
  return { wrapper, router, arrow, shown };
}

beforeEach(() => {
  window.sessionStorage.clear();
  getAll.mockReset();
});

describe('the navigation in the search of a document', () => {
  it('goes through the results without any request', async () => {
    store();
    const { wrapper, router, arrow, shown } = await mountAt('/routes/1', 'a');

    expect(arrow('Previous result').exists()).toBe(false);
    expect(shown()).toEqual([1, 2, 3]);
    expect(wrapper.find('.is-current').text()).toBe('1');
    expect(wrapper.find('.show-search a').attributes('href')).toBe('/routes?w=5');

    await arrow('Next result').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe('/routes/2');
    expect(arrow('Previous result').attributes('href')).toBe('/routes/1');
    expect(arrow('Next result').attributes('href')).toBe('/routes/3');
    expect(wrapper.find('.is-current').text()).toBe('2');
    expect(getAll).not.toHaveBeenCalled();
  });

  it('asks for the next page at the end of the snapshot, and stores it', async () => {
    store({ total: 5 });
    getAll.mockResolvedValue({ data: { documents: docs(1, 5), total: 5 } });
    const { router, arrow } = await mountAt('/routes/2', 'a');
    expect(getAll).not.toHaveBeenCalled();

    await arrow('Next result').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.params.id).toBe('3');
    expect(getAll).toHaveBeenCalledExactlyOnceWith({ w: '5', offset: 0, limit: 33 });
    expect(arrow('Next result').attributes('href')).toBe('/routes/4');
    expect(readSearchContext('a')).toMatchObject({ end: 5, documents: docs(1, 5) });
  });

  it('asks for the previous page at the start of the snapshot', async () => {
    store({ start: 30, end: 33, total: 33 });
    getAll.mockResolvedValue({ data: { documents: [...docs(101, 130), ...docs(1, 3)], total: 33 } });
    const { arrow } = await mountAt('/routes/1', 'a');

    expect(getAll).toHaveBeenCalledExactlyOnceWith({ w: '5', offset: 0, limit: 35 });
    expect(arrow('Previous result').attributes('href')).toBe('/routes/130');
  });

  it('goes on when a page only has documents already there', async () => {
    store({ end: 0, total: 4 });
    getAll
      .mockResolvedValueOnce({ data: { documents: docs(1, 3), total: 4 } })
      .mockResolvedValueOnce({ data: { documents: docs(4, 4), total: 4 } });
    const { arrow } = await mountAt('/routes/3', 'a');

    expect(getAll.mock.calls.map(([params]) => params.offset)).toEqual([0, 0]);
    expect(arrow('Next result').attributes('href')).toBe('/routes/4');
  });

  // the search, as the API gives it now
  const serve = (now: ReturnType<typeof docs>) =>
    getAll.mockImplementation(({ offset, limit }: { offset: number; limit: number }) =>
      Promise.resolve({ data: { documents: now.slice(offset, offset + limit), total: now.length } })
    );

  it.each([1, 20])('skips no result after the list once %i were removed before', async (removed) => {
    store({ documents: docs(31, 60), start: 30, end: 60, total: 90 });
    serve(docs(1 + removed, 90));
    const { arrow } = await mountAt('/routes/60', 'a');

    expect(arrow('Next result').attributes('href')).toBe('/routes/61');
    expect(getAll).toHaveBeenCalledTimes(removed > 5 ? 2 : 1);
  });

  it.each([1, 20])('skips no result before the list once %i were added', async (added) => {
    store({ documents: docs(31, 60), start: 30, end: 60, total: 90 });
    serve([...docs(101, 100 + added), ...docs(1, 90)]);
    const { arrow } = await mountAt('/routes/31', 'a');

    expect(arrow('Previous result').attributes('href')).toBe('/routes/30');
    expect(getAll).toHaveBeenCalledTimes(added > 5 ? 2 : 1);
  });

  it('is not cut short by two answers for the same page (back and forth at the edge)', async () => {
    store({ documents: docs(1, 30), end: 30, total: 90 });
    const answers: (() => void)[] = [];
    getAll.mockImplementation(({ offset, limit }: { offset: number; limit: number }) => {
      const data = { documents: docs(1, 90).slice(offset, offset + limit), total: 90 };
      return new Promise((resolve) => answers.push(() => resolve({ data })));
    });
    const { router } = await mountAt('/routes/30', 'a');
    for (const id of [29, 30]) {
      await router.push({ path: `/routes/${id}`, state: { [SEARCH_CONTEXT_STATE]: 'a' } });
      await flushPromises();
    }
    for (const answer of answers) {
      answer();
      await flushPromises();
    }

    expect(readSearchContext('a')).toMatchObject({ end: 60, total: 90 });
  });

  it('knows of the results added to the search from the page before the list', async () => {
    store({ documents: docs(31, 60), start: 30, end: 60, total: 60 });
    serve(docs(1, 90));
    await mountAt('/routes/31', 'a');

    expect(readSearchContext('a')).toMatchObject({ start: 0, end: 60, total: 90 });
  });

  it('still reaches the results after the list when the page before it tells of a shorter search', async () => {
    store({ documents: docs(31, 60), start: 30, end: 60, total: 90 });
    // 58 results, less than the end of the list
    serve(docs(33, 90));
    const { arrow } = await mountAt('/routes/31', 'a');
    expect(arrow('Previous result').exists()).toBe(false);
    expect((await mountAt('/routes/60', 'a')).arrow('Next result').attributes('href')).toBe('/routes/61');
  });

  it('does not put results before the list that are after it', async () => {
    store({ documents: docs(61, 63), start: 60, end: 63, total: 63 });
    serve(docs(1, 65));
    const { arrow } = await mountAt('/routes/61', 'a');

    expect(arrow('Previous result').attributes('href')).toBe('/routes/60');
    expect((await mountAt('/routes/63', 'a')).arrow('Next result').attributes('href')).toBe('/routes/64');
  });

  it('does not put results after the list that are before it', async () => {
    store({ documents: docs(31, 60), start: 30, end: 60, total: 90 });
    serve([...docs(101, 132), ...docs(1, 90)]);
    const { arrow } = await mountAt('/routes/60', 'a');

    expect(arrow('Next result').attributes('href')).toBe('/routes/61');
  });

  it('does not store the answer to a view that was left, over what the next one stored', async () => {
    store({ documents: docs(1, 30), end: 30, total: 90 });
    let answer = () => {};
    getAll.mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({ data: { documents: docs(26, 60), total: 90 } })))
    );
    const { wrapper } = await mountAt('/routes/30', 'a');
    wrapper.unmount();

    serve(docs(1, 90));
    await mountAt('/routes/30', 'a');
    await mountAt('/routes/60', 'a');
    expect(readSearchContext('a')).toMatchObject({ end: 90 });
    answer();
    await flushPromises();

    expect(readSearchContext('a')).toMatchObject({ end: 90 });
  });

  it.each([
    ['is empty now', []],
    ['has nothing in common with the list any more', docs(1001, 1400)],
  ])('stops at the edges of the list when the search %s', async (_, now) => {
    for (const [path, edge] of [
      ['/routes/301', 'Previous result'],
      ['/routes/330', 'Next result'],
    ]) {
      getAll.mockReset();
      store({ documents: docs(301, 330), start: 300, end: 330, total: 400 });
      serve(now);
      const { arrow } = await mountAt(path, 'a');

      // the page, and the wider one
      expect(getAll).toHaveBeenCalledTimes(2);
      expect(arrow(edge).exists()).toBe(false);
      expect(readSearchContext('a')?.documents).toHaveLength(30);
    }
  });

  it('keeps the arrow disabled when the request fails', async () => {
    store({ total: 5 });
    // as ApiData.then(): the error is not thrown
    getAll.mockReturnValue({ then: () => undefined });
    const { arrow } = await mountAt('/routes/3', 'a');

    expect(getAll).toHaveBeenCalledOnce();
    expect(arrow('Next result').exists()).toBe(false);
    expect(arrow('Previous result').exists()).toBe(true);
  });

  it('shows the results around the document', async () => {
    store({ documents: docs(1, 30), end: 30, total: 30 });
    expect((await mountAt('/routes/15', 'a')).shown()).toEqual(docs(10, 20).map((d) => d.document_id));
    expect((await mountAt('/routes/2', 'a')).shown()).toEqual(docs(1, 11).map((d) => d.document_id));
    expect((await mountAt('/routes/29', 'a')).shown()).toEqual(docs(20, 30).map((d) => d.document_id));
  });

  it('has no link to a search for a list that is not one', async () => {
    store({ query: null });
    const { wrapper } = await mountAt('/routes/1', 'a');

    expect(wrapper.find('.result').exists()).toBe(true);
    expect(wrapper.find('.show-search').exists()).toBe(false);
  });

  it('shows nothing without a context, for a document out of it, alone in it, and in a version', async () => {
    store();
    store({ id: 'alone', documents: docs(1, 1), end: 1, total: 1 });
    for (const [path, id] of [
      ['/routes/1', undefined],
      ['/routes/1', 'forgotten'],
      ['/routes/9', 'a'],
      ['/routes/1', 'alone'],
      ['/routes/version/1', 'a'],
    ] as const) {
      const { wrapper } = await mountAt(path, id);
      expect(wrapper.find('.search-navigation, .box').exists(), `${path} ${id}`).toBe(false);
    }
    expect(getAll).not.toHaveBeenCalled();
  });
});
