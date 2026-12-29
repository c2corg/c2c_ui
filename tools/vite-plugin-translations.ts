/*
 * The translations of the UI, out of the JavaScript bundles: each src/translations/<lang>.json becomes dictionaries
 * keyed by message hashes (src/js/translations.ts), JSON files of the build:
 * - assets/translations-<lang>-<hash>.json, the core dictionary: the messages of the code that can run on any page;
 * - assets/translations-<lang>-<view>-<hash>.json, a dictionary per view of the router (translatedView(), see
 *   src/js/view-translations.ts): the messages that only the chunks of its page use, requested with the page.
 * The split follows the chunks of the build: a message goes to a view when every file using it (as
 * tools/extract-messages.ts finds them) is only in chunks loaded by views, and to the core otherwise: used at startup
 * or by a lazy chunk the startup code loads, in no chunk (src/translations/fixed_strings_*.vue: messages of the data),
 * an 'API message', or a message the extraction does not find (in no source file, built from data).
 * index.html gets the urls of the core dictionaries, and a short script that requests at once the one of the language of
 * the visitor: it downloads with the app, which waits for it before its first render (main.ts), instead of being
 * requested by the app once it runs.
 * The dev server serves a whole dictionary as the core (no view dictionaries), read again at each request, under
 * @c2c-translations/: `npm run build && npm run preview` to see the split.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizePath, type Plugin, type Rolldown } from 'vite';

import {
  type CoreDictionary,
  DEFAULT_LANG,
  type Dictionary,
  LANGUAGE_PREFERENCES_KEY,
  type Messages,
  messageKey,
  toDictionary,
} from '../src/js/translations.ts';

import { sourceMessages } from './extract-messages.ts';

const DEV_PATH = '@c2c-translations/';

// the context of the error messages of the API, translated by the code of any page (see ModalConfirmation.vue)
const API_CONTEXT = 'API message';

const assetName = (lang: string, view?: string) =>
  view ? `translations-${lang}-${view.replaceAll('/', '-')}.json` : `translations-${lang}.json`;

// the dictionaries of all the languages, checked together: a key used by two messages, in any of the languages
function readDictionaries(dir: string): Record<string, Dictionary> {
  const messagesByKey = new Map<string, string>();
  const dictionaries: Record<string, Dictionary> = {};
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    const lang = file.replace(/\.json$/, '');
    const content = JSON.parse(readFileSync(resolve(dir, file), 'utf8')) as Record<string, Messages>;
    if (!content[lang]) {
      throw new Error(`Translations: ${file} has no "${lang}" messages`);
    }
    dictionaries[lang] = toDictionary(content[lang], messagesByKey);
  }
  if (!dictionaries[DEFAULT_LANG]) {
    throw new Error(`Translations: no ${DEFAULT_LANG}.json in ${dir}`);
  }
  return dictionaries;
}

const withoutQuery = (id: string) => id.replace(/\?.*$/, '');

/**
 * Where each message goes: per message key, the views using it, or 'core'. Keys missing are core messages too. views:
 * per view id, its module
 */
export function placeMessages(
  chunks: Rolldown.OutputChunk[],
  views: Map<string, string>,
  messages: { msgid: string; msgctxt: string | undefined; files: string[] }[]
): Map<string, 'core' | Set<string>> {
  const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const viewChunks = new Map<string, string>();
  for (const [view, module] of views) {
    const found = chunks.filter((chunk) => chunk.moduleIds.some((id) => withoutQuery(id) === module));
    if (found.length !== 1) {
      throw new Error(`Translations: the view ${view} (${module}) is in ${found.length} chunks of the build, not one`);
    }
    viewChunks.set(view, found[0].fileName);
  }
  const viewFiles = new Set(viewChunks.values());

  // the chunks a chunk loads: its static imports, and its dynamic ones but the views (loaded by a navigation)
  const reach = (start: string[]) => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      const chunk = byFile.get(file);
      if (seen.has(file) || !chunk) {
        return;
      }
      seen.add(file);
      chunk.imports.forEach(visit);
      chunk.dynamicImports.filter((imported) => !viewFiles.has(imported)).forEach(visit);
    };
    start.forEach(visit);
    return seen;
  };
  const core = reach(chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));
  const viewsOfChunk = new Map<string, Set<string>>();
  for (const [view, file] of viewChunks) {
    for (const reached of reach([file])) {
      if (!core.has(reached)) {
        viewsOfChunk.set(reached, (viewsOfChunk.get(reached) ?? new Set()).add(view));
      }
    }
  }

  const chunksOfModule = new Map<string, string[]>();
  for (const chunk of chunks) {
    for (const id of chunk.moduleIds) {
      const module = withoutQuery(id);
      chunksOfModule.set(module, [...(chunksOfModule.get(module) ?? []), chunk.fileName]);
    }
  }

  const places = new Map<string, 'core' | Set<string>>();
  for (const { msgid, msgctxt, files } of messages) {
    const key = messageKey(msgid, msgctxt);
    const inChunks = files.flatMap((file) => chunksOfModule.get(file) ?? []);
    const used = new Set(inChunks.flatMap((file) => [...(viewsOfChunk.get(file) ?? [])]));
    const isCore =
      msgctxt === API_CONTEXT ||
      files.some((file) => !chunksOfModule.has(file)) ||
      inChunks.some((file) => !viewsOfChunk.has(file));
    // a message of two places (the same key): core
    const other = places.get(key);
    places.set(key, isCore || other === 'core' ? 'core' : new Set([...used, ...(other ?? [])]));
  }
  return places;
}

