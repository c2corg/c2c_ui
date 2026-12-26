// The suggestions of internal links of the language being edited, for the Missing links panel of each text field
// (MarkdownEditor.vue). One call of the API for all the fields: when the document is loaded, then after a pause in
// typing (never at each keystroke), at most one in flight and one every MIN_INTERVAL_MS, none while the page is
// hidden. Between two answers, the suggestions follow the text as it is typed (remap). Nothing is stored: the panel
// only writes links in the text. docs/link-suggestions.md of v6_api, step 3.
//
//   provide(LINK_SUGGESTIONS, useLinkSuggestions({ document, documentType, lang })) // the edition views
//   const suggestions = inject(LINK_SUGGESTIONS, null) // a text field

import { computed, onScopeDispose, ref, watch, type InjectionKey, type Ref } from 'vue';

import c2c, { type LinkSuggestionsMatchRequest } from '@/js/apis/c2c';
import { linkSuggestionsMatched } from '@/js/apis/c2c/schemas';
import { checkResponse } from '@/js/apis/check-response';
import constants from '@/js/constants';
import {
  fromMatched,
  namesElsewhere,
  remap,
  textareaText,
  type EditorSuggestion,
  type NameElsewhere,
} from '@/js/link-suggestions';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

/** The pause in typing before a call */
export const PAUSE_MS = 2000;
/** The time between two calls at least */
export const MIN_INTERVAL_MS = 5000;

// the text fields the API analyses (TEXT_FIELDS of v6_api's linksuggest.names)
const TEXT_FIELDS = [
  'summary',
  'description',
  'remarks',
  'gear',
  'route_history',
  'slope',
  'slackline_anchor1',
  'slackline_anchor2',
  'access',
  'access_period',
];

// the documents analysed: routes, waypoints, collaborative articles, books, areas
const ANALYSED_TYPES = ['r', 'w', 'c', 'b', 'a'];

// the associations given to the API: those between the documents it analyses and links
const ASSOCIATIONS = ['waypoints', 'routes', 'articles', 'books'] as const;

export type LinkSuggestionsStatus = 'loading' | 'ready' | 'error' | 'skipped';

export type LinkSuggestions = {
  status: Ref<LinkSuggestionsStatus>;
  /** The suggestions of a field, in the order of its text */
  forField(field: string): EditorSuggestion[];
  /** The names of a field not suggested there, as another field links them or has their suggestion */
  elsewhere(field: string): NameElsewhere[];
  /** Take a suggestion out of the list: linked, or changed, by the panel */
  drop(suggestion: EditorSuggestion): void;
  /** Ask again now, after an error */
  retry(): void;
  /** Whether the names to link are underlined in the texts: a preference of the user, on all their devices */
  underlines: Ref<boolean>;
  setUnderlines(on: boolean): void;
  /** What is edited: its language, the letter of its type, its id (null for a new document), for the `[[` autocomplete */
  edited?: Ref<{ lang: string; type: string | null; id: number | null }>;
};

// the preference of the underlines (synced-preferences.ts)
export const UNDERLINES_KEY = 'editor.link_underlines';

export const LINK_SUGGESTIONS: InjectionKey<LinkSuggestions> = Symbol('link-suggestions');

function pointOf(document: C2cDocument): [number, number] | undefined {
  try {
    const geometry = JSON.parse(document.geometry?.geom ?? 'null') as { type?: string; coordinates?: number[] } | null;
    if (geometry?.type === 'Point' && geometry.coordinates?.length === 2) {
      return [geometry.coordinates[0]!, geometry.coordinates[1]!];
    }
  } catch {
    // no point: the API reads the one saved
  }
  return undefined;
}

