import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { type IndexHtmlTransformHook, normalizePath, type Plugin, type ResolvedConfig, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type CoreDictionary, messageKey } from '../src/js/translations.ts';

import translationsPlugin from './vite-plugin-translations.ts';

const HTML = '<html><head><title>Camptocamp.org</title><link rel="stylesheet" href="/a.css"></head></html>';

// the plugin on source files of two languages, built (with the files of a bundle) or served
const setUp = (dir: string, command: 'build' | 'serve', sourceDir = join(dirname(dir), 'src')) => {
  const plugin: Plugin = translationsPlugin(dir, sourceDir);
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
    dir = join(mkdtempSync(join(tmpdir(), 'translations-')), 'translations');
    mkdirSync(dir);
    writeFileSync(join(dir, 'fr.json'), JSON.stringify({ fr: { Save: 'Enregistrer', '1': { ratings: 'P1' } } }));
    writeFileSync(join(dir, 'de.json'), JSON.stringify({ de: { Save: 'Speichern' } }));
    window.localStorage.clear();
  });

  afterEach(() => {
    rmSync(dirname(dir), { recursive: true });
    vi.unstubAllGlobals();
    delete window.c2cTranslations;
  });

  it('writes per language a core dictionary, and one per view of the router with the messages only it uses', () => {
    // the sources, and their chunks: the startup code, a chunk it loads, a view, another view and a chunk only it loads
    const src = join(dirname(dir), 'src');
    const write = (file: string, content: string) => {
      mkdirSync(dirname(join(src, file)), { recursive: true });
      writeFileSync(join(src, file), content);
    };
    write('main.ts', "$gettext('Save');");
    write(
      'js/router.ts',
      "translatedView('a/AView', () => import('@/views/a/AView.vue'));\ntranslatedView('b/BView', f);"
    );
    write('lazy.ts', "$gettext('Edit');");
    write('views/a/AView.vue', '<template><span v-translate>Cancel</span></template>');
    write('views/b/BView.vue', "<script setup lang=\"ts\">$gettext('Gone', 'API message');</script>");
    write('views/b/table.ts', "$gettext('Cancel'); $gettext('Delete');");
    // a message of the data, in no chunk
    write('translations/fixed_strings.vue', '<template><span v-translate>Data</span></template>');
    const chunk = (fileName: string, modules: string[], more: Partial<Rolldown.OutputChunk> = {}) =>
      ({
        type: 'chunk',
        fileName,
        moduleIds: modules.map((module) => normalizePath(join(src, module))),
        imports: [],
        dynamicImports: [],
        isEntry: false,
        ...more,
      }) as Rolldown.OutputChunk;
    const bundle = Object.fromEntries(
      [
        chunk('index.js', ['main.ts', 'js/router.ts'], { isEntry: true, dynamicImports: ['a.js', 'b.js', 'lazy.js'] }),
        chunk('lazy.js', ['lazy.ts']),
        chunk('a.js', ['views/a/AView.vue', 'views/a/AView.vue?vue&type=style&index=0&lang.css']),
        chunk('b.js', ['views/b/BView.vue'], { dynamicImports: ['table.js', 'a.js'] }),
        chunk('table.js', ['views/b/table.ts']),
      ].map((output) => [output.fileName, output])
    );
    writeFileSync(
      join(dir, 'fr.json'),
      JSON.stringify({
        fr: {
          Save: 'Enregistrer',
          Edit: 'Modifier',
          Cancel: 'Annuler',
          Delete: 'Supprimer',
          Gone: { 'API message': 'Parti' },
          Data: 'Donnée',
          Unknown: 'Inconnu',
        },
      })
    );
    const { plugin } = setUp(dir, 'build');
    const transform = plugin.transform as (code: string, id: string) => void;
    transform(
      "translatedView('a/AView', () => import('@/views/a/AView.vue'));\ntranslatedView(`b/BView`, f);",
      normalizePath(join(src, 'js/router.ts'))
    );
    const emitted: { name: string; source: string }[] = [];
    const context = {
      emitFile: (file: { name: string; source: string }) => emitted.push(file) - 1,
      getFileName: (reference: number) => `assets/${emitted[reference].name.replace('.json', '-hash.json')}`,
      info: vi.fn(),
    };

    (plugin.generateBundle as { handler: (this: unknown, options: unknown, bundle: unknown) => void }).handler.call(
      context,
      {},
      bundle
    );

    const files = Object.fromEntries(emitted.map(({ name, source }) => [name, JSON.parse(source)]));
    expect(Object.keys(files)).toEqual([
      'translations-de.json',
      'translations-fr-a-AView.json',
      'translations-fr-b-BView.json',
      'translations-fr.json',
    ]);
    const fr = files['translations-fr.json'] as CoreDictionary;
    expect(fr.messages).toEqual({
      [messageKey('Save')]: 'Enregistrer',
      [messageKey('Edit')]: 'Modifier',
      [messageKey('Gone', 'API message')]: 'Parti',
      [messageKey('Data')]: 'Donnée',
      [messageKey('Unknown')]: 'Inconnu',
    });
    expect(fr.views).toEqual({
      'a/AView': '/c2c/assets/translations-fr-a-AView-hash.json',
      'b/BView': '/c2c/assets/translations-fr-b-BView-hash.json',
    });
    expect(files['translations-fr-a-AView.json']).toEqual({ [messageKey('Cancel')]: 'Annuler' });
    expect(files['translations-fr-b-BView.json']).toEqual({
      [messageKey('Cancel')]: 'Annuler',
      [messageKey('Delete')]: 'Supprimer',
    });
    expect(files['translations-de.json']).toEqual({ messages: { [messageKey('Save')]: 'Speichern' }, views: {} });
  });

  it('fails the build when a view of the router is not in one chunk', () => {
    const { plugin } = setUp(dir, 'build');
    const src = join(dirname(dir), 'src');
    (plugin.transform as (code: string, id: string) => void)(
      "translatedView('a/Missing', f);",
      normalizePath(join(src, 'router.ts'))
    );
    mkdirSync(src);

    expect(() =>
      (plugin.generateBundle as { handler: (this: unknown, options: unknown, bundle: unknown) => void }).handler.call(
        { emitFile: vi.fn(), getFileName: vi.fn(), info: vi.fn() },
        {},
        {}
      )
    ).toThrow('the view a/Missing');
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
    // the whole dictionary as the core
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({
      messages: { [messageKey('Save')]: 'Speichern' },
      views: {},
    });
    middleware({ url: '/xx.json' }, res, next);
    expect(next).toHaveBeenCalled();
  });
});
