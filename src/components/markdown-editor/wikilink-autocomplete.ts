// The autocomplete of `[[` in a text field of the editor (MarkdownEditor.vue): typing `[[` opens a list of documents
// at the caret, the documents associated in the editor first (no call), then the site search in the language edited;
// picking one writes [[type/id|title]] (without the prefix of a route when the words typed are all in its title). docs/link-suggestions.md of v6_api, step 4.
// On a desktop, the title written is then selected, to correct it; Tab goes after the ]] (labelledLinkEnd).
//
// It opens on typing only (not on a caret moved back into an unfinished `[[`), or on Ctrl+Space. `]`, `|`, a link
// written by hand (`routes/123`), a newline, a query too long, the caret leaving it, Esc, and a space typed after no
// match close it; Esc and the space keep it closed for this `[[`, until Ctrl+Space.
//
// Ctrl+Space on selected words opens it too, on these words: they are searched first, then what is typed in the search
// field of the list (WikilinkList.vue), and stay the label of the link.

import { computed, ref, watch } from 'vue';

import { mirrorStyle } from './underline-overlay';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import constants from '@/js/constants';
import debounce from '@/js/debounce';
import { LINK_RE } from '@/js/link-suggestions';
import { isSearchable } from '@/js/search-text';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

/** Longer, the words after `[[` are not a name to search (as the selection of the link dialog) */
export const MAX_QUERY = 80;
/** The pause in typing before a search */
export const SEARCH_DELAY_MS = 300;
const SEARCH_LIMIT = 7;
// the associated documents shown at most
const MAX_ASSOCIATED = 8;
// the documents a link of the text may point to (no image, map or user)
const LINKABLE = ['w', 'r', 'c', 'b', 'a', 'o', 'x'];

/** The `[[` before the caret, on its line, and the words typed after it; null when the caret is not in one */
export function queryAt(text: string, caret: number): { start: number; query: string } | null {
  if (caret < 2) {
    return null;
  }
  const line = text.lastIndexOf('\n', caret - 1) + 1;
  const start = text.lastIndexOf('[[', caret - 2);
  if (start < line) {
    return null;
  }
  const query = text.slice(start + 2, caret);
  // ended (`]`), with a label (`|`), another link, too long, or written by hand: [[routes/123
  if (/[[\]|]/.test(query) || query.length > MAX_QUERY || /^[a-z]+\/\d/i.test(query) || inCode(text, start)) {
    return null;
  }
  return { start, query };
}

/**
 * The end of the link starting with `opening` ([[type/id|) whose label holds the whole selection; null when the
 * selection is not in the label of such a link
 */
export function labelledLinkEnd(text: string, opening: string, from: number, to: number): number | null {
  const label = from - opening.length;
  const start = label < 0 ? -1 : text.lastIndexOf(opening, label);
  if (start < 0) {
    return null;
  }
  const close = text.indexOf(']]', start);
  return close < to || text.slice(start, close).includes('\n') ? null : close + 2;
}

/**
 * In a code block (between ``` lines, or indented by 4 spaces or a tab as the Code button writes it, a list item aside)
 * or a code span (after an odd number of ` on its line)
 */
