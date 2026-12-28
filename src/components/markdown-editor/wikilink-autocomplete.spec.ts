import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';

import {
  MAX_QUERY,
  SEARCH_DELAY_MS,
  inCode,
  labelledLinkEnd,
  queryAt,
  selectedWords,
  titleMatches,
  useWikilinkAutocomplete,
} from './wikilink-autocomplete';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({ search: vi.fn(), outing: { getAll: vi.fn() } }));
vi.mock('@/js/apis/c2c', () => ({ default: api }));

describe('queryAt', () => {
  it('gives the [[ before the caret and the words typed after it', () => {
    expect(queryAt('Voir [[', 7)).toEqual({ start: 5, query: '' });
    expect(queryAt('Voir [[refuge des', 17)).toEqual({ start: 5, query: 'refuge des' });
    // the caret in the middle of the words
    expect(queryAt('Voir [[refuge des', 11)).toEqual({ start: 5, query: 'refu' });
  });

  it('gives nothing out of an unfinished [[', () => {
    expect(queryAt('', 0)).toBeNull();
    expect(queryAt('Voir [', 6)).toBeNull();
    expect(queryAt('[[routes/12|Arête]] puis', 24)).toBeNull();
    // ended, with a label, or written by hand
    expect(queryAt('[[refuge]', 9)).toBeNull();
    expect(queryAt('[[refuge|', 9)).toBeNull();
    expect(queryAt('[[routes/53', 11)).toBeNull();
    // on another line
    expect(queryAt('[[refuge\ndes', 12)).toBeNull();
    // too long to be a name
    expect(queryAt(`[[${'a'.repeat(MAX_QUERY + 1)}`, MAX_QUERY + 3)).toBeNull();
    // in code
    expect(queryAt('`[[refuge', 9)).toBeNull();
  });
});

describe('labelledLinkEnd', () => {
  const text = 'Voir [[routes/1|Voie]] et [[routes/1|Autre]]';
  const opening = '[[routes/1|';

  it('gives the end of the link whose label holds the selection', () => {
    expect(labelledLinkEnd(text, opening, 16, 20)).toBe(22);
    expect(labelledLinkEnd(text, opening, 18, 18)).toBe(22);
    expect(labelledLinkEnd(text, opening, 40, 40)).toBe(text.length);
    expect(labelledLinkEnd('[[routes/1|]]', opening, 11, 11)).toBe(13);
  });

  it('gives nothing out of the label', () => {
    for (const [from, to] of [
      [0, 0],
      [15, 15],
      [18, 21],
      [21, 21],
      [24, 24],
    ] as const) {
      expect(labelledLinkEnd(text, opening, from, to)).toBeNull();
    }
    expect(labelledLinkEnd('[[routes/1|Voie', opening, 13, 13)).toBeNull();
    expect(labelledLinkEnd('[[routes/1|Vo\nie]]', opening, 12, 12)).toBeNull();
  });
});

describe('inCode', () => {
  it('tells a code span and a code block', () => {
    expect(inCode('a `b` [[', 6)).toBe(false);
    expect(inCode('a `b [[', 5)).toBe(true);
    expect(inCode('```\n[[', 4)).toBe(true);
    expect(inCode('```\ncode\n```\n[[', 13)).toBe(false);
    // indented code, as the Code button writes it, but not an item of a list
    expect(inCode('text\n\n    [[', 12)).toBe(true);
    expect(inCode('\t[[', 1)).toBe(true);
    expect(inCode('* a\n    * [[', 10)).toBe(false);
  });
});

describe('selectedWords', () => {
  const select = (text: string, words: string) => {
    const start = text.indexOf(words);
    return selectedWords(text, start, start + words.length);
  };

  it('gives the words selected, without the spaces around them', () => {
    expect(select('Par la voie Absolue puis', ' la voie Absolue ')).toEqual({
      start: 4,
      end: 19,
      words: 'la voie Absolue',
    });
  });

  it('gives nothing where no link can be written', () => {
    expect(selectedWords('Voir', 2, 2)).toBeNull();
    expect(select('Voir   ici', '  ')).toBeNull();
    expect(select('une\ndeux', 'une\ndeux')).toBeNull();
    expect(select('a'.repeat(81), 'a'.repeat(81))).toBeNull();
    expect(select('Voir `Absolue`', 'Absolue')).toBeNull();
    // a link, or a part of one
    expect(select('Voir [[routes/1|la voie]] ici', 'voie')).toBeNull();
    expect(select('Voir [[routes/1|la voie]] ici', 'Voir [[routes/1|la voie]]')).toBeNull();
    expect(select('Voir [le site](https://a.org/voie)', 'voie')).toBeNull();
    expect(select('Voir [le site](/a/(b)/voie)', 'voie')).toBeNull();
    // an address: neither searched nor cut
    expect(select('Voir https://a.org/?token=1 ici', 'https://a.org/?token=1')).toBeNull();
    expect(select('Voir www.a.org/voie ici', 'voie')).toBeNull();
    expect(select('Voir [[routes/1|la voie]] ici', 'ici')).not.toBeNull();
  });
});

