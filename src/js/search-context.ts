/**
 * The search context of a document page: the list the document was opened from, to go to the previous and next results
 * without going back to the list (search-navigation.ts).
 *
 * A list says what its results are (provideSearchResults, or <search-results> for a part of a page). When one of them
 * is opened, DocumentLink keeps a snapshot of the list in the sessionStorage, and the history entry of the document
 * holds the id of this snapshot. The URL of the document stays its own, and each entry of the history (back, forward,
 * reload) finds the list it was opened from. A document opened in a new tab, or from a shared URL, has no context.
 */
import { computed, inject, provide, type ComputedRef, type InjectionKey } from 'vue';
import type { LocationQueryRaw } from 'vue-router';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/** The key of the id of the context, in the state of the history entry */
export const SEARCH_CONTEXT_STATE = 'searchContext';

export const STORAGE_KEY = 'c2c.searchContexts';
// the last ones only: enough to go back through the lists of a visit
export const MAX_CONTEXTS = 10;

type ResultsRange = {
  /** The type of the documents: route, outing... */
  documentType: string;
  /** The search the documents are results of, without offset nor limit; null when no search gives them */
  query: LocationQueryRaw | null;
  /** The results of the search already in the list: from start to end (excluded), out of total */
  start: number;
  end: number;
  total: number;
};

export type SearchResults = ResultsRange & { documents: C2cDocument[] };

/** What the snapshot keeps of a document: what its link shows */
export type SearchResult = Pick<C2cDocument, 'document_id' | 'type' | 'name' | 'locales' | 'date_end'>;

export type SearchContext = ResultsRange & { id: string; documents: SearchResult[] };

type ProvidedResults = { id: string; documentIds: Set<number | undefined>; results: SearchResults };

export const SEARCH_RESULTS_KEY: InjectionKey<ComputedRef<ProvidedResults | null>> = Symbol('search-results');

/** A list whose documents are all known: there is nothing more to ask to the API */
export function completeResults(
  documentType: string,
  documents: C2cDocument[],
  query: LocationQueryRaw | null
): SearchResults {
  return { documentType, documents, query, start: 0, end: documents.length, total: documents.length };
}

/** The links to these documents, in the component and its children, keep them as their search context */
export function provideSearchResults(getResults: () => SearchResults | null) {
  provide(
    SEARCH_RESULTS_KEY,
    computed(() => {
      const results = getResults();
      return (
        results && {
          // not a counter: a reload would start it again, with the contexts before it still stored
          id: Math.random().toString(36).slice(2),
          documentIds: new Set(results.documents.map((document) => document.document_id)),
          results,
        }
      );
    })
  );
}

/** For a link to a document: the id of its context, if it is a result of the list it is in, and how to store it */
export function useSearchResultLink(getDocument: () => C2cDocument) {
  const provided = inject(SEARCH_RESULTS_KEY, null);
  const current = computed(() => {
    const value = provided?.value;
    return value?.documentIds.has(getDocument().document_id) ? value : null;
  });

  return {
    contextId: computed(() => current.value?.id),
    storeContext() {
      if (current.value) {
        const { id, results } = current.value;
        saveSearchContext({ ...results, id, documents: results.documents.map(toSearchResult) });
      }
    },
  };
}

function toSearchResult({ document_id, type, name, locales, date_end }: C2cDocument): SearchResult {
  return {
    document_id,
    type,
    name,
    date_end,
    locales: locales?.map(({ lang, title, title_prefix }) => ({ lang, title, title_prefix })),
  };
}

function readContexts(): SearchContext[] {
  try {
    const contexts: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(contexts) ? contexts.filter((context) => Array.isArray(context?.documents)) : [];
  } catch {
    // no storage (cookies blocked), or not what we wrote
    return [];
  }
}

export function readSearchContext(id: unknown): SearchContext | null {
  return readContexts().find((context) => context.id === id) ?? null;
}

