// The language of the UI: the current one, kept in the local storage of the browser, and its translations (per
// language, a core dictionary and the dictionaries of the views shown: src/js/translations.ts)
import { defineStore } from 'pinia';
import { computed, markRaw, reactive, watch } from 'vue';

import {
  type CoreDictionary,
  DEFAULT_LANG,
  type Dictionary,
  interpolate,
  type MessageParams,
  messageKey,
  pluralIndex,
} from '@/js/translations';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useUserStore } from '@/stores/user';

export type Lang = 'ca' | 'es' | 'eu' | 'de' | 'fr' | 'hu' | 'it' | 'ru' | 'sl' | 'zh_CN' | 'en';

const TEXT_NODE = 3;

// a message as the extraction writes it (clean() in tools/extract-messages.ts), so as the translations are keyed
function cleanMessageId(msgid: string): string {
  if (!msgid) {
    return msgid;
  }

  if (!msgid.replace) {
    return String(msgid);
  }

  return (
    msgid
      .trim()
      .replace(/"/g, '&quot;')
      .replace(/\\/g, '&#x5C;')
      // remove new lines and duplicated spaces
      .replace(/\n/g, ' ')
      .replace(/\s+/g, ' ')
  );
}

// a dictionary of the build. One missing from the server is one of a former build, after a deploy: the page reloads
// (reload-on-stale-chunk.ts)
function fetchJson<T>(url: string): Promise<T> {
  return fetch(url).then((response) => {
    if (!response.ok) {
      if (response.status === 404) {
        window.dispatchEvent(new Event('vite:preloadError'));
      }
      throw new Error(`Translations: ${url} answered ${response.status}`);
    }
    return response.json() as Promise<T>;
  });
}

// the core dictionary of a language: the request index.html started for the language of the page, else a new one
function fetchCore(lang: string): Promise<CoreDictionary> {
  const page = window.c2cTranslations;
  const first = page?.first;
  if (first?.lang === lang) {
    page!.first = undefined;
    // its failure, with the status of the answer (see the script of index.html: tools/vite-plugin-translations.ts),
    // reported now that the app listens for vite:preloadError
    return first.dictionary.catch((error: unknown) => {
      if ((error as { status?: number }).status === 404) {
        window.dispatchEvent(new Event('vite:preloadError'));
      }
      throw error;
    });
  }
  const url = page?.urls[lang];
  if (!url) {
    return Promise.reject(new Error(`Unsupported language: ${lang}`));
  }
  return fetchJson<CoreDictionary>(url);
}

export const useLanguageStore = defineStore('language', () => {
  // stored under the name of the former Language component, so that the chosen language is kept
  const preferences = getPreferences('Language');
  // only the current language and the count of loaded translations are reactive: translations are big. A text
  // translated before the translations of its language were loaded (the stored language, at the first load) is
  // translated again once they are, as it read the count
  const state = reactive<{ current: string; loaded: number }>({
    current: preferences.get<string>('current', DEFAULT_LANG),
    loaded: 0,
  });

  // a Lang
  const current = computed({
    get: () => state.current,
    set: (lang: string) => {
      state.current = lang;
    },
  });

  // per language, the messages loaded (its core and view dictionaries, merged), and the requests of its core and views
  const translations: Partial<Record<string, Dictionary>> = markRaw({});
  const cores: Partial<Record<string, Promise<CoreDictionary>>> = {};
  const views: Partial<Record<string, Record<string, Promise<void>>>> = {};
  // the views shown since the page was loaded: their dictionaries are loaded with a new language
  const shownViews = new Set<string>();

  const availableUI: Record<string, string> = {
    fr: 'Français',
    it: 'Italiano',
    de: 'Deutsch',
    en: 'English',
    es: 'Español',
    ca: 'Català',
    eu: 'Euskara',
    hu: 'Magyar',
    zh_CN: '简体中文',
    sl: 'Slovenščina',
  };

  const availableAPI: Record<string, string> = {
    fr: 'Français',
    it: 'Italiano',
    de: 'Deutsch',
    en: 'English',
    es: 'Español',
    ca: 'Català',
    eu: 'Euskara',
    zh: '简体中文',
    sl: 'Slovenščina',
  };

  // the translations of the language of the page: main.ts renders the app once they are there (or not, after a failure)
  function firstLoad(): Promise<void> {
    const lang = current.value;

    return loadDictionary(lang).then(
      () => {
        // after the first render (a slow network): another language may have been chosen meanwhile
        if (current.value === lang) {
          document.documentElement.setAttribute('lang', getIANALanguageSubtag(lang));
        }
      },
      (error: unknown) => {
        console.error(error);
      }
    );
  }

  // the language switches started: one finishing after a later one doesn't apply
  let switches = 0;

  function setCurrent(lang: string) {
    const switchNumber = ++switches;

    // save in locale storage
    preferences.set('current', lang);

    // if user is logged, we need to save in db his preference
    useUserStore().saveLangPreference(lang);

    // the language changes once its translations are there: its core, and the dictionaries of the views shown (one
    // failing: its messages are shown untranslated)
    loadDictionary(lang)
      .then(() => Promise.allSettled([...shownViews].map((view) => loadView(view, lang))))
      .then(
        () => {
          if (switchNumber !== switches) {
            return;
          }
          current.value = lang;
          document.documentElement.setAttribute('lang', getIANALanguageSubtag(lang));
          // a view shown meanwhile, loaded in the former language
          shownViews.forEach((view) => void loadView(view).catch((error: unknown) => console.error(error)));
        },
        (error: unknown) => {
          console.error(error);
        }
      );
  }

  // the core dictionary of a language
  function loadDictionary(lang: string): Promise<CoreDictionary> {
    cores[lang] ??= fetchCore(lang).then(
      (core) => {
        translations[lang] = { ...core.messages, ...translations[lang] };
        state.loaded++;
        return core;
      },
      (error: unknown) => {
        // asked again, it is requested again
        delete cores[lang];
        throw error;
      }
    );
    return cores[lang];
  }

  // the dictionary of a view (src/js/view-translations.ts), in the current language unless another is given: after
  // the core, which has its url (none: the view has no messages of its own, or the dev server serves all as the core)
  function loadView(view: string, lang = current.value): Promise<void> {
    shownViews.add(view);
    const loaded = (views[lang] ??= {});
    loaded[view] ??= loadDictionary(lang)
      .then((core) => {
        const url = core.views[view];
        return url ? fetchJson<Dictionary>(url) : undefined;
      })
      .then(
        (dictionary) => {
          if (dictionary) {
            Object.assign((translations[lang] ??= {}), dictionary);
            state.loaded++;
          }
        },
        (error: unknown) => {
          delete loaded[view];
          throw error;
        }
      );
    return loaded[view];
  }

  // quotes and backslashes are escaped in the keys of the messages (cleanMessageId) and in translations
  const unescape = (text: string) => text.replace(/&quot;/g, '"').replace(/&#x5C;/gi, '\\');

  // the translation of a message, with its %{placeholders} replaced by params: $gettext('Printed on %{date}', { date })
  // or, with a context, $gettext('to', 'period'), $gettext('%{start} to %{end}', 'period', { start, end })
  function gettext(msgid: string, msgctxt?: string | MessageParams, params?: MessageParams): string {
    if (typeof msgctxt === 'object') {
      params = msgctxt;
      msgctxt = undefined;
    }
    // read for the reactivity only: the texts translated before their translations were loaded
    void state.loaded;
    const translation = translations[current.value]?.[messageKey(cleanMessageId(msgid), msgctxt)];
    return interpolate(unescape(typeof translation === 'string' ? translation : msgid), params);
  }

  // the translation of a message with a count: $ngettext('%{n} day', '%{n} days', n), %{n} being the count. Its form
  // is chosen by the plural rules of the language; without translation (or one with a single form), the English one
  function ngettext(msgid: string, msgidPlural: string, n: number, params?: MessageParams): string {
    void state.loaded;
    const translation = translations[current.value]?.[messageKey(cleanMessageId(msgid))];
    const forms = Array.isArray(translation) ? translation : [msgid, msgidPlural];
    const lang = Array.isArray(translation) ? current.value : 'en';
    const form = forms[pluralIndex(lang, n)] ?? forms[forms.length - 1];
    return interpolate(unescape(form), { n, ...params });
  }

  function getIANALanguageSubtag(lang: string): string {
    switch (lang) {
      case 'fr':
      case 'en':
      case 'ca':
      case 'eu':
      case 'it':
      case 'de':
      case 'es':
      case 'zh':
      case 'hu':
      case 'ru':
      case 'sl':
        return lang;
      case 'zh_CN':
        return 'zh';
      default:
        console.error(`Unexpected language: ${lang}`);
        return lang;
    }
  }

  function getIsoLanguageTerritory(lang: string): string {
    switch (lang) {
      case 'fr':
        return 'fr_FR';
      case 'en':
        return 'en_UK';
      case 'ca':
        return 'ca_ES';
      case 'eu':
        return 'eu_ES';
      case 'it':
        return 'it_IT';
      case 'de':
        return 'de_DE';
      case 'es':
        return 'es_ES';
      case 'hu':
        return 'hu_HU';
      case 'ru':
        return 'ru_RU';
      case 'zh':
      case 'zh_CN':
        return 'zh_CN';
      case 'sl':
        return 'sl_SI';
      default:
        console.error(`Unexpected language: ${lang}`);
        return lang;
    }
  }

  function updateElement(element: HTMLElement) {
    // the text to translate, translated in place: on a component, a slot comes between the empty text nodes Vue 3
    // marks fragments with, which must stay
    const nodes = [...element.childNodes].filter((node) => node.nodeType !== TEXT_NODE || node.textContent !== '');
    if (nodes.length !== 1 || nodes[0].nodeType !== TEXT_NODE) {
      console.error('v-translate must contains only text', element.childNodes);
      return;
    }
    const [text] = nodes;

    if (element.dataset.msgid === undefined) {
      element.dataset.msgid = cleanMessageId(text.textContent ?? '');

      const context = element.attributes.getNamedItem('translate-context');
      if (context) {
        element.dataset.msgctxt = context.value;
      }
    }

    text.textContent = gettext(element.dataset.msgid ?? '', element.dataset.msgctxt);
  }

  // calls back on any change of the current language, the same one set again included
  function onChange(callback: () => void) {
    watch(state, callback);
  }

  return {
    availableUI,
    availableAPI,
    translations,
    current,
    firstLoad,
    setCurrent,
    loadView,
    gettext,
    ngettext,
    getIANALanguageSubtag,
    getIsoLanguageTerritory,
    updateElement,
    onChange,
  };
});

export type Language = ReturnType<typeof useLanguageStore>;
