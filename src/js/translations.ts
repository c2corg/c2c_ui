// The translations of the UI as the browser receives them: JSON files of the build requested when the language is used
// (never in the JavaScript bundles). Per language, a core dictionary, the messages of the code every page runs, and a
// dictionary per view (src/views) with the messages only its page uses, requested with the page
// (src/js/view-translations.ts). The source files, src/translations/<lang>.json
// (synced from Transifex), are keyed by message: about 40% of their size. A dictionary is keyed by a short hash of the
// message and its context instead, written by the translations plugin (tools/vite-plugin-translations.ts) and computed
// again by $gettext. Used by the app and by the build: no DOM here.

// the language of a visitor who never chose one
export const DEFAULT_LANG = 'fr';

// where the language store keeps the chosen language (getPreferences('Language'), under "current")
export const LANGUAGE_PREFERENCES_KEY = 'Language.preferences';

// a translation: a string, or the forms of a plural message ($ngettext), in the order of the plural categories of its
// language (pluralIndex())
export type Translation = string | string[];

// a source file: per message, its translation, or its translations per context ('$$noContext': none)
export type Messages = Record<string, Translation | Record<string, Translation>>;

// a dictionary: per message key (messageKey()), its translation
export type Dictionary = Record<string, Translation>;

// the values of the %{placeholders} of a message
export type MessageParams = Record<string, string | number>;

// the core dictionary of a language: its messages, and the url of the dictionary of each view (by viewId()) that has
// messages of its own
export interface CoreDictionary {
  messages: Dictionary;
  views: Record<string, string>;
}

// what index.html gives the app (window.c2cTranslations): the url of each core dictionary, and the request it already
// started for the language of the page, so that it downloads with the app and not after it
export interface PageTranslations {
  urls: Record<string, string>;
  first?: { lang: string; dictionary: Promise<CoreDictionary> };
}

declare global {
  interface Window {
    c2cTranslations?: PageTranslations;
  }
}

const NO_CONTEXT = '$$noContext';

// the key of a message in a dictionary: FNV-1a (32 bits) of its context and the message, in base 36 (at most 7
// characters). Two messages with the same key would share a translation: the build fails if the source files have any
export function messageKey(msgid: string, msgctxt?: string): string {
  const text = msgctxt ? `${msgctxt}\u0004${msgid}` : String(msgid);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

// the dictionary of a source file, and the message of each key (to find the messages of a key used twice)
export function toDictionary(messages: Messages, messagesByKey = new Map<string, string>()): Dictionary {
  const dictionary: Dictionary = {};
  const add = (msgid: string, msgctxt: string | undefined, translation: Translation) => {
    const key = messageKey(msgid, msgctxt);
    const message = msgctxt ? `${msgid} (context: ${msgctxt})` : msgid;
    const other = messagesByKey.get(key);
    if (other !== undefined && other !== message) {
      throw new Error(`Translations: "${message}" and "${other}" have the same key (${key}), change one of them`);
    }
    messagesByKey.set(key, message);
    // an empty translation is none: the message is shown as it is, as for a missing one (checked above all the same:
    // it would get the translation of another message of the same key). So are plural forms with an empty one
    if (Array.isArray(translation) ? translation.length && translation.every(Boolean) : translation) {
      dictionary[key] = translation;
    }
  };
  for (const [msgid, translations] of Object.entries(messages)) {
    if (typeof translations === 'string' || Array.isArray(translations)) {
      add(msgid, undefined, translations);
    } else {
      for (const [msgctxt, translation] of Object.entries(translations)) {
        add(msgid, msgctxt === NO_CONTEXT ? undefined : msgctxt, translation);
      }
    }
  }
  return dictionary;
}

// the %{placeholders} of a message replaced by their values; a placeholder without value stays as it is
export function interpolate(message: string, params?: MessageParams): string {
  if (!params) {
    return message;
  }
  return message.replace(/%\{(\w+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder
  );
}

// the order of the plural forms of a translation: the CLDR plural categories of its language, in this order, as
// Transifex numbers the forms of a gettext plural (msgstr[0], msgstr[1]...). French: one, many (millions), other
const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];
const pluralRules = new Map<string, { rules: Intl.PluralRules; categories: string[] }>();

// the form of a plural translation for the count n, in a language of the UI (zh_CN: zh-CN)
export function pluralIndex(lang: string, n: number): number {
  let plural = pluralRules.get(lang);
  if (!plural) {
    const rules = new Intl.PluralRules(lang.replace('_', '-'));
    const categories = [...rules.resolvedOptions().pluralCategories].sort(
      (a, b) => PLURAL_CATEGORIES.indexOf(a) - PLURAL_CATEGORIES.indexOf(b)
    );
    plural = { rules, categories };
    pluralRules.set(lang, plural);
  }
  return plural.categories.indexOf(plural.rules.select(n));
}

// a translated message cut at its %{placeholders}, for a template that puts markup (links, bold words...) in their place
export function messageParts(message: string): { text: string; placeholder?: string }[] {
  return message
    .split(/(%\{\w+\})/)
    .filter(Boolean)
    .map((text) => {
      const placeholder = /^%\{(\w+)\}$/.exec(text)?.[1];
      return placeholder ? { text, placeholder } : { text };
    });
}