export function useLinkSuggestions(options: {
  document: Ref<C2cDocument | undefined>;
  documentType: Ref<string>;
  lang: Ref<string>;
}): LinkSuggestions {
  const letter = computed(
    () => constants.objectDefinitions[options.documentType.value as keyof typeof constants.objectDefinitions]?.letter
  );
  const analysed = computed(
    () =>
      ANALYSED_TYPES.includes(letter.value ?? '') &&
      (letter.value !== 'c' || options.document.value?.article_type === 'collab')
  );

  // the texts of the language being edited, as their textareas hold them: the positions are those of the editor
  const texts = computed<Record<string, string>>(() => {
    const locale = options.document.value?.locales?.[0] as Record<string, unknown> | undefined;
    const result: Record<string, string> = {};
    for (const field of TEXT_FIELDS) {
      if (typeof locale?.[field] === 'string') {
        result[field] = textareaText(locale[field] as string);
      }
    }
    return result;
  });

  const status = ref<LinkSuggestionsStatus>(analysed.value ? 'loading' : 'skipped');
  // the store, once the setting is needed (a text with suggestions, the panel open)
  let preferences: ReturnType<typeof useSyncedPreferencesStore> | null = null;
  const synced = () => (preferences ??= useSyncedPreferencesStore());
  // on for everyone, unless turned off
  const underlines = computed(() => synced().get<boolean>(UNDERLINES_KEY) ?? true);
  // their positions in `base`, the texts as they were at the last change
  const suggestions = ref<EditorSuggestion[]>([]);
  let base: Record<string, string> = {};

  function remapAll(list: EditorSuggestion[], before: Record<string, string>, after: Record<string, string>) {
    return Object.keys(after).flatMap((field) =>
      remap(
        list.filter((s) => s.field === field),
        before[field] ?? '',
        after[field]!
      )
    );
  }

  // the answer of the last call only is kept
  let calls = 0;
  let lastCall = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // one call at a time: the text changed meanwhile, asked again once it is answered
  let inFlight = false;
  let again = false;
  let waitingForThePage = false;
  let disposed = false;

  function body(sent: Record<string, string>): LinkSuggestionsMatchRequest {
    const document = options.document.value!;
    const associations = ASSOCIATIONS.flatMap((name) =>
      (document.associations?.[name] ?? []).map((d) => d.document_id).filter((id): id is number => !!id)
    );
    return {
      document_id: document.document_id,
      document_type: letter.value!,
      article_type: letter.value === 'c' ? (document.article_type ?? null) : undefined,
      // the language of the texts sent (a new document: the one chosen in the form)
      lang: (document.locales?.[0]?.lang as string | undefined) || options.lang.value,
      fields: sent,
      associations,
      point: pointOf(document),
    };
  }

  function onVisible() {
    if (globalThis.document.visibilityState !== 'hidden') {
      globalThis.document.removeEventListener('visibilitychange', onVisible);
      waitingForThePage = false;
      call();
    }
  }

  function call() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (disposed || !options.document.value) {
      return;
    }
    if (!analysed.value) {
      status.value = 'skipped';
      suggestions.value = [];
      return;
    }
    if (globalThis.document.visibilityState === 'hidden') {
      if (!waitingForThePage) {
        waitingForThePage = true;
        globalThis.document.addEventListener('visibilitychange', onVisible);
      }
      return;
    }
    if (inFlight) {
      again = true;
      return;
    }
    const sent = { ...texts.value };
    const id = ++calls;
    lastCall = Date.now();
    status.value = 'loading';
    inFlight = true;
    const settled = () => {
      inFlight = false;
      if (again && !disposed) {
        again = false;
        // typed since: the call waits for the pause it scheduled
        if (timer === undefined) {
          schedule(0);
        }
      }
    };
    const error = () => {
      if (id === calls && !disposed) {
        status.value = 'error';
      }
    };
    const answered = (response: Awaited<ReturnType<typeof c2c.matchLinkSuggestions>>) => {
      if (id !== calls || disposed) {
        return;
      }
      // checked here even in production: an answer not as expected is an error, with Retry, not a document skipped
      checkResponse(linkSuggestionsMatched, response.data, 'POST /documents/link-suggestions/match', true);
      if (!response.data.analysed) {
        status.value = 'skipped';
        suggestions.value = [];
        return;
      }
      // typed meanwhile: the positions follow
      base = { ...texts.value };
      suggestions.value = remapAll(fromMatched(response.data.suggestions, sent), sent, base);
      status.value = 'ready';
    };
    try {
      c2c.matchLinkSuggestions(body(sent)).then(
        (response) => {
          try {
            answered(response);
          } catch {
            // an answer not as expected: as an error, with Retry
            error();
          }
          settled();
        },
        () => {
          error();
          settled();
        }
      );
    } catch {
      error();
      settled();
    }
  }

  function schedule(delay = PAUSE_MS) {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    timer = setTimeout(call, Math.max(delay, lastCall + MIN_INTERVAL_MS - Date.now()));
  }

  // the document loaded: at once
  watch(
    () => options.document.value,
    (document, previous) => {
      if (document && !previous) {
        // the answer for a document edited before is not taken
        calls++;
        base = { ...texts.value };
        schedule(0);
      }
    },
    { immediate: true }
  );

  // typed: the suggestions follow the text, and are asked again after a pause
  watch(
    texts,
    (now) => {
      if (!options.document.value) {
        return;
      }
      suggestions.value = remapAll(suggestions.value, base, now);
      base = { ...now };
      if (analysed.value) {
        schedule();
      }
    },
    { flush: 'sync' }
  );

  // a type of article changed: suggested, or not
  watch(analysed, (now) => {
    status.value = now ? 'loading' : 'skipped';
    if (now) {
      schedule(0);
    } else {
      // the call on its way is not answered
      calls++;
      again = false;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      suggestions.value = [];
    }
  });

  onScopeDispose(() => {
    disposed = true;
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    globalThis.document.removeEventListener('visibilitychange', onVisible);
  });

  return {
    status,
    forField: (field) => suggestions.value.filter((s) => s.field === field).sort((a, b) => a.start - b.start),
    elsewhere: (field) => namesElsewhere(field, texts.value, suggestions.value),
    drop: (suggestion) => {
      suggestions.value = suggestions.value.filter(
        (s) => !(s.field === suggestion.field && s.start === suggestion.start && s.end === suggestion.end)
      );
    },
    retry: () => schedule(0),
    underlines,
    setUnderlines: (on) => synced().set(UNDERLINES_KEY, on),
    edited: computed(() => ({
      lang: options.lang.value,
      type: letter.value ?? null,
      id: options.document.value?.document_id ?? null,
    })),
  };
}
