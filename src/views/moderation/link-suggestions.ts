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

/** The text fields in the order the page of a document shows them: a waypoint but an access shows its description first */
export function fieldOrder(document?: Pick<SuggestedDocument, 'document_type' | 'waypoint_type'>): string[] {
  if (document?.document_type !== 'w' || document.waypoint_type === 'access') {
    return FIELD_ORDER;
  }
  return FIELD_ORDER.map((field) => (field === 'access' ? 'description' : field === 'description' ? 'access' : field));
}

/** The suggestions in the order of their words in the document: by field, then by place in it */
export function inTextOrder<T extends { field: string; start: number }>(
  suggestions: T[],
  document?: Pick<SuggestedDocument, 'document_type' | 'waypoint_type'>
): T[] {
  const order = fieldOrder(document);
  const rank = (field: string) => {
    const at = order.indexOf(field);
    return at < 0 ? order.length : at;
  };
  return [...suggestions].sort((a, b) => rank(a.field) - rank(b.field) || a.start - b.start);
}

type Place = { field: string; start: number };

/** Whether the document of a suggestion is linked already: before its words in the document, or only after them */
export function linkedAlready(
  suggestion: Pick<LinkSuggestion, 'field' | 'start' | 'links'>,
  document?: Pick<SuggestedDocument, 'document_type' | 'waypoint_type'>
): 'before' | 'after' | null {
  const links: Place[] = (suggestion.links ?? []).map(([field, start]) => ({ field, start }));
  if (!links.length) {
    return null;
  }
  return inTextOrder<Place>([...links, suggestion], document)[0] === suggestion ? 'after' : 'before';
}

/**
 * One suggestion per document not linked yet: its main mention (the first out of the summary and the headings), else
 * the first given
 */
export function onePerDocument<T extends Pick<LinkSuggestion, 'target' | 'main' | 'links'>>(suggestions: T[]): T[] {
  const chosen = new Map<number, T>();
  for (const suggestion of suggestions) {
    const id = suggestion.target.document_id;
    if (!suggestion.links?.length && (!chosen.has(id) || (suggestion.main && !chosen.get(id)!.main))) {
      chosen.set(id, suggestion);
    }
  }
  return [...chosen.values()];
}

const SURROGATES = /[\uD800-\uDFFF]/;

/**
 * The index in a JavaScript string (UTF-16 units) of a position the API counts in characters (code points, Python):
 * they differ after a character outside the basic plane (an emoji)
 */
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

/** The position in characters (code points, as the API counts) of an index in a JavaScript string */
export function toPoints(text: string, units: number): number {
  return SURROGATES.test(text) ? Array.from(text.slice(0, units)).length : units;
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
  // in characters, as the API cuts it
  const from = Math.min(start, EXCERPT_CHARS) + (cut ? 1 : 0);
  const at = toUnits(excerpt, from);
  const to = toUnits(excerpt, from + (end - start));
  return { before: excerpt.slice(0, at), words: excerpt.slice(at, to), after: excerpt.slice(to) };
}

/**
 * The excerpt of other words of a text than the suggested ones (a correction), cut as the API cuts those of the list.
 * The positions in characters, as the API counts them
 */
export function excerptAt(text: string, start: number, end: number): TextParts {
  const from = toUnits(text, Math.max(0, start - EXCERPT_CHARS));
  const to = toUnits(text, end + EXCERPT_CHARS);
  const flat = (part: string) => part.replace(/\n/g, ' ');
  return {
    before: (from > 0 ? '…' : '') + flat(text.slice(from, toUnits(text, start))),
    words: flat(text.slice(toUnits(text, start), toUnits(text, end))),
    after: flat(text.slice(toUnits(text, end), to)) + (to < text.length ? '…' : ''),
  };
}

/** The characters of a paragraph kept at most on each side of the words ("more context" of a long paragraph) */
export const PARAGRAPH_CHARS = 600;

/** A line which ends a paragraph of Markdown: a blank line or a heading */
const isBreak = (line: string) => !line.trim() || /^#{1,6}\s/.test(line);