describe('titleMatches', () => {
  it('finds each word, accents and case ignored', () => {
    expect(titleMatches('Refuge des Écrins', 'ecrins refuge')).toBe(true);
    expect(titleMatches('Refuge des Écrins', 'refuge blanc')).toBe(false);
    expect(titleMatches('Refuge des Écrins', '')).toBe(true);
  });
});

describe('useWikilinkAutocomplete', () => {
  const hut = { document_id: 37614, type: 'w', title: 'Refuge des Cosmiques' } as C2cDocument;
  const summit = { document_id: 37323, type: 'w', title: 'Aiguille du Midi' } as C2cDocument;
  const image = { document_id: 9, type: 'i', title: 'Refuge vu du glacier' } as C2cDocument;
  const route = { document_id: 53872, type: 'r', title: 'Éperon des Cosmiques', title_prefix: 'Aiguille du Midi' };

  let scope: ReturnType<typeof effectScope>;
  let types = ['w', 'r'];
  let outingsOf: number | null = null;

  function setup() {
    scope = effectScope();
    return scope.run(() =>
      useWikilinkAutocomplete({
        id: 'list',
        associated: () => [hut, summit, image],
        types: () => types,
        outingsOf: () => outingsOf,
        lang: () => 'it',
        editedId: () => 53872,
        title: (document) => (document.title_prefix ? `${document.title_prefix} : ${document.title}` : document.title!),
      })
    )!;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    types = ['w', 'r'];
    outingsOf = null;
    api.outing.getAll.mockReset();
    api.search.mockReset();
    api.search.mockResolvedValue({
      data: {
        waypoints: { documents: [hut, { ...hut, document_id: 1, title: 'Cosmiques' }] },
        routes: { documents: [route] },
      },
    });
  });

  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
  });

  it('opens on [[ typed with the associated documents, no call', async () => {
    const list = setup();
    list.update('Voir [[', 7, 'typed');
    await nextTick();
    expect(list.open.value).toBe(true);
    expect(list.groups.value).toEqual([
      {
        key: 'associated',
        options: [
          { id: 'list-37614', document: hut },
          { id: 'list-37323', document: summit },
        ],
      },
    ]);
    expect(list.status.value).toBe('results');
    expect(list.activeId.value).toBe('list-37614');
    vi.advanceTimersByTime(SEARCH_DELAY_MS * 2);
    expect(api.search).not.toHaveBeenCalled();
  });

  it('opens on selected words, then searches others, the words kept', async () => {
    const list = setup();
    expect(list.openOn('Au refuge ici', 0, 13)).toBe(true);
    expect(list.openOn('Au refuge\nici', 0, 13)).toBe(false);
    list.close();
    expect(list.openOn('Au refuge ici', 3, 10)).toBe(true);
    expect(list.query.value).toBe('refuge');
    expect(list.activeId.value).toBe('list-37614');
    list.searchFor('cosmiques');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(api.search).toHaveBeenCalledWith(expect.objectContaining({ q: 'cosmiques' }));
    expect(list.selected.value).toEqual({ start: 3, end: 9, words: 'refuge' });

    list.close();
    expect(list.selected.value).toBeNull();
    // closed: nothing to search for
    list.searchFor('blanc');
    expect(list.query.value).toBe('');
  });

  it('does not open on a caret moved into an unfinished [[', () => {
    const list = setup();
    list.update('Voir [[cosm', 11, 'moved');
    expect(list.open.value).toBe(false);
  });

  it('searches after a pause, in the language edited, and puts the results under the associated ones', async () => {
    const list = setup();
    list.update('[[co', 4, 'typed');
    list.update('[[cos', 5, 'typed');
    list.update('[[cosm', 6, 'typed');
    await nextTick();
    expect(list.status.value).toBe('results');
    vi.advanceTimersByTime(SEARCH_DELAY_MS);
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(api.search).toHaveBeenCalledWith({ q: 'cosm', t: 'w,r', limit: 7, l: 'it', pl: 'it' });
    await vi.runAllTimersAsync();
    // the associated hut once, the edited route left out
    expect(list.groups.value.map((g) => [g.key, g.options.map((o) => o.document.document_id)])).toEqual([
      ['associated', [37614]],
      ['w', [1]],
    ]);

    // back to words already searched: no call
    list.update('[[cosmi', 7, 'typed');
    await vi.runAllTimersAsync();
    list.update('[[cosm', 6, 'typed');
    await vi.runAllTimersAsync();
    expect(api.search).toHaveBeenCalledTimes(2);
    expect(api.search.mock.calls[1]![0].q).toBe('cosmi');
  });

  it('searches the outings of a user when asked, under the site search', async () => {
    outingsOf = 286;
    const outing = { document_id: 648964, title: 'Aiguille du Midi: Cosmiques ridge', date_start: '2015-06-01' };
    api.outing.getAll.mockResolvedValue({ data: { documents: [outing], total: 1 } });
    const list = setup();
    list.update('[[cosm', 6, 'typed');
    await vi.runAllTimersAsync();
    expect(api.search.mock.calls[0]![0].t).toBe('w,r');
    expect(api.outing.getAll).toHaveBeenCalledWith({ q: 'cosm', u: 286, limit: 7, pl: 'it' });
    expect(list.groups.value.map((g) => [g.key, g.options.map((o) => o.document.document_id)])).toEqual([
      ['associated', [37614]],
      ['w', [1]],
      ['o', [648964]],
    ]);
    expect(api.outing.getAll).toHaveBeenCalledTimes(1);
  });

  it('keeps the results of one search when the other fails', async () => {
    outingsOf = 286;
    const outing = { document_id: 648964, title: 'Cosmiques ridge', type: 'o' };
    api.outing.getAll.mockResolvedValue({ data: { documents: [outing], total: 1 } });
    api.search.mockRejectedValue(new Error('down'));
    const list = setup();
    list.update('[[cosm', 6, 'typed');
    await vi.runAllTimersAsync();
    expect(list.groups.value.map((g) => g.key)).toEqual(['associated', 'o']);

    api.search.mockResolvedValue({ data: { waypoints: { documents: [{ ...hut, document_id: 1 }] } } });
    api.outing.getAll.mockRejectedValue(new Error('down'));
    list.update('[[cosmi', 7, 'typed');
    await vi.runAllTimersAsync();
    expect(list.groups.value.map((g) => g.key)).toEqual(['associated', 'w']);
  });

  it('drops the answer of a search older than the words typed since', async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.search.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const list = setup();
    list.update('[[cosm', 6, 'typed');
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS);
    // closed and opened again on the same words: a new search, answered first
    list.dismiss();
    list.update('[[cosm', 6, 'forced');
    await vi.runAllTimersAsync();
    expect(list.groups.value.map((g) => g.key)).toEqual(['associated', 'w']);
    answer({ data: {} });
    await vi.runAllTimersAsync();
    expect(list.groups.value.map((g) => g.key)).toEqual(['associated', 'w']);
  });

  it('does not search outings for no user', async () => {
    const list = setup();
    list.update('[[cosm', 6, 'typed');
    await vi.runAllTimersAsync();
    expect(api.outing.getAll).not.toHaveBeenCalled();
  });

  it('says when nothing is found, and a space then closes it for this [[', async () => {
    api.search.mockResolvedValue({ data: {} });
    const list = setup();
    list.update('[[xyz', 5, 'typed');
    await vi.runAllTimersAsync();
    expect(list.status.value).toBe('none');
    list.update('[[xyz ', 6, 'typed');
    expect(list.open.value).toBe(false);
    list.update('[[xyz a', 7, 'typed');
    expect(list.open.value).toBe(false);
    // Ctrl+Space
    list.update('[[xyz a', 7, 'forced');
    expect(list.open.value).toBe(true);
  });

  it('keeps a space when there are results: titles have spaces', async () => {
    const list = setup();
    list.update('[[refuge', 8, 'typed');
    await vi.runAllTimersAsync();
    list.update('[[refuge ', 9, 'typed');
    expect(list.open.value).toBe(true);
  });

  it('closes when the caret leaves, stays closed after Esc until Ctrl+Space', () => {
    const list = setup();
    list.update('a [[ref', 7, 'typed');
    list.update('a [[ref', 1, 'moved');
    expect(list.open.value).toBe(false);

    list.update('a [[ref', 7, 'typed');
    list.dismiss();
    list.update('a [[refu', 8, 'typed');
    expect(list.open.value).toBe(false);
    list.update('a [[refu', 8, 'forced');
    expect(list.open.value).toBe(true);
  });

  it('moves the active option, around', () => {
    const list = setup();
    list.update('[[', 2, 'typed');
    list.move(1);
    expect(list.activeId.value).toBe('list-37323');
    list.move(1);
    expect(list.activeId.value).toBe('list-37614');
    list.move(-1);
    expect(list.activeId.value).toBe('list-37323');
  });

  it('waits for 3 letters before searching', async () => {
    const list = setup();
    list.update('[[zz', 4, 'typed');
    await vi.runAllTimersAsync();
    expect(list.status.value).toBe('short');
    expect(api.search).not.toHaveBeenCalled();
  });
});
