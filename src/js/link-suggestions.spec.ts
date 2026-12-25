// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  excerptParts,
  fromMatched,
  lineTokens,
  namesElsewhere,
  pickWord,
  remap,
  toUnits,
  wikiLinkFor,
  type EditorSuggestion,
} from './link-suggestions';

const hut = {
  document_id: 104115,
  document_type: 'w',
  waypoint_type: 'hut',
  title: 'Refuge des Écrins',
  title_prefix: null,
  elevation: 3175,
  areas: [],
};

const TEXT = 'Depuis le refuge des Écrins, rejoindre le glacier Blanc.';

const suggestion = (changes: Partial<EditorSuggestion> = {}): EditorSuggestion => ({
  field: 'description',
  start: 10,
  end: 27,
  matched: 'refuge des Écrins',
  mentions: [],
  target: hut,
  ...changes,
});

describe('toUnits', () => {
  it('counts the characters outside the basic plane as two units', () => {
    expect(toUnits('abc', 2)).toBe(2);
    expect(toUnits('😀 refuge', 2)).toBe(3);
  });
});

describe('fromMatched', () => {
  it('converts the positions, keeps the mentions of the same field, and drops what does not match the text', () => {
    const texts = { description: '😀 Refuge du Carro, puis le Refuge du Carro.', summary: 'Refuge du Carro' };
    const found = fromMatched(
      [
        {
          field: 'description',
          start: 2,
          end: 17,
          matched: 'Refuge du Carro',
          mentions: [
            ['description', 27, 42],
            ['summary', 0, 15],
          ],
          target: hut,
        },
        { field: 'description', start: 0, end: 3, matched: 'not there', mentions: [], target: hut },
        { field: 'remarks', start: 0, end: 3, matched: 'abc', mentions: [], target: hut },
      ],
      texts
    );
    expect(found).toEqual([
      { field: 'description', start: 3, end: 18, matched: 'Refuge du Carro', mentions: [[28, 43]], target: hut },
    ]);
  });
});

describe('remap', () => {
  it('moves the suggestions after an edit before them', () => {
    const after = 'Ensuite, depuis le refuge des Écrins, rejoindre le glacier Blanc.';
    const moved = remap([suggestion()], TEXT, 'Ensuite, d' + TEXT.slice(1));
    expect(moved).toHaveLength(1);
    expect(after.slice(moved[0]!.start, moved[0]!.end)).toBe('refuge des Écrins');
  });

  it('keeps the suggestions before an edit, and moves their mentions after it', () => {
    const text = 'Le refuge des Écrins. Puis le refuge des Écrins.';
    const changed = text + ' Fin.';
    expect(remap([suggestion({ start: 3, end: 20, mentions: [[30, 47]] })], text, changed)).toEqual([
      suggestion({ start: 3, end: 20, mentions: [[30, 47]] }),
    ]);
    const inserted = 'Le refuge des Écrins. Ensuite, puis le refuge des Écrins.';
    const [kept] = remap([suggestion({ start: 3, end: 20, mentions: [[30, 47]] })], text, inserted);
    expect(inserted.slice(...kept!.mentions[0]!)).toBe('refuge des Écrins');
  });

  it('drops the suggestions whose words are edited, or touched', () => {
    expect(remap([suggestion()], TEXT, TEXT.replace('Écrins,', 'Ecrins,'))).toEqual([]);
    // typed right after the words: they may go on
    expect(remap([suggestion()], TEXT, TEXT.replace('Écrins,', 'Écrinss,'))).toEqual([]);
  });

  it('gives the same suggestions back when the text did not change', () => {
    const list = [suggestion()];
    expect(remap(list, TEXT, TEXT)).toBe(list);
  });
});

describe('wikiLinkFor', () => {
  it('writes the link of the type of the document', () => {
    expect(wikiLinkFor(hut, 'refuge des Écrins')).toBe('[[waypoints/104115|refuge des Écrins]]');
    expect(wikiLinkFor({ document_id: 53811, document_type: 'r' }, 'la voie [normale]')).toBe(
      '[[routes/53811|la voie normale]]'
    );
  });
});