/**
 * The bounds of the paragraph of a part of a text (indices of the JavaScript string): its lines up to a blank line or a
 * heading (in Markdown, a single line break does not end a paragraph), a heading alone, and PARAGRAPH_CHARS at most on
 * each side, cut between words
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
  // a cut without a space between the words keeps a character outside the basic plane (an emoji) whole
  if (LOW_SURROGATE.test(text.charAt(first))) {
    first--;
  }
  if (LOW_SURROGATE.test(text.charAt(last))) {
    last++;
  }
  return [first, last];
}

const LOW_SURROGATE = /[\uDC00-\uDFFF]/;

/**
 * The whole paragraph of the words, cut around them (the "more context" of the list), "…" where it is shortened. The
 * positions in characters, as the API counts them
 */
export function paragraphParts(text: string, startPoint: number, endPoint: number): TextParts {
  const start = toUnits(text, startPoint);
  const end = toUnits(text, endPoint);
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
 * inside) and what separates them. The words of a link cannot be picked. The positions in characters, as the API counts
 * them, those of the tokens too
 */
export function tokenize(text: string, startPoint: number, endPoint: number): Token[] {
  const tokens = tokenizeUnits(text, toUnits(text, startPoint), toUnits(text, endPoint));
  if (!SURROGATES.test(text) || !tokens.length) {
    return tokens;
  }
  // the tokens follow each other: the text before them counted once, then each token
  let point = toPoints(text, tokens[0]!.start);
  return tokens.map((token) => {
    const start = point;
    point += Array.from(token.text).length;
    return { ...token, start, end: point };
  });
}

function tokenizeUnits(text: string, start: number, end: number): Token[] {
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

/**
 * A write whose outcome is unknown: no answer (network, timeout), or a gateway's error (the API may have saved it
 * before the gateway gave up). The list then loads again, as after a change
 */
export function mayHaveSaved(error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === undefined || status === 502 || status === 503 || status === 504;
}

type Gettext = (text: string) => string;

/**
 * What a rule of the API finds, for the moderators ('' for a rule unknown here). Whole sentences: a rule is
 * `<where>_<which name>` (`assoc_full`), `generic_<kind>` or one of its own.
 */
export function ruleDescription(rule: string, $gettext: Gettext): string {
  switch (rule) {
    case 'assoc_full':
      return $gettext('The whole name of a document associated with the text (or with a document associated with it).');
    case 'assoc_short':
      return $gettext(
        'The name without its generic words ("Galise" for "Pointe de la Galise") of a document associated with the text.'
      );
    case 'assoc_prefixed':
      return $gettext('The whole title of a route associated with the text, with the name of its main waypoint.');
    case 'assoc_route_title':
      return $gettext('The title of a route associated with the text, without the name of its main waypoint.');
    case 'near_full':
      return $gettext('The whole name of a document within 10 km of the text, not associated with it.');
    case 'near_prefixed':
      return $gettext('The whole title of a route within 10 km of the text, not associated with it.');
    case 'near_route_title':
      return $gettext(
        'The title of a route within 10 km of the text, without the name of its main waypoint, not associated with it.'
      );
    case 'far_full':
      return $gettext(
        'The whole name of a document farther than 10 km (up to 30 km) or without a place, the only one of this name.'
      );
    case 'far_prefixed':
      return $gettext('The whole title of a route farther than 10 km (up to 30 km), the only one of this name.');
    case 'climbing_site':
      return $gettext(
        'The name of a climbing site: often the name of the village or the place near it too, which the text may mean.'
      );
    case 'generic_parking':
      return $gettext('Words such as "the car park" naming the only access point associated with the text.');
    case 'generic_hut':
      return $gettext('Words such as "the hut" naming the only hut associated with the text.');
    case 'generic_summit':
      return $gettext('Words such as "the summit" naming the only summit associated with the text.');
    case 'generic_pass':
      return $gettext('Words such as "the pass" naming the only pass associated with the text.');
    case 'generic_lake':
      return $gettext('Words such as "the lake" naming the only lake associated with the text.');
    case 'generic_shelter':
      return $gettext('Words such as "the shelter" naming the only shelter or bivouac associated with the text.');
    case 'duplicate':
      return $gettext(
        'A document linked several times in the text: the first link out of the summary and the headings is kept, the others are removed.'
      );
    case 'retarget':
      return $gettext('A link whose words name another document, associated or near: the link is moved to it.');
    default:
      return '';
  }
}
