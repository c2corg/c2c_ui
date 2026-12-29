// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  excerptAt,
  excerptParts,
  FIELD_ORDER,
  fieldOrder,
  inTextOrder,
  linkedAlready,
  mayHaveSaved,
  mainArea,
  onePerDocument,
  PARAGRAPH_CHARS,
  paragraphParts,
  pickWord,
  tokenize,
  toPoints,
  toUnits,
  wikiLink,
  precision,
  ruleDescription,
} from './link-suggestions';

describe('excerptParts', () => {
  it('finds the words at the start of a text', () => {
    expect(excerptParts({ excerpt: 'Galise par la crête…', start: 0, end: 6, matched: 'Galise' })).toEqual({
      before: '',
      words: 'Galise',
      after: ' par la crête…',
    });
  });

  it('finds the words after a cut start', () => {
    const text = 'x'.repeat(100) + ' Galise et plus';
    const start = 101;
    const excerpt = '…' + text.slice(start - 60);
    expect(excerptParts({ excerpt, start, end: start + 6, matched: 'Galise' })).toEqual({
      before: '…' + 'x'.repeat(59) + ' ',
      words: 'Galise',
      after: ' et plus',
    });
  });

  it('shows the words alone without an excerpt', () => {
    expect(excerptParts({ excerpt: null, start: 3, end: 9, matched: 'Galise' }).words).toBe('Galise');
  });
});

describe('excerptAt', () => {
  it('cuts a text around the words as the API does, its positions in characters', () => {
    const text = '🏔' + 'x'.repeat(99) + ' la\nGalise ' + 'y'.repeat(100);
    expect(excerptAt(text, 101, 110)).toEqual({
      before: '…' + 'x'.repeat(59) + ' ',
      words: 'la Galise',
      after: ' ' + 'y'.repeat(59) + '…',
    });
    expect(excerptAt('🏔 la Galise.', 2, 11)).toEqual({ before: '🏔 ', words: 'la Galise', after: '.' });
  });
});

describe('inTextOrder', () => {
  it('sorts by field as the document shows them, then by place', () => {
    const items = [
      { id: 1, field: 'gear', start: 0 },
      { id: 2, field: 'description', start: 50 },
      { id: 3, field: 'description', start: 10 },
      { id: 4, field: 'summary', start: 30 },
    ];
    expect(inTextOrder(items).map((i) => i.id)).toEqual([4, 3, 2, 1]);
  });
});

describe('linkedAlready', () => {
  it('tells a link before the words from one after them only, in the order of the page', () => {
    const at = (field: string, start: number, links: [string, number, number][]) =>
      linkedAlready({ field, start, links }, { document_type: 'r' });
    expect(at('description', 50, [])).toBeNull();
    expect(at('description', 50, [['description', 10, 30]])).toBe('before');
    expect(at('description', 50, [['description', 90, 120]])).toBe('after');
    expect(at('description', 50, [['remarks', 0, 20]])).toBe('after');
    expect(
      at('description', 50, [
        ['remarks', 0, 20],
        ['summary', 90, 120],
      ])
    ).toBe('before');
    // an older API
    expect(linkedAlready({ field: 'description', start: 50 })).toBeNull();
  });
});

describe('onePerDocument', () => {
  const mention = (id: number, document_id: number, main: boolean, links: [string, number, number][] = []) => ({
    id,
    main,
    links,
    target: { document_id, document_type: 'w', title: '', title_prefix: null },
  });

  it('takes the main mention of each document not linked, else its first one', () => {
    const list = [
      mention(1, 7, false),
      mention(2, 7, true),
      mention(3, 7, false),
      mention(4, 8, false),
      mention(5, 8, false),
      mention(6, 9, true, [['description', 0, 10]]),
    ];
    expect(onePerDocument(list).map((s) => s.id)).toEqual([2, 4]);
  });
});