export function saveSearchContext(context: SearchContext) {
  const others = readContexts().filter(({ id }) => id !== context.id);
  // the storage is full: this context alone
  for (const kept of [others.slice(1 - MAX_CONTEXTS), []]) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...kept, context]));
      return;
    } catch {
      // no storage at all: the document is shown without its context
    }
  }
}

export type Side = 'before' | 'after';

type Page = { offset: number; limit: number };

const PAGE_SIZE = 30;

/**
 * The results asked again with a page: they moved if documents were added or removed since the list was loaded, and the
 * page would leave some out between the list and itself. More of them when the first ones show nothing in common.
 */
export const OVERLAPS = [5, 35];

/** The page of the search next to the results of the context, null when they reach the end of the search */
export function adjacentPage(context: SearchContext, side: Side, overlap = OVERLAPS[0]): Page | null {
  if (!context.query) {
    return null;
  }
  if (side === 'after') {
    const offset = Math.max(0, context.end - overlap);
    return context.end < context.total ? { offset, limit: context.end - offset + PAGE_SIZE } : null;
  }
  const offset = Math.max(0, context.start - PAGE_SIZE);
  return context.start > 0 ? { offset, limit: context.start - offset + overlap } : null;
}

/** Whether nothing is left out between the results of the context and this page */
export function isJoined(context: SearchContext, side: Side, offset: number, documents: C2cDocument[]): boolean {
  const known = new Set(context.documents.map((document) => document.document_id));
  return (side === 'after' && offset === 0) || documents.some((document) => known.has(document.document_id));
}

/**
 * The results with those of a page, each new one after the result it follows in the page. The page is read towards the
 * side it extends: a result that moved back in the search does not take the next ones with it.
 */
function mergePage(results: SearchResult[], page: SearchResult[]): SearchResult[] {
  const merged = [...results];
  const indexOf = ({ document_id }: SearchResult) => merged.findIndex((result) => result.document_id === document_id);
  const joint = page.find((result) => indexOf(result) >= 0);
  let last = joint ? indexOf(joint) - 1 : merged.length - 1;
  for (const result of page) {
    const index = indexOf(result);
    if (index >= 0) {
      last = Math.max(last, index);
    } else {
      last += 1;
      merged.splice(last, 0, result);
    }
  }
  return merged;
}

/** The context with a page of its search, next to its results */
export function withPage(
  context: SearchContext,
  side: Side,
  offset: number,
  page: { documents: C2cDocument[]; total: number }
): SearchContext {
  const results = page.documents.map(toSearchResult);
  const pageEnd = offset + results.length;

  if (side === 'before') {
    const documents = mergePage([...context.documents].reverse(), [...results].reverse()).reverse();
    // the page may go past the end of the results when they moved
    if (documents.at(-1)?.document_id === results.at(-1)?.document_id) {
      return { ...context, documents, start: offset, end: pageEnd, total: page.total };
    }
    // a total that the results already reach: they moved, and there may still be some after them
    const total = page.total <= context.end ? context.total : page.total;
    return { ...context, documents, start: offset, total };
  }
  const documents = mergePage(context.documents, results);
  // the page may start before the results when they moved
  const start = documents[0]?.document_id === results[0]?.document_id ? offset : context.start;
  // a page that brings nothing is the end of the search, whatever its total says
  const isEnd = documents.length === context.documents.length && pageEnd <= context.end;
  return { ...context, documents, start, end: pageEnd, total: isEnd ? pageEnd : page.total };
}

/** The context when no page of its search joins it any more: it ends there, rather than leave out results silently */
export function withoutMore(context: SearchContext, side: Side): SearchContext {
  return side === 'before' ? { ...context, start: 0 } : { ...context, total: context.end };
}

/** The context once a document of it was merged into another one, which takes its place unless it is there already */
export function withMergedDocument(context: SearchContext, mergedId: number, targetId: number): SearchContext {
  const hasTarget = context.documents.some((document) => document.document_id === targetId);
  const documents = hasTarget
    ? context.documents.filter((document) => document.document_id !== mergedId)
    : context.documents.map((document) =>
        document.document_id === mergedId ? { ...document, document_id: targetId } : document
      );
  return { ...context, documents };
}
