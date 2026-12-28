import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import {
  adjacentPage,
  completeResults,
  isJoined,
  MAX_CONTEXTS,
  readSearchContext,
  saveSearchContext,
  SEARCH_CONTEXT_STATE,
  STORAGE_KEY,
  withMergedDocument,
  withPage,
  type SearchContext,
} from './search-context';

import SearchResults from '@/components/SearchResults.vue';
import DocumentLink from '@/components/generics/links/DocumentLink.vue';

const outing = (document_id: number) => ({
  document_id,
  type: 'o',
  locales: [{ lang: 'fr', title: `n° ${document_id}` }],
});

const context = (fields: Partial<SearchContext> = {}): SearchContext => ({
  id: 'a',
  documentType: 'outing',
  query: { act: 'hiking' },
  documents: [outing(31), outing(32)],
  start: 30,
  end: 32,
  total: 100,
  ...fields,
});

beforeEach(() => {
  window.sessionStorage.clear();
  // the entry of the test before
  window.history.replaceState(null, '', '/');
});

describe('the stored contexts', () => {
  it('reads what it stored, and only the last ones', () => {
    for (let i = 0; i <= MAX_CONTEXTS; i++) {
      saveSearchContext(context({ id: String(i) }));
    }

    expect(readSearchContext('0')).toBeNull();
    expect(readSearchContext('1')).toEqual(context({ id: '1' }));
    expect(readSearchContext(String(MAX_CONTEXTS))).not.toBeNull();
    expect(readSearchContext(undefined)).toBeNull();
  });

  it('ignores a storage that is refused, or that holds something else', () => {
    window.sessionStorage.setItem(STORAGE_KEY, '{oops');
    expect(readSearchContext('a')).toBeNull();

    window.sessionStorage.setItem(STORAGE_KEY, '[null, {"id": "a"}]');
    expect(readSearchContext('a')).toBeNull();
    expect(() => saveSearchContext(context({ id: 'b' }))).not.toThrow();
    expect(readSearchContext('b')).not.toBeNull();

    const refused = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => saveSearchContext(context())).not.toThrow();
    expect(readSearchContext('a')).toBeNull();
    refused.mockRestore();
  });
});

describe('the pages next to the results', () => {
  it('asks what is before and after, within the search', () => {
    expect(adjacentPage(context(), 'after')).toEqual({ offset: 27, limit: 35 });
    expect(adjacentPage(context({ start: 0, end: 0 }), 'after')).toEqual({ offset: 0, limit: 30 });
    expect(adjacentPage(context(), 'before')).toEqual({ offset: 0, limit: 35 });
    expect(adjacentPage(context({ start: 10 }), 'before')).toEqual({ offset: 0, limit: 15 });
    expect(adjacentPage(context({ end: 100 }), 'after')).toBeNull();
    expect(adjacentPage(context({ start: 0 }), 'before')).toBeNull();
    expect(adjacentPage(context({ query: null }), 'after')).toBeNull();
  });

  it('adds a page, without the documents already there', () => {
    const after = withPage(context(), 'after', 32, { documents: [outing(32), outing(33)], total: 101 });
    expect(after.documents.map((document) => document.document_id)).toEqual([31, 32, 33]);
    expect(after).toMatchObject({ start: 30, end: 34, total: 101 });

    const before = withPage(context(), 'before', 0, { documents: [outing(30), outing(31)], total: 100 });
    expect(before.documents.map((document) => document.document_id)).toEqual([30, 31, 32]);
    expect(before).toMatchObject({ start: 0, end: 32 });
  });

  const list = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => outing(from + i));
  const idsOf = (value: SearchContext) => value.documents.map((document) => document.document_id);

  it('puts the new results of a page where the page has them', () => {
    const known = context({ documents: list(31, 33), start: 30, end: 33 });
    const documents = [31, 90, 32, 33].map(outing);

    const after = withPage(known, 'after', 30, { documents: [...documents, outing(34)], total: 100 });
    expect(idsOf(after)).toEqual([31, 90, 32, 33, 34]);
    const before = withPage(known, 'before', 29, { documents: [outing(30), ...documents], total: 100 });
    expect(idsOf(before)).toEqual([30, 31, 90, 32, 33]);
  });

  it('keeps the results past the other side of the list', () => {
    const known = context({ documents: list(31, 33), start: 30, end: 33, total: 33 });
    const before = withPage(known, 'before', 0, { documents: list(3, 35), total: 33 });

    expect(idsOf(before)).toEqual(list(3, 35).map((document) => document.document_id));
    expect(before).toMatchObject({ start: 0, end: 33, total: 33 });
  });

  it('is not misled by a result that moved', () => {
    const known = context({ documents: list(31, 33), start: 30, end: 33 });

    const before = withPage(known, 'before', 0, { documents: [33, 29, 30, 31, 32].map(outing), total: 100 });
    expect(idsOf(before)).toEqual([29, 30, 31, 32, 33]);
    const after = withPage(known, 'after', 30, { documents: [32, 33, 34, 31, 35].map(outing), total: 100 });
    expect(idsOf(after)).toEqual([31, 32, 33, 34, 35]);
  });

  it('still asks what is after when the total of the page before is where the list ends', () => {
    const known = context({ documents: list(61, 90), start: 60, end: 90, total: 97 });
    const before = withPage(known, 'before', 30, { documents: list(38, 72), total: 90 });

    expect(adjacentPage(before, 'after')).not.toBeNull();
  });

  it('knows when the results moved too much for a page to join them', () => {
    expect(isJoined(context(), 'after', 27, [outing(32), outing(33)])).toBe(true);
    expect(isJoined(context(), 'after', 27, [outing(40)])).toBe(false);
    expect(isJoined(context(), 'before', 0, [outing(20)])).toBe(false);
    // from the start of the search, nothing is left out
    expect(isJoined(context(), 'after', 0, [outing(40)])).toBe(true);
  });

  it('puts the target of a merged document in its place, once', () => {
    const ids = (value: SearchContext) => value.documents.map((document) => document.document_id);
    expect(ids(withMergedDocument(context(), 31, 7))).toEqual([7, 32]);
    expect(ids(withMergedDocument(context(), 31, 32))).toEqual([32]);
    expect(ids(withMergedDocument(context(), 9, 7))).toEqual([31, 32]);
  });

  it('ends the search at an empty page', () => {
    const after = withPage(context(), 'after', 32, { documents: [], total: 100 });
    expect(adjacentPage(after, 'after')).toBeNull();
  });
});