// the script of index.html: the stored language (as src/stores/language.ts reads it), else the default one
function pageScript(urls: Record<string, string>): string {
  return `(function () {
  var urls = ${JSON.stringify(urls)};
  var lang;
  try {
    lang = JSON.parse(localStorage.getItem(${JSON.stringify(LANGUAGE_PREFERENCES_KEY)})).current;
  } catch (e) {}
  if (!Object.prototype.hasOwnProperty.call(urls, lang)) lang = ${JSON.stringify(DEFAULT_LANG)};
  var dictionary = fetch(urls[lang]).then(function (response) {
    if (!response.ok) {
      var error = new Error('Translations: ' + urls[lang] + ' answered ' + response.status);
      error.status = response.status;
      throw error;
    }
    return response.json();
  });
  // a failure is reported by the app, which uses the request (a 404 reloads the page: the app listens for it)
  dictionary.catch(function () {});
  window.c2cTranslations = { urls: urls, first: { lang: lang, dictionary: dictionary } };
})();`;
}

// translatedView('document/RouteView', ...): a view of the router with its dictionary (src/js/view-translations.ts)
const VIEW_CALL = /\btranslatedView\(\s*['"`]([\w/-]+)['"`]/g;

// dir: src/translations; sourcePath: src (the views are in src/views)
export default function translationsPlugin(dir: string, sourcePath: string): Plugin {
  // with forward slashes on Windows too, as the module ids of Vite
  const sourceDir = normalizePath(sourcePath);
  let base = '/';
  let isBuild = false;
  // the views of translatedView() calls: per id, its module
  const views = new Map<string, string>();

  return {
    name: 'c2c-translations',

    configResolved(config) {
      base = config.base;
      isBuild = config.command === 'build';
    },

    transform(code, id) {
      if (!isBuild || !id.startsWith(sourceDir) || !code.includes('translatedView(')) {
        return;
      }
      for (const [, view] of code.matchAll(VIEW_CALL)) {
        views.set(view, `${sourceDir}/views/${view}.vue`);
      }
    },

    generateBundle: {
      // before vite:build-html, which writes index.html (transformIndexHtml) when the bundle is generated
      order: 'pre',
      handler(_, bundle) {
        const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
        const places = placeMessages(chunks, views, sourceMessages(sourceDir));
        const sizes: string[] = [];
        for (const [lang, dictionary] of Object.entries(readDictionaries(dir))) {
          const core: CoreDictionary = { messages: {}, views: {} };
          const ofViews: Record<string, Dictionary> = {};
          for (const [key, translation] of Object.entries(dictionary)) {
            const place = places.get(key) ?? 'core';
            if (place === 'core') {
              core.messages[key] = translation;
              continue;
            }
            for (const view of place) {
              (ofViews[view] ??= {})[key] = translation;
            }
          }
          for (const [view, messages] of Object.entries(ofViews).sort(([a], [b]) => a.localeCompare(b))) {
            const reference = this.emitFile({
              type: 'asset',
              name: assetName(lang, view),
              source: JSON.stringify(messages),
            });
            core.views[view] = `${base}${this.getFileName(reference)}`;
          }
          this.emitFile({ type: 'asset', name: assetName(lang), source: JSON.stringify(core) });
          if (lang === DEFAULT_LANG) {
            const counts = Object.values(ofViews).map((messages) => Object.keys(messages).length);
            sizes.push(
              `${Object.keys(core.messages).length} core messages, ${counts.length} view dictionaries ` +
                `(${Math.min(...counts)} to ${Math.max(...counts)} messages)`
            );
          }
        }
        this.info(`translations (${DEFAULT_LANG}): ${sizes.join(', ')}`);
      },
    },

    // read again at each request: an updated source file is served at the next page load
    configureServer(server) {
      server.middlewares.use(`${base}${DEV_PATH}`, (req, res, next) => {
        const lang = req.url?.match(/^\/(\w+)\.json$/)?.[1];
        const dictionary = lang ? readDictionaries(dir)[lang] : undefined;
        if (!dictionary) {
          next();
          return;
        }
        const core: CoreDictionary = { messages: dictionary, views: {} };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(core));
      });
    },

    transformIndexHtml: {
      // after the build has named the files
      order: 'post',
      handler(html, { bundle }) {
        const urls: Record<string, string> = {};
        for (const lang of Object.keys(readDictionaries(dir))) {
          if (!bundle) {
            urls[lang] = `${base}${DEV_PATH}${lang}.json`;
            continue;
          }
          const asset = Object.values(bundle).find(
            (output) =>
              output.type === 'asset' && (output.names?.includes(assetName(lang)) || output.name === assetName(lang))
          );
          if (!asset) {
            throw new Error(`Translations: ${assetName(lang)} is not in the build`);
          }
          urls[lang] = `${base}${asset.fileName}`;
        }
        // early in <head>: before the stylesheets, which an inline script waits for, and the synchronous config.js.
        // With the nonce of the Content-Security-Policy, as the other inline scripts (docker/nginx.conf)
        if (!html.includes('</title>')) {
          throw new Error('Translations: no <title> in index.html');
        }
        return html.replace('</title>', `</title>\n    <script nonce="__CSP_NONCE__">${pageScript(urls)}</script>`);
      },
    },
  };
}