describe('paragraphParts', () => {
  it('keeps the paragraph of the words, up to the blank lines', () => {
    const text = 'Intro.\n\nMonter à la Galise\npar le col.\n\nFin.';
    const start = text.indexOf('Galise');
    expect(paragraphParts(text, start, start + 6)).toEqual({
      before: 'Monter à la ',
      words: 'Galise',
      after: '\npar le col.',
    });
  });

  it('keeps the lines of a list, not the line of the words alone', () => {
    const text =
      "## Vercors\n19. La Goulandière, pas du Ranc\n20. Rochers d'Herbouilly : pas de l'Âne\n21. Vierge du Vercors";
    const start = text.indexOf('Rochers');
    const parts = paragraphParts(text, start, start + 20);
    expect(parts.before).toBe('19. La Goulandière, pas du Ranc\n20. ');
    expect(parts.after).toBe(" : pas de l'Âne\n21. Vierge du Vercors");
  });

  it('keeps a heading alone', () => {
    const text = 'Avant.\n## Accès par la Galise\nAprès.';
    const start = text.indexOf('Galise');
    expect(paragraphParts(text, start, start + 6)).toEqual({ before: '## Accès par la ', words: 'Galise', after: '' });
  });

  it('cuts a long paragraph between words', () => {
    const words = Array.from({ length: 400 }, (_, i) => `mot${i}`).join(' ');
    const text = `${words} Galise ${words}`;
    const start = text.indexOf('Galise');
    const parts = paragraphParts(text, start, start + 6);
    expect(parts.before.startsWith('…mot')).toBe(true);
    expect(parts.before.length).toBeLessThanOrEqual(PARAGRAPH_CHARS + 1);
    expect(parts.after.endsWith('…')).toBe(true);
    expect(parts.after.length).toBeLessThanOrEqual(PARAGRAPH_CHARS + 1);
    expect(parts.after).toMatch(/\d…$/);
  });
});

describe('tokenize and pickWord', () => {
  const text = "Pointe de la Galise, voir [[routes/1|l'arête]] et l'Aiguille-Rouge";
  const tokens = tokenize(text, 13, 19);
  const word = (w: string) => tokens.find((t) => t.text === w)!;

  it('cuts the words, those of a link marked', () => {
    expect(tokens.filter((t) => t.word).map((t) => t.text)).toEqual([
      'Pointe',
      'de',
      'la',
      'Galise',
      'voir',
      'routes',
      '1',
      "l'arête",
      'et',
      "l'Aiguille-Rouge",
    ]);
    expect(word('routes').inLink).toBe(true);
    expect(word('Galise').inLink).toBe(false);
  });

  it('extends the words to the one clicked', () => {
    expect(pickWord(tokens, [13, 19], word('Pointe'))).toEqual([0, 19]);
  });

  it('takes out the first or last word, not the middle one or the last one left', () => {
    expect(pickWord(tokens, [0, 19], word('Pointe'))).toEqual([7, 19]);
    expect(pickWord(tokens, [0, 19], word('Galise'))).toEqual([0, 12]);
    expect(pickWord(tokens, [0, 19], word('de'))).toBeNull();
    expect(pickWord(tokens, [13, 19], word('Galise'))).toBeNull();
  });

  it('never goes into or across a link', () => {
    expect(pickWord(tokens, [13, 19], word('routes'))).toBeNull();
    expect(pickWord(tokens, [13, 19], word('et'))).toBeNull();
  });
});

describe('wikiLink and mainArea', () => {
  it('writes the link of the type', () => {
    expect(wikiLink({ document_id: 5, document_type: 'r' }, 'Face N')).toBe('[[routes/5|Face N]]');
    expect(wikiLink({ document_id: 7, document_type: 'w' }, 'Galise')).toBe('[[waypoints/7|Galise]]');
  });

  it('takes the range first', () => {
    const doc = { document_id: 1, document_type: 'w', title: 'x', title_prefix: null };
    expect(mainArea(doc)).toBeNull();
    expect(
      mainArea({
        ...doc,
        areas: [
          { document_id: 2, area_type: 'country', title: 'France' },
          { document_id: 3, area_type: 'range', title: 'Vanoise' },
        ],
      })
    ).toBe('Vanoise');
  });
});

describe('precision', () => {
  it('counts the suggestions applied of those the moderators decided', () => {
    expect(precision({ applied: 9, corrected: 0, dismissed: 1, linked_by_contributor: 5 })).toEqual({
      share: 0.9,
      decided: 10,
    });
    expect(precision({ linked_by_contributor: 5 })).toBeNull();
  });
});