describe('a link to a result', () => {
  const mountLinks = async (results: ReturnType<typeof completeResults> | null) => {
    const component = { render: () => null };
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        { path: '/', name: 'home', component },
        { path: '/outings/:id/:lang?/:title?', name: 'outing', component },
      ],
    });
    await router.push('/');
    const wrapper = mount(
      {
        components: { SearchResults, DocumentLink },
        data: () => ({ results, documents: [outing(1), outing(9)] }),
        template: `<search-results :results="results">
          <div><document-link v-for="d of documents" :key="d.document_id" :document="d">x</document-link></div>
        </search-results>`,
      },
      {
        global: {
          plugins: [router],
          config: {
            globalProperties: {
              $language: { current: 'fr' },
              $documentUtils: { getDocumentType: () => 'outing', getDocumentTitle: () => 'title' },
            } as never,
          },
        },
      }
    );
    const click = async (i: number) => {
      const navigated = new Promise<void>((resolve) => {
        const stop = router.afterEach(() => {
          stop();
          resolve();
        });
      });
      await wrapper.findAll('a')[i].trigger('click');
      await navigated;
      await nextTick();
      return router.options.history.state[SEARCH_CONTEXT_STATE];
    };
    return { wrapper, router, click };
  };

  it('keeps the list in the storage and its id in the history entry, not in the URL', async () => {
    const { router, click } = await mountLinks(completeResults('outing', [outing(2), outing(1)], { r: 5 }));
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();

    const id = await click(0);

    expect(router.currentRoute.value.fullPath).toBe('/outings/1');
    expect(readSearchContext(id)).toMatchObject({
      documentType: 'outing',
      query: { r: 5 },
      start: 0,
      end: 2,
      total: 2,
    });
    expect(readSearchContext(id)!.documents.map((document) => document.document_id)).toEqual([2, 1]);

    // the page puts the title in the URL (document-view.ts): the same entry
    await router.replace('/outings/1/fr/title');
    expect(router.options.history.state[SEARCH_CONTEXT_STATE]).toBe(id);
  });

  it('has no context for a document out of the list, or without a list', async () => {
    const { click } = await mountLinks(completeResults('outing', [outing(1)], null));
    expect(await click(1)).toBeUndefined();

    expect(await (await mountLinks(null)).click(0)).toBeUndefined();
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
