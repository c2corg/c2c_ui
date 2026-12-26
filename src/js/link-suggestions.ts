// The suggestions of internal links of a text being edited (the Missing links panel of the editor): their positions
// in the text as it is typed, the link they write, and what the panel and its Change dialog show of them.
// docs/link-suggestions.md of v6_api, step 3.

import type { MatchedDocument, MatchedSuggestion } from '@/js/apis/c2c/schemas';
import { wikilink } from '@/js/site-links';

/** A suggestion of a field of the editor: positions in the string of the textarea (UTF-16 units) */
export type EditorSuggestion = {
  field: string;
  start: number;
  end: number;
  matched: string;
  // the other places of the name in the same field, where the link may go instead
  mentions: [number, number][];
  target: MatchedDocument;
};

/**
 * A text as a textarea gives it back: its line ends are \n. Many stored texts have \r\n, and a position counted with
 * them is not that of the same words in the textarea. A field without text is null in the API, empty in a textarea
 */
export const textareaText = (text: string | null | undefined) => (text ?? '').replace(/\r\n?/g, '\n');

const SURROGATES = /[\uD800-\uDFFF]/;

/** The index in a string (UTF-16 units) of a position the API counts in characters (code points) */
export function toUnits(text: string, points: number): number {
  if (!SURROGATES.test(text)) {
    return points;
  }
  let units = 0;
  let count = 0;
  for (const character of text) {
    if (count >= points) {
      break;
    }
    units += character.length;
    count++;
  }
  return units;
}

/** The suggestions of the API, in the texts it was sent: positions in units, mentions of the same field only */
export function fromMatched(suggestions: MatchedSuggestion[], texts: Record<string, string>): EditorSuggestion[] {
  return suggestions
    .filter((s) => typeof texts[s.field] === 'string')
    .map((s) => {
      const text = texts[s.field]!;
      return {
        field: s.field,
        start: toUnits(text, s.start),
        end: toUnits(text, s.end),
        matched: s.matched,
        mentions: s.mentions
          .filter(([field]) => field === s.field)
          .map(([, start, end]) => [toUnits(text, start), toUnits(text, end)] as [number, number]),
        target: s.target,
      };
    })
    .filter((s) => texts[s.field]!.slice(s.start, s.end) === s.matched);
}

/**
 * The places of a text after an edit: those before or after the part changed move with the text, those touching it are
 * dropped (their words may have changed). Null for a place dropped.
 */
function editShift(before: string, after: string): (start: number, end: number) => [number, number] | null {
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++;
  }
  const changedEnd = before.length - suffix;
  const delta = after.length - before.length;
  return (start, end) => {
    if (end < prefix) {
      return [start, end];
    }
    if (start > changedEnd) {
      return [start + delta, end + delta];
    }
    // the text did not change
    if (before === after) {
      return [start, end];
    }
    return null;
  };
}

/** The suggestions of a field after its text changed: moved with the text, those whose words were edited dropped */
export function remap(suggestions: EditorSuggestion[], before: string, after: string): EditorSuggestion[] {
  if (before === after) {
    return suggestions;
  }
  const shift = editShift(before, after);
  const result: EditorSuggestion[] = [];
  for (const suggestion of suggestions) {
    const moved = shift(suggestion.start, suggestion.end);
    if (!moved) {
      continue;
    }
    const mentions = suggestion.mentions
      .map(([start, end]) => shift(start, end))
      .filter((mention): mention is [number, number] => mention !== null);
    result.push({ ...suggestion, start: moved[0], end: moved[1], mentions });
  }
  return result;
}

// the path of a link to a document, by its type
const LINK_PATHS: Record<string, string> = {
  w: 'waypoints',
  r: 'routes',
  c: 'articles',
  b: 'books',
  a: 'areas',
  o: 'outings',
  x: 'xreports',
  i: 'images',
  m: 'maps',
  u: 'profiles',
};

/** The link written for a document: [[waypoints/123|words]] */
export function wikiLinkFor(target: { document_id: number; document_type?: string | null }, words: string): string {
  const path = LINK_PATHS[target.document_type ?? ''] ?? 'waypoints';
  return wikilink(`${path}/${target.document_id}`, null, words);
}

/** A name of a field which gets no suggestion there: a link of another field is enough, or is suggested there */
export type NameElsewhere = { name: string; field: string; linked: boolean };

// a document linked by its address, which the API counts as linked too: [label](https://www.camptocamp.org/routes/1)
const ADDRESS_LINK_RE = /\[([^[\]]+)\]\([^()\s]*camptocamp\.org\/(?:waypoints|routes)\/(\d+)[^()]*\)/gi;
const ADDRESS_RE = /camptocamp\.org\/(?:waypoints|routes)\/(\d+)/gi;

const linksTo = (text: string): [id: number, label: string][] => [
  ...[...text.matchAll(TARGET_LINK_RE)].map((m): [number, string] => [Number(m[1]), m[2]!]),
  ...[...text.matchAll(ADDRESS_LINK_RE)].map((m): [number, string] => [Number(m[2]), m[1]!]),
];

