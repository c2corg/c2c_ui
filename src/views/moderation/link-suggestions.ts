// The helpers of the moderation tab of the suggested internal links (Missing links)

import type { LinkSuggestion, SuggestedDocument } from '@/js/apis/c2c/schemas';

/** The characters the API keeps on each side of the words in an excerpt (EXCERPT_CHARS of v6_api) */
export const EXCERPT_CHARS = 60;

/** The paths of the links, by document type (the API suggests links to waypoints and routes only) */
export const LINK_PATHS: Record<string, string> = { w: 'waypoints', r: 'routes' };

/** The text fields in the order a document shows them (route, then waypoint ones): the order of the suggestions */
export const FIELD_ORDER = [
  'slope',
  'summary',
  'route_history',
  'access_period',
  'access',
  'description',
  'slackline_anchor1',
  'slackline_anchor2',
  'remarks',
  'gear',
];

/** The suggestions in the order of their words in the document: by field, then by place in it */
export function inTextOrder<T extends { field: string; start: number }>(suggestions: T[]): T[] {
  const rank = (field: string) => {
    const at = FIELD_ORDER.indexOf(field);
    return at < 0 ? FIELD_ORDER.length : at;
  };
  return [...suggestions].sort((a, b) => rank(a.field) - rank(b.field) || a.start - b.start);
}

/** A text cut in three: the words of the suggestion highlighted between the two others */
export type TextParts = { before: string; words: string; after: string };

/**
 * The excerpt of the list cut around the words: the API keeps EXCERPT_CHARS characters on each side and marks the cut
 * ends with "…"
 */
export function excerptParts(suggestion: Pick<LinkSuggestion, 'excerpt' | 'start' | 'end' | 'matched'>): TextParts {
  const { excerpt, start, end, matched } = suggestion;
  if (!excerpt) {
    return { before: '', words: matched, after: '' };
  }
  const cut = start > EXCERPT_CHARS;
  const at = Math.min(start, EXCERPT_CHARS) + (cut ? 1 : 0);
  const to = at + (end - start);
  return { before: excerpt.slice(0, at), words: excerpt.slice(at, to), after: excerpt.slice(to) };
}

/** The characters of a paragraph kept at most on each side of the words ("more context" of a long paragraph) */
export const PARAGRAPH_CHARS = 600;

/** A line which ends a paragraph of Markdown: a blank line or a heading */
const isBreak = (line: string) => !line.trim() || /^#{1,6}\s/.test(line);

/**
 * The bounds of the paragraph of a part of a text: its lines up to a blank line or a heading (in Markdown, a single
 * line break does not end a paragraph), a heading alone, and PARAGRAPH_CHARS at most on each side, cut between words
 */
export function paragraphBounds(text: string, start: number, end: number): [number, number] {
  let first = text.lastIndexOf('\n', start - 1) + 1;
  let last = text.indexOf('\n', end);
  if (last < 0) {
    last = text.length;
  }
  if (!isBreak(text.slice(first, last))) {
    while (first > 0) {
      const previous = text.lastIndexOf('\n', first - 2) + 1;
      if (isBreak(text.slice(previous, first - 1))) {
        break;
      }
      first = previous;
    }
    while (last < text.length) {
      const next = text.indexOf('\n', last + 1);
      const nextEnd = next < 0 ? text.length : next;
      if (isBreak(text.slice(last + 1, nextEnd))) {
        break;
      }
      last = nextEnd;
    }
  }
  if (start - first > PARAGRAPH_CHARS) {
    const space = text.indexOf(' ', start - PARAGRAPH_CHARS);
    first = space < 0 || space >= start ? start - PARAGRAPH_CHARS : space + 1;
  }
  if (last - end > PARAGRAPH_CHARS) {
    const space = text.lastIndexOf(' ', end + PARAGRAPH_CHARS);
    last = space <= end ? end + PARAGRAPH_CHARS : space;
  }
  return [first, last];
}

/** The whole paragraph of the words, cut around them (the "more context" of the list), "…" where it is shortened */
export function paragraphParts(text: string, start: number, end: number): TextParts {
  const [first, last] = paragraphBounds(text, start, end);
  const cutBefore = first > 0 && text[first - 1] !== '\n';
  const cutAfter = last < text.length && text[last] !== '\n';
  return {
    before: (cutBefore ? '…' : '') + text.slice(first, start),
    words: text.slice(start, end),
    after: text.slice(end, last) + (cutAfter ? '…' : ''),
  };
}

/** The words of a text a moderator can pick, and what is between them */
export type Token = { text: string; start: number; end: number; word: boolean; inLink: boolean };

const WORD_RE = /[\p{L}\p{N}]+(?:[-‑'’][\p{L}\p{N}]+)*/gu;
const LINK_RE = /\[\[[^\]]*\]\]/g;

/**
 * The paragraph around a part of a text, in tokens: the words (letters and digits, with the hyphens and apostrophes
 * inside) and what separates them. The words of a link cannot be picked
 */
export function tokenize(text: string, start: number, end: number): Token[] {
  const [first, last] = paragraphBounds(text, start, end);
  const links = [...text.matchAll(LINK_RE)].map((m) => [m.index, m.index + m[0].length]);
  const tokens: Token[] = [];
  let previous = first;
  for (const match of text.slice(first, last).matchAll(WORD_RE)) {
    const from = first + match.index;
    const to = from + match[0].length;
    if (from > previous) {
      tokens.push({ text: text.slice(previous, from), start: previous, end: from, word: false, inLink: false });
    }
    const inLink = links.some(([a, b]) => from < b && to > a);
    tokens.push({ text: match[0], start: from, end: to, word: true, inLink });
    previous = to;
  }
  if (last > previous) {
    tokens.push({ text: text.slice(previous, last), start: previous, end: last, word: false, inLink: false });
  }
  return tokens;
}

/**
 * The words of the link after a click on a word: one outside extends them to it, their first or last one takes it out.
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
      return [inside[1].start, end];
    }
    if (token === inside[inside.length - 1]) {
      return [start, inside[inside.length - 2].end];
    }
    return null;
  }
  const from = Math.min(start, token.start);
  const to = Math.max(end, token.end);
  if (tokens.some((t) => t.inLink && t.start < to && t.end > from)) {
    return null;
  }
  return [from, to];
}

/** The link written in the text */
export function wikiLink(target: Pick<SuggestedDocument, 'document_id' | 'document_type'>, words: string): string {
  const path = LINK_PATHS[target.document_type ?? ''] ?? 'waypoints';
  return `[[${path}/${target.document_id}|${words}]]`;
}

/** The range of a document (or else its first area): where it is, at a glance */
export function mainArea(document: SuggestedDocument): string | null {
  const areas = document.areas ?? [];
  const area = areas.find((a) => a.area_type === 'range') ?? areas[0];
  return area?.title ?? null;
}

/**
 * The precision of a rule: the suggestions applied as suggested, of those the moderators decided (applied, corrected,
 * dismissed); null before any decision
 */
export function precision(decisions: Record<string, number>): { share: number; decided: number } | null {
  const applied = decisions.applied ?? 0;
  const decided = applied + (decisions.corrected ?? 0) + (decisions.dismissed ?? 0);
  return decided ? { share: applied / decided, decided } : null;
}
