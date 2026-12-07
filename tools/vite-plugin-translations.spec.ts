import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IndexHtmlTransformHook, Plugin, ResolvedConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { messageKey } from '../src/js/translations.ts';

import translationsPlugin from './vite-plugin-translations.ts';

const HTML = '<html><head><title>Camptocamp.org</title><link rel="stylesheet" href="/a.css"></head></html>';

// the plugin on source files of two languages, built (with the files of a bundle) or served
const setUp = (dir: string, command: 'build' | 'serve') => {
  const plugin: Plugin = translationsPlugin(dir);
  (plugin.configResolved as (config: ResolvedConfig) => void)({ base: '/c2c/', command } as ResolvedConfig);
  const bundle = Object.fromEntries(
    ['fr', 'de'].map((lang) => [
      lang,
      { type: 'asset', names: [`translations-${lang}.json`], fileName: `assets/translations-${lang}-hash.json` },
    ])
  );
  const transform = (plugin.transformIndexHtml as { handler: IndexHtmlTransformHook }).handler;
  const html = () =>
    transform.call({} as never, HTML, {
      path: '/',
      filename: 'index.html',
      ...(command === 'build' && { bundle }),
    } as never) as string;
  return { plugin, html };
};

// runs the script of the page: what it requests, and what it gives the app
const runPageScript = (html: string, response = new Response('{"k":"v"}')) => {
  const script = /<script nonce="__CSP_NONCE__">([\s\S]*?)<\/script>/.exec(html)![1];
  const fetch = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetch);
  new Function(script)();
  return { fetch, page: window.c2cTranslations! };
};

describe('translations plugin', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'translations-'));
    writeFileSync(join(dir, 'fr.json'), JSON.stringify({ fr: { Save: 'Enregistrer', '1': { ratings: 'P1' } } }));
    writeFileSync(join(dir, 'de.json'), JSON.stringify({ de: { Save: 'Speichern' } }));
    window.localStorage.clear();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
    vi.unstubAllGlobals();
    delete window.c2cTranslations;
  });

  it('writes a dictionary per language in the build', () => {
    const { plugin } = setUp(dir, 'build');
    const emitFile = vi.fn();

    (plugin.buildStart as (this: unknown) => void).call({ emitFile });

    expect(emitFile.mock.calls.map(([file]) => [file.name, JSON.parse(file.source)])).toEqual([
      ['translations-de.json', { [messageKey('Save')]: 'Speichern' }],
      ['translations-fr.json', { [messageKey('Save')]: 'Enregistrer', [messageKey('1', 'ratings')]: 'P1' }],
    ]);
  });

  it('requests the dictionary of the stored language from the page, before its stylesheets', async () => {
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'de' }));
    const html = setUp(dir, 'build').html();
    expect(html.indexOf('c2cTranslations')).toBeLessThan(html.indexOf('stylesheet'));

    const { fetch, page } = runPageScript(html);

    expect(fetch).toHaveBeenCalledWith('/c2c/assets/translations-de-hash.json');
    expect(page.urls).toEqual({
      de: '/c2c/assets/translations-de-hash.json',
      fr: '/c2c/assets/translations-fr-hash.json',
    });
    expect(page.first?.lang).toBe('de');
    await expect(page.first?.dictionary).resolves.toEqual({ k: 'v' });
  });

  it('gives the app the status of a failed request of the page', async () => {
    // a dictionary of a former build, after a deploy: the store reloads the page on a 404
    const { page } = runPageScript(setUp(dir, 'build').html(), new Response('Not found', { status: 404 }));

    await expect(page.first?.dictionary).rejects.toMatchObject({ status: 404 });
  });

  it('requests French without a stored language, or with one it has no translations for', () => {
    const html = setUp(dir, 'build').html();
    expect(runPageScript(html).page.first?.lang).toBe('fr');

    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'xx' }));
    expect(runPageScript(html).page.first?.lang).toBe('fr');

    window.localStorage.setItem('Language.preferences', 'null');
    expect(runPageScript(html).page.first?.lang).toBe('fr');
  });

  it('gives the urls of the dev server, which serves the dictionaries', () => {
    const { plugin, html } = setUp(dir, 'serve');
    expect(runPageScript(html()).fetch).toHaveBeenCalledWith('/c2c/@c2c-translations/fr.json');

    let middleware: (req: { url: string }, res: unknown, next: () => void) => void = () => {};
    (plugin.configureServer as (server: unknown) => void)({
      middlewares: { use: (_path: string, handler: typeof middleware) => (middleware = handler) },
    });
    const res = { setHeader: vi.fn(), end: vi.fn() };
    const next = vi.fn();
    middleware({ url: '/de.json' }, res, next);
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ [messageKey('Save')]: 'Speichern' });
    middleware({ url: '/xx.json' }, res, next);
    expect(next).toHaveBeenCalled();
  });
});
