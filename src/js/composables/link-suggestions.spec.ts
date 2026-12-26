import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

import { MIN_INTERVAL_MS, PAUSE_MS, useLinkSuggestions } from './link-suggestions';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({ matchLinkSuggestions: vi.fn() }));
vi.mock('@/js/apis/c2c', () => ({ default: api }));
const preferences = vi.hoisted(() => {
  const values: Record<string, unknown> = {};
  return { values, get: (key: string) => values[key], set: (key: string, value: unknown) => (values[key] = value) };
});
vi.mock('@/stores/synced-preferences', () => ({ useSyncedPreferencesStore: () => preferences }));

const hut = {
  document_id: 104115,
  document_type: 'w',
  waypoint_type: 'hut',
  title: 'Refuge des Écrins',
  title_prefix: null,
  elevation: 3175,
  areas: [],
};

const TEXT = 'Depuis le refuge des Écrins, monter.';

// an answer for the text given, the name found where it is
const answer = (text = TEXT, analysed = true) =>
  Promise.resolve({
    data: {
      analysed,
      suggestions: text.includes('refuge des Écrins')
        ? [
            {
              field: 'description',
              start: text.indexOf('refuge des Écrins'),
              end: text.indexOf('refuge des Écrins') + 17,
              matched: 'refuge des Écrins',
              mentions: [],
              target: hut,
            },
          ]
        : [],
    },
  });

const route = (changes: Partial<C2cDocument> = {}): C2cDocument => ({
  document_id: 53811,
  type: 'r',
  geometry: { geom: '{"type": "Point", "coordinates": [711852.2, 5604640.9]}' },
  locales: [{ lang: 'fr', title: 'Versant N', description: TEXT, summary: null } as never],
  associations: { waypoints: [{ document_id: 104115 }, { document_id: 37978 }], routes: [], images: [{}] } as never,
  ...changes,
});

function setup(document: C2cDocument | null = route(), documentType = 'route') {
  const doc = ref<C2cDocument | undefined>(document ?? undefined);
  const scope = effectScope();
  const suggestions = scope.run(() =>
    useLinkSuggestions({ document: doc, documentType: ref(documentType), lang: ref('fr') })
  )!;
  const type = async (text: string) => {
    (doc.value!.locales![0] as unknown as { description: string }).description = text;
    await nextTick();
  };
  return { doc, scope, suggestions, type };
}