const MAX_ELSEWHERE = 5;
// the documents suggested: waypoints and routes
const TARGET_LINK_RE = /\[\[(?:waypoints|routes)\/(\d+)[^|[\]]*\|([^[\]]+)\]\]/g;

// accents and case ignored, the words separated by one space
const wordsOf = (text: string) =>
  (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(' ');

/**
 * Why names written in a field are not suggested: a document is linked once for all the fields, so they are linked, or
 * suggested, in another one. A single word in lower case (parking) is left out: it may mean another place there.
 */
export function namesElsewhere(
  field: string,
  texts: Record<string, string>,
  suggestions: EditorSuggestion[]
): NameElsewhere[] {
  const text = texts[field] ?? '';
  const here = new Set([...text.matchAll(TARGET_LINK_RE), ...text.matchAll(ADDRESS_RE)].map((m) => Number(m[1])));
  // the words of a link do not touch those around it
  const words = ` ${text.split(LINK_RE).map(wordsOf).join(' | ')} `;
  const found = new Map<number, NameElsewhere>();
  const add = (id: number, name: string, other: string, linked: boolean) => {
    const key = wordsOf(name);
    const common = !key.includes(' ') && name === name.toLowerCase();
    if (key && !common && !here.has(id) && !found.has(id) && words.includes(` ${key} `)) {
      found.set(id, { name, field: other, linked });
    }
  };
  for (const [other, otherText] of Object.entries(texts)) {
    if (other !== field) {
      // in code too: the API counts them as links, and does not suggest their names
      for (const [id, label] of linksTo(otherText)) {
        add(id, label.trim(), other, true);
      }
    }
  }
  for (const suggestion of suggestions) {
    if (suggestion.field !== field) {
      add(suggestion.target.document_id, suggestion.matched, suggestion.field, false);
    }
  }
  return [...found.values()].slice(0, MAX_ELSEWHERE);
}

/** The text around some words, cut between words, "…" where it is cut */
export function excerptParts(
  text: string,
  start: number,
  end: number,
  chars = 50
): { before: string; words: string; after: string } {
  let from = Math.max(0, start - chars);
  let to = Math.min(text.length, end + chars);
  if (from > 0) {
    const space = text.indexOf(' ', from);
    from = space >= 0 && space < start ? space + 1 : from;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to);
    to = space > end ? space : to;
  }
  const flat = (part: string) => part.replace(/\s+/g, ' ');
  return {
    before: (from > 0 ? '…' : '') + flat(text.slice(from, start)),
    words: text.slice(start, end),
    after: flat(text.slice(end, to)) + (to < text.length ? '…' : ''),
  };
}

/** A word of a line a contributor can add to the link or take out of it, or what is between the words */
export type Token = { text: string; start: number; end: number; word: boolean; inLink: boolean };

const WORD_RE = /[\p{L}\p{N}]+(?:[-‑'’][\p{L}\p{N}]+)*/gu;
/** The links of a text: [[type/id|label]] and [label](url), a url(with parentheses) too, as the API reads them */
export const LINK_RE = /\[\[[^\]]*\]\]|\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g;

/** The line of some words, in tokens: the words of a link already there cannot be picked */
export function lineTokens(text: string, start: number, end: number): Token[] {
  const first = text.lastIndexOf('\n', start - 1) + 1;
  let last = text.indexOf('\n', end);
  if (last < 0) {
    last = text.length;
  }
  const links = [...text.matchAll(LINK_RE)].map((m) => [m.index, m.index + m[0].length]);
  const tokens: Token[] = [];
  let previous = first;
  for (const match of text.slice(first, last).matchAll(WORD_RE)) {
    const from = first + match.index;
    const to = from + match[0].length;
    if (from > previous) {
      tokens.push({ text: text.slice(previous, from), start: previous, end: from, word: false, inLink: false });
    }
    const inLink = links.some(([a, b]) => from < b! && to > a!);
    tokens.push({ text: match[0], start: from, end: to, word: true, inLink });
    previous = to;
  }
  if (last > previous) {
    tokens.push({ text: text.slice(previous, last), start: previous, end: last, word: false, inLink: false });
  }
  return tokens;
}

/**
 * The words of the link after a tap on a word: one outside extends them to it, their first or last one takes it out.
 * Null when nothing changes: a word in the middle, the last word left, a word of a link, or a link between
 */
export function pickWord(tokens: Token[], selection: [number, number], token: Token): [number, number] | null {
  if (!token.word || token.inLink) {
    return null;
  }
  const [start, end] = selection;
  const inside = tokens.filter((t) => t.word && t.start >= start && t.end <= end);
  if (token.start >= start && token.end <= end) {
    if (inside.length < 2) {
      return null;
    }
    if (token === inside[0]) {
      return [inside[1]!.start, end];
    }
    if (token === inside[inside.length - 1]) {
      return [start, inside[inside.length - 2]!.end];
    }
    return null;
  }
  const from = Math.min(start, token.start);
  const to = Math.max(end, token.end);
  // not over a link, nor over the marks of an emphasis or of code, which the label would take half of
  if (tokens.some((t) => t.start < to && t.end > from && (t.inLink || (!t.word && /[*_`]/.test(t.text))))) {
    return null;
  }
  return [from, to];
}