describe('code points', () => {
  // the API counts in code points, JavaScript strings in UTF-16 units: an emoji is 1 point, 2 units
  const text = '😀 Galise et 😀 Bertol';

  it('converts between points and units', () => {
    expect(toUnits(text, 2)).toBe(3);
    expect(toPoints(text, 3)).toBe(2);
    expect(toUnits('Galise', 4)).toBe(4);
    expect(toUnits(text, text.length + 5)).toBe(text.length);
  });

  it('highlights the words found after an emoji', () => {
    const parts = paragraphParts(text, 2, 8);
    expect(parts.words).toBe('Galise');
    const later = paragraphParts(text, 14, 20);
    expect(later.words).toBe('Bertol');
  });

  it('does not cut an emoji in two when the paragraph is shortened', () => {
    const long = '😀' + '!'.repeat(PARAGRAPH_CHARS - 1) + 'Galise' + '!'.repeat(PARAGRAPH_CHARS - 1) + '😀';
    const start = PARAGRAPH_CHARS;
    const tokens = tokenize(long, start, start + 6);
    const galise = tokens.find((token) => token.text === 'Galise')!;
    expect([galise.start, galise.end]).toEqual([start, start + 6]);
    expect(tokens[0]!.text.startsWith('😀')).toBe(true);
    expect(tokens.at(-1)!.text.endsWith('😀')).toBe(true);
    expect(paragraphParts(long, start, start + 6).words).toBe('Galise');
  });

  it('gives the tokens in code points', () => {
    const tokens = tokenize(text, 2, 8);
    const galise = tokens.find((token) => token.text === 'Galise')!;
    expect([galise.start, galise.end]).toEqual([2, 8]);
    const bertol = tokens.find((token) => token.text === 'Bertol')!;
    expect([bertol.start, bertol.end]).toEqual([14, 20]);
  });
});

describe('fieldOrder', () => {
  it('puts the description before the access, but for an access point', () => {
    const hut = fieldOrder({ document_type: 'w', waypoint_type: 'hut' });
    expect(hut.indexOf('description')).toBeLessThan(hut.indexOf('access'));
    const parking = fieldOrder({ document_type: 'w', waypoint_type: 'access' });
    expect(parking.indexOf('access')).toBeLessThan(parking.indexOf('description'));
    expect(fieldOrder()).toEqual(FIELD_ORDER);
  });

  it('sorts the suggestions of a hut in the order of its page', () => {
    const sorted = inTextOrder(
      [
        { field: 'access', start: 0 },
        { field: 'description', start: 5 },
      ],
      { document_type: 'w', waypoint_type: 'hut' }
    );
    expect(sorted.map((s) => s.field)).toEqual(['description', 'access']);
  });
});

describe('mayHaveSaved', () => {
  it('counts a write with no answer or a gateway error as maybe saved, not one the API refused', () => {
    expect(mayHaveSaved(new Error('Network Error'))).toBe(true);
    expect(mayHaveSaved({ response: { status: 504 } })).toBe(true);
    expect(mayHaveSaved({ response: { status: 502 } })).toBe(true);
    expect(mayHaveSaved({ response: { status: 409 } })).toBe(false);
    expect(mayHaveSaved({ response: { status: 500 } })).toBe(false);
  });
});

describe('ruleDescription', () => {
  const $gettext = (text: string) => text;

  it('tells what each rule of the API finds', () => {
    const rules = [
      ...['assoc', 'near'].flatMap((where) => ['full', 'prefixed', 'route_title'].map((name) => `${where}_${name}`)),
      'assoc_short',
      'far_full',
      'far_prefixed',
      ...['parking', 'hut', 'summit', 'pass', 'lake', 'shelter'].map((kind) => `generic_${kind}`),
      'climbing_site',
      'duplicate',
      'retarget',
    ];
    const descriptions = rules.map((rule) => ruleDescription(rule, $gettext));
    expect(descriptions.every((description) => description.length > 0)).toBe(true);
    // one each
    expect(new Set(descriptions).size).toBe(rules.length);
  });

  it('tells nothing of a rule unknown here', () => {
    expect(ruleDescription('newer_rule', $gettext)).toBe('');
  });
});