describe('namesElsewhere', () => {
  // the texts of https://www.camptocamp.org/routes/169199 reported on the forum
  const summary = 'Attaquer par Taoudeni ou par Les singes en hiver (relais commun à la vire).';
  const description = 'Par [[routes/57196|Taoudeni]]. Commun avec Les singes en hiver.';
  const singes = suggestion({
    matched: 'singes en hiver',
    target: { ...hut, document_id: 57240, document_type: 'r', title: 'Singes en hiver' },
  });

  it('gives the names of the field linked or suggested in another one', () => {
    expect(namesElsewhere('summary', { summary, description }, [singes])).toEqual([
      { name: 'Taoudeni', field: 'description', linked: true },
      { name: 'singes en hiver', field: 'description', linked: false },
    ]);
  });

  it('leaves out its own suggestions, the names not written, or written in a longer word', () => {
    expect(namesElsewhere('description', { summary, description }, [singes])).toEqual([]);
    expect(namesElsewhere('summary', { summary: 'Rien ici', description }, [singes])).toEqual([]);
    expect(namesElsewhere('summary', { summary: 'Taoudenis', description }, [])).toEqual([]);
    expect(namesElsewhere('gear', { summary, description }, [singes])).toEqual([]);
  });

  it('leaves out a document the field links too, and a word of every day', () => {
    const linked = 'Taoudeni, voir [[routes/57196|cette voie]]';
    expect(namesElsewhere('summary', { summary: linked, description }, [])).toEqual([]);
    const parking = 'Du [[waypoints/1|parking]]';
    expect(namesElsewhere('summary', { summary: 'Un autre parking', description: parking }, [])).toEqual([]);
  });

  it('counts the links by address, as the API', () => {
    const address = 'https://www.camptocamp.org/routes/57196';
    const linked = `Taoudeni [voir](${address})`;
    expect(namesElsewhere('summary', { summary: linked, description }, [])).toEqual([]);
    expect(namesElsewhere('summary', { summary: 'Taoudeni', description: `[Taoudeni](${address}/fr)` }, [])).toEqual([
      { name: 'Taoudeni', field: 'description', linked: true },
    ]);
  });

  it('ignores accents and case, and does not find a name in the words of a link', () => {
    const texts = { summary: 'Rappels de Torquemada', description: '[[routes/54879|Torquémada]]' };
    expect(namesElsewhere('summary', texts, [])).toHaveLength(1);
    expect(namesElsewhere('summary', { ...texts, summary: '[[routes/1|Torquemada]]' }, [])).toEqual([]);
  });
});

describe('excerptParts', () => {
  it('cuts the text between words around the words', () => {
    expect(excerptParts(TEXT, 42, 55, 12)).toEqual({
      before: '…le ',
      words: 'glacier Blanc',
      after: '.',
    });
    expect(excerptParts('a\n\nb refuge c', 5, 11)).toEqual({ before: 'a b ', words: 'refuge', after: ' c' });
  });
});

describe('lineTokens and pickWord', () => {
  const text = 'Monter.\nDépart de la gare du Buet à [[waypoints/1|Vallorcine]].';
  const buet = text.indexOf('Buet');
  const tokens = lineTokens(text, buet, buet + 4);
  const word = (w: string) => tokens.find((t) => t.text === w)!;

  it('cuts the line in words, those of a link marked', () => {
    expect(tokens[0]!.text).toBe('Départ');
    expect(word('Vallorcine').inLink).toBe(true);
    expect(word('Buet').inLink).toBe(false);
  });

  it('extends the words of the link, and takes out their first or last one', () => {
    const wider = pickWord(tokens, [buet, buet + 4], word('gare'))!;
    expect(text.slice(...wider)).toBe('gare du Buet');
    expect(text.slice(...pickWord(tokens, wider, word('gare'))!)).toBe('du Buet');
    expect(pickWord(tokens, wider, word('du'))).toBeNull();
    expect(pickWord(tokens, [buet, buet + 4], word('Buet'))).toBeNull();
    expect(pickWord(tokens, [buet, buet + 4], word('Vallorcine'))).toBeNull();
  });

  it('does not extend the words over the marks of an emphasis or of code', () => {
    const marked = '*Refuge* du Buet, `Col` du Buet';
    const marks = lineTokens(marked, 1, 7);
    const at = (w: string, from = 0) => marks.find((t) => t.text === w && t.start >= from)!;
    expect(pickWord(marks, [1, 7], at('Buet'))).toBeNull();
    expect(pickWord(marks, [marked.indexOf('Col'), marked.indexOf('Col') + 3], at('Buet', 20))).toBeNull();
    // without marks between: extended
    const du = marked.indexOf('du');
    expect(marked.slice(...pickWord(marks, [du, du + 2], at('Buet'))!)).toBe('du Buet');
  });
});
