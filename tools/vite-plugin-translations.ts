/*
 * The translations of the UI, out of the JavaScript bundles: each src/translations/<lang>.json becomes a dictionary
 * keyed by message hashes (src/js/translations.ts), a JSON file of the build (assets/translations-<lang>-<hash>.json;
 * served by the dev server under @c2c-translations/). index.html gets their urls, and a short script that requests at
 * once the dictionary of the language of the visitor: it downloads with the app, which waits for it before its first
 * render (main.ts), instead of being requested by the app once it runs.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Plugin } from 'vite';

import {
  DEFAULT_LANG,
  type Dictionary,
  LANGUAGE_PREFERENCES_KEY,
  type Messages,
  toDictionary,
} from '../src/js/translations.ts';

const DEV_PATH = '@c2c-translations/';

const assetName = (lang: string) => `translations-${lang}.json`;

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

// dir: src/translations
export default function translationsPlugin(dir: string): Plugin {
  let base = '/';
  let isBuild = false;

  return {
    name: 'c2c-translations',

    configResolved(config) {
      base = config.base;
      isBuild = config.command === 'build';
    },

    buildStart() {
      if (!isBuild) {
        return;
      }
      for (const [lang, dictionary] of Object.entries(readDictionaries(dir))) {
        this.emitFile({ type: 'asset', name: assetName(lang), source: JSON.stringify(dictionary) });
      }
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
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(dictionary));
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