describe('useLinkSuggestions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    api.matchLinkSuggestions.mockReset();
    api.matchLinkSuggestions.mockImplementation((body: { fields: { description: string } }) =>
      answer(body.fields.description)
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks as soon as the document is there, with the texts, the associations and the point of the editor', async () => {
    const { suggestions } = setup();
    expect(suggestions.status.value).toBe('loading');
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();

    expect(api.matchLinkSuggestions).toHaveBeenCalledWith({
      document_id: 53811,
      document_type: 'r',
      article_type: undefined,
      lang: 'fr',
      fields: { description: TEXT },
      associations: [104115, 37978],
      point: [711852.2, 5604640.9],
    });
    expect(suggestions.status.value).toBe('ready');
    expect(suggestions.forField('description')).toEqual([
      { field: 'description', start: 10, end: 27, matched: 'refuge des Écrins', mentions: [], target: hut },
    ]);
    expect(suggestions.forField('remarks')).toEqual([]);
  });

  it('counts the positions in the text of the textarea, whose line ends are \\n, for a text stored with \\r\\n', async () => {
    const lines = `## Accès\r\n\r\n${TEXT}\r\nFin`;
    const { suggestions, type } = setup(route({ locales: [{ lang: 'fr', description: lines } as never] }));
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();

    const shown = lines.replaceAll('\r\n', '\n');
    expect(api.matchLinkSuggestions.mock.calls[0]![0].fields).toEqual({ description: shown });
    const [suggestion] = suggestions.forField('description');
    expect(shown.slice(suggestion!.start, suggestion!.end)).toBe('refuge des Écrins');

    // the first edit gives the text back with \n: the suggestion stays
    await type(shown + '.');
    expect(suggestions.forField('description')).toEqual([suggestion]);
  });

  it('waits for the document', async () => {
    const { doc } = setup(null);
    await vi.advanceTimersByTimeAsync(10000);
    expect(api.matchLinkSuggestions).not.toHaveBeenCalled();
    doc.value = route();
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);
  });

  it('moves the suggestions with the text typed, and asks again after a pause, not more often than allowed', async () => {
    const { suggestions, type } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();

    await type('Ensuite, ' + TEXT);
    const [moved] = suggestions.forField('description');
    expect(moved!.start).toBe(19);
    await type('Ensuite, ' + TEXT + ' Encore');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    // the first call was less than MIN_INTERVAL_MS ago
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(2);

    // the words edited: no more suggested, until the next answer
    await type('Depuis le refuge des Ecrins, monter.');
    expect(suggestions.forField('description')).toEqual([]);
  });

  it('keeps the answer of the last call only, and moves it with what was typed meanwhile', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { suggestions, type } = setup();
    await vi.advanceTimersByTimeAsync(0);

    await type('Ah. ' + TEXT);
    resolveFirst(await answer());
    await flushPromises();
    const [moved] = suggestions.forField('description');
    expect('Ah. ' + TEXT).toContain(moved!.matched);
    expect(('Ah. ' + TEXT).slice(moved!.start, moved!.end)).toBe('refuge des Écrins');
  });

  it('asks nothing for the documents not analysed', async () => {
    for (const [document, documentType] of [
      [route({ type: 'o' }), 'outing'],
      [route({ type: 'c', article_type: 'personal' }), 'article'],
    ] as const) {
      const { suggestions } = setup(document, documentType);
      await vi.advanceTimersByTimeAsync(PAUSE_MS);
      expect(suggestions.status.value).toBe('skipped');
    }
    expect(api.matchLinkSuggestions).not.toHaveBeenCalled();
  });

  it('says what the API says is not analysed', async () => {
    api.matchLinkSuggestions.mockImplementation(() => answer(TEXT, false));
    const { suggestions } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();
    expect(suggestions.status.value).toBe('skipped');
  });

  it('tells an error, and asks again when told', async () => {
    api.matchLinkSuggestions.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    const { suggestions } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();
    expect(suggestions.status.value).toBe('error');

    suggestions.retry();
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS);
    await flushPromises();
    expect(suggestions.status.value).toBe('ready');
  });

  it('waits for the page to be shown again', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    setup();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.matchLinkSuggestions).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it('sends one call at a time: the text typed meanwhile is asked once it is answered', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { type } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await type('Ah. ' + TEXT);
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS + PAUSE_MS);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);

    resolveFirst(await answer());
    await flushPromises();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.matchLinkSuggestions.mock.calls[1]![0].fields.description).toBe('Ah. ' + TEXT);
  });

  it('sends nothing more when the page is shown again before a call scheduled', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { type } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await type('Ah. ' + TEXT);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS + PAUSE_MS);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it('ignores the answer of a call made before the article became personal', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { doc, suggestions } = setup(route({ type: 'c', article_type: 'collab' }), 'article');
    await vi.advanceTimersByTimeAsync(0);
    doc.value = { ...doc.value!, article_type: 'personal' };
    await nextTick();
    resolveFirst(await answer());
    await flushPromises();
    expect(suggestions.status.value).toBe('skipped');
    expect(suggestions.forField('description')).toEqual([]);
  });

  it('tells an answer not as expected as an error', async () => {
    for (const data of [{ analysed: true }, {}, '<html></html>']) {
      api.matchLinkSuggestions.mockImplementationOnce(() => Promise.resolve({ data }));
      const { suggestions, scope } = setup();
      await vi.advanceTimersByTimeAsync(0);
      await flushPromises();
      expect(suggestions.status.value).toBe('error');
      scope.stop();
    }
  });

  it('keeps the pause after what was typed when the call on its way is answered', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { type } = setup();
    await vi.advanceTimersByTimeAsync(0);
    // a call asked while the first is on its way
    await type('Ah. ' + TEXT);
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS);
    // typed again, then the first call answered before the pause is over
    await type('Ah ah. ' + TEXT);
    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    resolveFirst(await answer());
    await flushPromises();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PAUSE_MS / 2);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.matchLinkSuggestions.mock.calls[1]![0].fields.description).toBe('Ah ah. ' + TEXT);
  });

  it('ignores the answer for the document edited before another one loaded', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    api.matchLinkSuggestions.mockImplementationOnce(() => new Promise(() => undefined));
    const { doc, suggestions } = setup();
    await vi.advanceTimersByTimeAsync(0);
    // another document edited in the same view
    doc.value = undefined;
    await nextTick();
    doc.value = route({ document_id: 1 });
    await nextTick();
    resolveFirst(await answer());
    await flushPromises();
    expect(suggestions.forField('description')).toEqual([]);
    expect(suggestions.status.value).toBe('loading');
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(2);
  });

  it('sends the language of the texts', async () => {
    const document = route();
    (document.locales![0] as { lang: string }).lang = 'it';
    setup(document);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.matchLinkSuggestions.mock.calls[0]![0].lang).toBe('it');
  });

  it('drops a suggestion linked, and asks nothing once its scope is gone', async () => {
    const { suggestions, scope, type } = setup();
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();
    suggestions.drop(suggestions.forField('description')[0]!);
    expect(suggestions.forField('description')).toEqual([]);

    scope.stop();
    await type('Autre texte');
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS + PAUSE_MS);
    expect(api.matchLinkSuggestions).toHaveBeenCalledTimes(1);
  });

  it('underlines by default, until the user turns it off', () => {
    const { suggestions } = setup(null);
    expect(suggestions.underlines.value).toBe(true);
    suggestions.setUnderlines(false);
    expect(preferences.values['editor.link_underlines']).toBe(false);
  });
});
