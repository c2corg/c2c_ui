// The place of the document of a view in the list it was opened from (search-context.ts): the previous and next
// results, for the arrows of the header and the box of the results around it
import {
  computed,
  inject,
  onScopeDispose,
  provide,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type MaybeRefOrGetter,
  toValue,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import {
  adjacentPage,
  isJoined,
  OVERLAPS,
  readSearchContext,
  saveSearchContext,
  SEARCH_CONTEXT_STATE,
  withMergedDocument,
  withoutMore,
  withPage,
  type SearchContext,
  type SearchResult,
  type Side,
} from '@/js/search-context';

export type SearchNavigation = {
  context: SearchContext;
  /** The position of the document in the documents of the context */
  index: number;
  previous?: SearchResult;
  next?: SearchResult;
};

export const SEARCH_NAVIGATION_KEY: InjectionKey<ComputedRef<SearchNavigation | null>> = Symbol('search-navigation');

export function provideSearchNavigation(documentId: MaybeRefOrGetter<number>, enabled: MaybeRefOrGetter<boolean>) {
  const route = useRoute();
  const router = useRouter();
  const context = shallowRef<SearchContext | null>(null);

  watch(
    () => route.fullPath,
    () => {
      const id = toValue(enabled) ? router.options.history.state[SEARCH_CONTEXT_STATE] : undefined;
      if (id !== context.value?.id) {
        context.value = readSearchContext(id);
      }
    },
    { immediate: true }
  );

  // the view is left: an answer still to come is ignored, the next view may have stored more results since
  onScopeDispose(() => {
    context.value = null;
  });

  const index = computed(
    () => context.value?.documents.findIndex((document) => document.document_id === toValue(documentId)) ?? -1
  );

  // at an edge of the snapshot, the page of the search past it: the only request, the other results are known
  const missing = computed(() => {
    if (!context.value || index.value < 0) {
      return null;
    }
    const sides: Side[] = [];
    if (index.value === context.value.documents.length - 1) sides.push('after');
    if (index.value === 0) sides.push('before');
    for (const side of sides) {
      if (adjacentPage(context.value, side)) return { side, context: context.value };
    }
    return null;
  });

  watch(
    missing,
    (value) => {
      if (value) load(value.context, value.side, OVERLAPS);
    },
    { immediate: true }
  );

  // a failed request: the snapshot ends there, the arrow stays disabled
  function load(asked: SearchContext, side: Side, [overlap, ...wider]: number[]) {
    const page = adjacentPage(asked, side, overlap)!;
    (c2c[asked.documentType] as DocumentService).getAll({ ...asked.query, ...page }).then(({ data }) => {
      // meanwhile, the user may have left for a document of another list, or come back to this edge: asked twice, the
      // same page is only added once
      if (context.value !== asked) {
        return;
      }
      const joined = isJoined(asked, side, page.offset, data.documents);
      if (!joined && wider.length) {
        load(asked, side, wider);
        return;
      }
      context.value = joined ? withPage(asked, side, page.offset, data) : withoutMore(asked, side);
      saveSearchContext(context.value);
    });
  }

  const navigation = computed<SearchNavigation | null>(() => {
    // not in the list, or alone in it: nowhere to go
    if (!context.value || index.value < 0 || context.value.documents.length < 2) {
      return null;
    }
    const { documents } = context.value;
    return {
      context: context.value,
      index: index.value,
      previous: documents[index.value - 1],
      next: documents[index.value + 1],
    };
  });

  provide(SEARCH_NAVIGATION_KEY, navigation);

  return {
    /** The document was merged into another one, which takes its place in the list */
    merged(targetId: number) {
      if (context.value) {
        context.value = withMergedDocument(context.value, toValue(documentId), targetId);
        saveSearchContext(context.value);
      }
    },
  };
}

/** Null outside a document view, and for a document that was not opened from a list */
export function useSearchNavigation(): ComputedRef<SearchNavigation | null> {
  return inject(SEARCH_NAVIGATION_KEY, () => computed(() => null), true);
}