export function inCode(text: string, position: number): boolean {
  const line = text.lastIndexOf('\n', position - 1) + 1;
  const indented = /^( {4}|\t)/.test(text.slice(line, position)) && !/^\s*([*+-]|\d+\.)\s/.test(text.slice(line));
  if (indented) {
    return true;
  }
  const fences = text
    .slice(0, line)
    .split('\n')
    .filter((l) => l.trimStart().startsWith('```')).length;
  const ticks = (text.slice(line, position).match(/`/g) ?? []).length;
  return fences % 2 === 1 || ticks % 2 === 1;
}

// an address in the text, not to search nor to cut
const ADDRESS_RE = /(?:https?:\/\/|www\.)\S+/gi;

/** Selected words, where they are in the text */
export type SelectedWords = { start: number; end: number; words: string };

/**
 * The selected words a link can be written on, without the spaces around them (a double click takes the one after a
 * word); null when none can: nothing, several lines, too long, code, a link or an address (whole or in part)
 */
export function selectedWords(text: string, from: number, to: number): SelectedWords | null {
  const selected = text.slice(from, to);
  const words = selected.trim();
  const start = from + selected.length - selected.trimStart().length;
  const end = start + words.length;
  if (!words || words.length > MAX_QUERY || /[\n[\]|`]/.test(words) || inCode(text, start)) {
    return null;
  }
  const inLink = [...text.matchAll(LINK_RE), ...text.matchAll(ADDRESS_RE)].some(
    (link) => start < link.index + link[0].length && end > link.index
  );
  return inLink ? null : { start, end, words };
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Each word typed in the title, accents and case ignored: "refuge cosmiques" finds the Refuge des Cosmiques */
export function titleMatches(title: string, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const normalized = normalize(title);
  return words.every((word) => normalized.includes(word));
}

/** Where a position of the text is, in the parent of the textarea: from a copy of the text (mirrorStyle) */
export function caretBox(area: HTMLTextAreaElement, position: number): { top: number; bottom: number; left: number } {
  const parent = area.parentElement!;
  const mirror = document.createElement('div');
  Object.assign(mirror.style, mirrorStyle(area), { position: 'absolute', visibility: 'hidden', overflow: 'hidden' });
  mirror.setAttribute('aria-hidden', 'true');
  mirror.textContent = area.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  // the text after it gives the copy the height of the textarea: its scrollTop, below, is not cut to a shorter one
  mirror.appendChild(document.createTextNode(area.value.slice(position)));
  parent.appendChild(mirror);
  mirror.scrollTop = area.scrollTop;
  const box = parent.getBoundingClientRect();
  const rect = marker.getBoundingClientRect();
  mirror.remove();
  return { top: rect.top - box.top, bottom: rect.bottom - box.top, left: rect.left - box.left };
}

export type AutocompleteGroup = {
  // 'associated', or the letter of the type of the search results
  key: string;
  options: { id: string; document: C2cDocument }[];
};

export type AutocompleteStatus = 'short' | 'loading' | 'none' | 'results';

export type HowChanged = 'typed' | 'moved' | 'forced';

export function useWikilinkAutocomplete(options: {
  // an id for the options (aria-activedescendant)
  id: string;
  associated: () => C2cDocument[];
  // the letters of the types of the site search
  types: () => string[];
  // a user whose outings are searched too (GET /outings?q&u: those they are associated with), or null
  outingsOf?: () => number | null;
  lang: () => string;
  // the edited document, left out
  editedId: () => number | null;
  title: (document: C2cDocument) => string;
}) {
  const open = ref(false);
  // the place of the `[[`, and the words after it
  const start = ref(-1);
  const query = ref('');
  const active = ref(0);
  // opened on selected words, not on a `[[`: the label of the link, whatever is searched
  const selected = ref<SelectedWords | null>(null);
  // the `[[` closed by Esc or a space after no match: not opened again by typing
  let dismissed = -1;

  // the answers of the searches of the open list, by the words searched
  const answers = ref(new Map<string, C2cDocument[]>());
  let searches = 0;
  // each opening of the list, which searches its words again (closed and opened in the same tick, open stays true)
  const openings = ref(0);

  const searched = computed(() => query.value.trim());

  const associatedOptions = computed(() =>
    options
      .associated()
      .filter(
        (document) =>
          document.document_id !== options.editedId() &&
          LINKABLE.includes(document.type ?? '') &&
          titleMatches(options.title(document), query.value)
      )
      .slice(0, MAX_ASSOCIATED)
  );

  const groups = computed<AutocompleteGroup[]>(() => {
    const result: AutocompleteGroup[] = [];
    const shown = new Set<number>([options.editedId() ?? -1]);
    const option = (document: C2cDocument) => {
      shown.add(document.document_id!);
      return { id: `${options.id}-${document.document_id}`, document };
    };
    if (associatedOptions.value.length) {
      result.push({ key: 'associated', options: associatedOptions.value.map(option) });
    }
    const found = answers.value.get(searched.value) ?? [];
    for (const type of [...options.types(), ...(options.outingsOf?.() ? ['o'] : [])]) {
      const documents = found.filter((document) => document.type === type && !shown.has(document.document_id!));
      if (documents.length) {
        result.push({ key: type, options: documents.map(option) });
      }
    }
    return result;
  });

  const flat = computed(() => groups.value.flatMap((group) => group.options));

  const status = computed<AutocompleteStatus>(() => {
    if (flat.value.length) {
      return 'results';
    }
    if (!isSearchable(searched.value)) {
      return 'short';
    }
    return answers.value.has(searched.value) ? 'none' : 'loading';
  });

  const activeId = computed(() => (open.value ? flat.value[active.value]?.id : undefined));

  // the site search: its results of the types searched
  async function searchSite(words: string): Promise<C2cDocument[]> {
    const types = options.types();
    const lang = options.lang();
    const response = await c2c.search({ q: words, t: types.join(','), limit: SEARCH_LIMIT, l: lang, pl: lang });
    const data = response.data as unknown as Record<string, { documents?: C2cDocument[] } | undefined>;
    return types.flatMap(
      (type) =>
        data[constants.letterToDocumentType[type as keyof typeof constants.letterToDocumentType] + 's']?.documents ?? []
    );
  }

  // the outings of a user (those they are associated with) matching the words, if asked
  async function searchOutings(words: string): Promise<C2cDocument[]> {
    const user = options.outingsOf?.() ?? null;
    if (!user) {
      return [];
    }
    const lang = options.lang();
    const response = await (c2c.outing as DocumentService).getAll({ q: words, u: user, limit: SEARCH_LIMIT, pl: lang });
    return (response.data.documents as C2cDocument[]).map((document) => ({ ...document, type: 'o' }));
  }

  const search = debounce((words: string, search: number) => {
    if (search !== searches) {
      return;
    }
    // a search failing gives no document, the other one still its results, the associated ones staying
    void Promise.all([searchSite(words).catch(() => []), searchOutings(words).catch(() => [])]).then(
      ([found, outings]) => {
        // the answer of an older search (the words changed, the list closed and opened again) is dropped
        if (open.value && search === searches) {
          answers.value = new Map(answers.value).set(words, [...found, ...outings]);
        }
      }
    );
  }, SEARCH_DELAY_MS);

  watch([open, searched, openings], () => {
    const search_ = ++searches;
    const words = searched.value;
    if (open.value && isSearchable(words) && !answers.value.has(words)) {
      search(words, search_);
    }
  });

  function close() {
    // a search waiting for the pause in typing is not made
    searches++;
    open.value = false;
    start.value = -1;
    query.value = '';
    selected.value = null;
    active.value = 0;
    answers.value = new Map();
  }

  /** Closed for this `[[` until Ctrl+Space (Esc) */
  function dismiss() {
    if (!selected.value) {
      dismissed = start.value;
    }
    close();
  }

  /** The text or the caret changed: typed, the caret moved (a click, an arrow), or Ctrl+Space */
  function update(text: string, caret: number, how: HowChanged) {
    const found = queryAt(text, caret);
    if (!found) {
      if (how !== 'moved' || open.value) {
        close();
      }
      if (dismissed >= 0 && !text.startsWith('[[', dismissed)) {
        dismissed = -1;
      }
      return;
    }
    if (how === 'forced') {
      dismissed = -1;
    } else if (!open.value && (how === 'moved' || found.start === dismissed)) {
      return;
    }
    // a space after no match: what was typed is not the title of a document
    if (
      open.value &&
      how === 'typed' &&
      found.start === start.value &&
      found.query === `${query.value} ` &&
      status.value === 'none'
    ) {
      dismiss();
      return;
    }
    if (found.start !== start.value || found.query !== query.value) {
      active.value = 0;
    }
    if (!open.value) {
      openings.value++;
    }
    open.value = true;
    start.value = found.start;
    query.value = found.query;
  }

  /** Ctrl+Space on a selection: opened on its words, searched; false when no link can be written there */
  function openOn(text: string, from: number, to: number): boolean {
    const words = selectedWords(text, from, to);
    if (!words) {
      return false;
    }
    close();
    openings.value++;
    open.value = true;
    selected.value = words;
    start.value = words.start;
    query.value = words.words;
    return true;
  }

  /** Other words searched for the selected ones */
  function searchFor(words: string) {
    if (selected.value) {
      active.value = 0;
      query.value = words;
    }
  }

  function move(delta: number) {
    const count = flat.value.length;
    if (count) {
      active.value = (active.value + delta + count) % count;
    }
  }

  return {
    open,
    start,
    query,
    selected,
    active,
    activeId,
    groups,
    options: flat,
    status,
    update,
    openOn,
    searchFor,
    move,
    close,
    dismiss,
  };
}
