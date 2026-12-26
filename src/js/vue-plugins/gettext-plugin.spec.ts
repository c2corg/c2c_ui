import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Component } from 'vue';

import { type CoreDictionary, type Dictionary, messageKey, type Messages, toDictionary } from '@/js/translations';

// the dictionaries as the build writes them (tools/vite-plugin-translations.ts), from the source files: the core, and
// one view, test/View, with a message of its own (Cancel)
const VIEW_MESSAGE = messageKey('Cancel');
const dictionary = (lang: string): Dictionary =>
  toDictionary((JSON.parse(readFileSync(`src/translations/${lang}.json`, 'utf8')) as Record<string, Messages>)[lang]);
const core = (lang: string): CoreDictionary => {
  const messages = Object.fromEntries(Object.entries(dictionary(lang)).filter(([key]) => key !== VIEW_MESSAGE));
  return { messages, views: { 'test/View': `/assets/translations-${lang}-test-View.json` } };
};
const viewDictionary = (lang: string): Dictionary => ({ [VIEW_MESSAGE]: dictionary(lang)[VIEW_MESSAGE] });
const LANGS = ['fr', 'it', 'de', 'en', 'es', 'ca', 'eu', 'hu', 'zh_CN', 'sl'];

// the server of the dictionaries: their urls, as index.html gives them, and the requests made. missing: urls answering
// 404
const serveDictionaries = (missing: string[] = []) => {
  window.c2cTranslations = {
    urls: Object.fromEntries(LANGS.map((lang) => [lang, `/assets/translations-${lang}.json`])),
  };
  const fetch = vi.fn((url: string) => {
    const [, lang, view] = /translations-(\w+?)(-test-View)?\.json$/.exec(url)!;
    return Promise.resolve(
      missing.includes(url)
        ? new Response('Not found', { status: 404 })
        : new Response(JSON.stringify(view ? viewDictionary(lang) : core(lang)), { status: 200 })
    );
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

// fresh modules for each test, as for each page load: the local-storage plugin caches what it read
const installLanguage = async () => {
  vi.resetModules();
  const { default: gettext } = await import('./gettext-plugin');
  const { mount: mountComponent } = await import('@vue/test-utils');
  const { createApp, h, nextTick } = await import('vue');

  const { createPinia } = await import('pinia');
  const { useUserStore } = await import('@/stores/user');

  const app = createApp({});
  const globals = app.config.globalProperties;
  app.use(createPinia());
  app.use(gettext);
  // the user store, which keeps the language of a logged user: its saving spied on
  const user = app.runWithContext(() => useUserStore());
  user.saveLangPreference = vi.fn();
  globals.$user = user;

  // components mounted with what the plugin installed in the app
  const mount = (component: Component) =>
    mountComponent(component, {
      global: {
        mocks: { $language: globals.$language, $gettext: globals.$gettext },
        directives: { translate: app.directive('translate')! },
      },
    });

  // firstLoad() and setCurrent() apply the language once its translations are loaded, and set the page language last
  const settle = (lang = 'fr') =>
    vi.waitFor(
      () => {
        if (document.documentElement.lang !== globals.$language.getIANALanguageSubtag(lang)) {
          throw new Error(`${lang} not applied yet`);
        }
      },
      { timeout: 5000 }
    );
  return { globals, $language: globals.$language, h, mount, nextTick, settle };
};

const storedLanguage = () => JSON.parse(window.localStorage.getItem('Language.preferences') ?? '{}').current;

describe('$language / $gettext', () => {
  let fetch: ReturnType<typeof serveDictionaries>;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('lang');
    fetch = serveDictionaries();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete window.c2cTranslations;
  });

  it('starts in French, translated once firstLoad() has run (main.ts calls it)', async () => {
    const { globals, $language, settle } = await installLanguage();
    expect($language.current).toBe('fr');
    expect(globals.$gettext('Login')).toBe('Login');

    $language.firstLoad();
    await settle();

    expect(globals.$gettext('Login')).toBe('Se connecter');
    expect(globals.$gettext('1', 'paragliding_ratings')).toBe('P1');
    expect(globals.$gettext('Not a known message')).toBe('Not a known message');
    expect(globals.$gettext('1', 'not a known context')).toBe('1');
    // the escaped messages of v-translate elements, untranslated
    expect(globals.$gettext('Not &quot;known&quot;')).toBe('Not "known"');
  });

  it('finds the translation of a message with quotes, escaped in the source files', async () => {
    const { globals, $language, settle } = await installLanguage();
    window.c2cTranslations!.first = {
      lang: 'fr',
      dictionary: Promise.resolve({
        views: {},
        messages: toDictionary({
          'The &quot;hut&quot;': 'Le &quot;refuge&quot;',
          '%{n} &quot;hut&quot;': ['%{n} &quot;refuge&quot;', '%{n} &quot;refuges&quot;', '%{n} &quot;refuges&quot;'],
        }),
      }),
    };
    $language.firstLoad();
    await settle();

    expect(globals.$gettext('The "hut"')).toBe('Le "refuge"');
    expect(globals.$gettext('The &quot;hut&quot;')).toBe('Le "refuge"');
    expect(globals.$ngettext('%{n} "hut"', '%{n} "huts"', 2)).toBe('2 "refuges"');
  });

  it('replaces the placeholders of a message, and chooses the plural form of the language', async () => {
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'ru' }));
    const { globals, $language, settle } = await installLanguage();
    // Russian: one, few, many, other (decimals), the order of the forms on Transifex
    window.c2cTranslations!.urls.ru = '/assets/translations-ru.json';
    window.c2cTranslations!.first = {
      lang: 'ru',
      dictionary: Promise.resolve({
        views: {},
        messages: toDictionary({
          'Printed on %{date}': 'Напечатано %{date}',
          '%{start} to %{end}': { period: 'с %{start} по %{end}' },
          '%{n} day': ['%{n} день', '%{n} дня', '%{n} дней', '%{n} дня'],
          // a plural with a single form: the sync of a former pull of the translations
          '%{n} copy': '%{n} копия',
        }),
      }),
    };
    await $language.firstLoad();
    await settle('ru');

    expect(globals.$gettext('Printed on %{date}', { date: '3 мая' })).toBe('Напечатано 3 мая');
    expect(globals.$gettext('%{start} to %{end}', 'period', { start: 'мая', end: 'июня' })).toBe('с мая по июня');
    // an unknown placeholder stays, a message without params keeps its placeholders
    expect(globals.$gettext('Printed on %{date}', { other: 1 })).toBe('Напечатано %{date}');
    expect(globals.$gettext('Printed on %{date}')).toBe('Напечатано %{date}');
    expect([1, 3, 5, 21, 1.5].map((n) => globals.$ngettext('%{n} day', '%{n} days', n))).toEqual([
      '1 день',
      '3 дня',
      '5 дней',
      '21 день',
      '1.5 дня',
    ]);
    // without its plural forms, the English ones
    expect(globals.$ngettext('%{n} copy', '%{n} copies', 3)).toBe('3 copies');
    expect(globals.$ngettext('%{n} image', '%{n} images', 1)).toBe('1 image');
    expect(globals.$ngettext('Merge %{n} copy into #%{id}', 'Merge %{n} copies into #%{id}', 2, { id: 7 })).toBe(
      'Merge 2 copies into #7'
    );
  });

  it('starts in the stored language, under the key existing users already have', async () => {
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'it' }));

    const { $language } = await installLanguage();

    expect($language.current).toBe('it');
  });

  it('loads the translations of the first language, and sets the page language', async () => {
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'de' }));
    const { globals, $language, settle } = await installLanguage();

    $language.firstLoad();
    await settle('de');

    expect($language.current).toBe('de');
    expect(globals.$gettext('Login')).toBe('Einloggen');
    expect(document.documentElement.getAttribute('lang')).toBe('de');
  });

  it('updates the computed values translated before the first language was loaded', async () => {
    // the navigation's user menu: a computed list of links, rendered with the page before Italian is loaded
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'it' }));
    const { $language, h, mount, nextTick, settle } = await installLanguage();
    const { computed } = await import('vue');
    const wrapper = mount({
      setup(_props, { expose }) {
        expose();
        const label = computed(() => $language.gettext('Save'));
        return () => h('p', label.value);
      },
    });
    expect(wrapper.text()).toBe('Save');

    $language.firstLoad();
    await settle('it');
    await nextTick();

    expect(wrapper.text()).toBe('Salva');
  });

  it('switches language: loads it, stores it, saves the user preference', async () => {
    const { globals, $language, settle } = await installLanguage();

    $language.setCurrent('de');
    await settle('de');

    expect($language.current).toBe('de');
    expect(globals.$gettext('Save')).toBe('Speichern');
    expect(storedLanguage()).toBe('de');
    expect(globals.$user.saveLangPreference).toHaveBeenCalledWith('de');
    expect(document.documentElement.getAttribute('lang')).toBe('de');
  });

  it('uses the request of the page for the first language, and requests the others', async () => {
    window.localStorage.setItem('Language.preferences', JSON.stringify({ current: 'de' }));
    const { globals, $language, settle } = await installLanguage();
    // index.html requested German, with the app
    window.c2cTranslations!.first = { lang: 'de', dictionary: Promise.resolve(core('de')) };

    await $language.firstLoad();
    await settle('de');
    expect(globals.$gettext('Login')).toBe('Einloggen');
    expect(fetch).not.toHaveBeenCalled();

    $language.setCurrent('it');
    await settle('it');
    $language.setCurrent('de');
    await settle('de');

    // German isn't requested again
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/assets/translations-it.json']);
  });

  it('keeps the messages untranslated when the dictionary cannot be loaded, and reloads after a deploy', async () => {
    fetch = serveDictionaries(['/assets/translations-fr.json', '/assets/translations-it.json']);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const preloadError = vi.fn();
    window.addEventListener('vite:preloadError', preloadError);
    const { globals, $language } = await installLanguage();

    // main.ts renders the app all the same
    await $language.firstLoad();
    expect(globals.$gettext('Login')).toBe('Login');
    expect(error).toHaveBeenCalled();
    // a dictionary of a former build: reload-on-stale-chunk.ts reloads the page
    expect(preloadError).toHaveBeenCalled();

    // the language doesn't change without its translations
    $language.setCurrent('it');
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve));
    expect($language.current).toBe('fr');
    window.removeEventListener('vite:preloadError', preloadError);
  });

  it('reloads after a deploy when the request of the page finds no dictionary', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const preloadError = vi.fn();
    window.addEventListener('vite:preloadError', preloadError);
    const { globals, $language } = await installLanguage();
    // index.html requested French: its script rejects with the status of the answer
    const notFound = Object.assign(new Error('Translations: answered 404'), { status: 404 });
    window.c2cTranslations!.first = { lang: 'fr', dictionary: Promise.reject(notFound) };

    await $language.firstLoad();

    expect(globals.$gettext('Login')).toBe('Login');
    expect(error).toHaveBeenCalled();
    expect(preloadError).toHaveBeenCalledOnce();
    window.removeEventListener('vite:preloadError', preloadError);
  });

  it('keeps the page language of a language chosen while the first one was still loading', async () => {
    const { $language, settle } = await installLanguage();
    // French, requested by index.html, comes after the first render (main.ts waits a few seconds at most)
    let resolveFrench!: (dictionary: CoreDictionary) => void;
    window.c2cTranslations!.first = { lang: 'fr', dictionary: new Promise((resolve) => (resolveFrench = resolve)) };
    const first = $language.firstLoad();

    $language.setCurrent('de');
    await settle('de');
    resolveFrench(core('fr'));
    await first;

    expect($language.current).toBe('de');
    expect(document.documentElement.getAttribute('lang')).toBe('de');
  });

  it('loads the dictionary of a view, once, after the core', async () => {
    const { globals, $language, settle } = await installLanguage();
    // the first navigation, while the core is being loaded
    const view = $language.loadView('test/View');
    $language.firstLoad();
    await settle();
    await view;
    await $language.loadView('test/View');

    expect(globals.$gettext('Cancel')).toBe('Annuler');
    expect(globals.$gettext('Save')).toBe('Enregistrer');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/assets/translations-fr.json',
      '/assets/translations-fr-test-View.json',
    ]);
  });

  it('requests nothing for a view without messages of its own (or on the dev server)', async () => {
    const { $language } = await installLanguage();

    await $language.loadView('test/Other');

    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/assets/translations-fr.json']);
  });

  it('switches language with the dictionaries of the views shown', async () => {
    const { globals, $language, settle } = await installLanguage();
    $language.firstLoad();
    await settle();
    await $language.loadView('test/View');

    $language.setCurrent('de');
    await settle('de');

    expect(globals.$gettext('Cancel')).toBe('Abbrechen');
    expect(fetch.mock.calls.map(([url]) => url).slice(2)).toEqual([
      '/assets/translations-de.json',
      '/assets/translations-de-test-View.json',
    ]);
  });

  it('switches language even when the dictionary of a view cannot be loaded, and reloads after a deploy', async () => {
    fetch = serveDictionaries(['/assets/translations-de-test-View.json']);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const preloadError = vi.fn();
    window.addEventListener('vite:preloadError', preloadError);
    const { globals, $language, settle } = await installLanguage();
    await $language.loadView('test/View');

    $language.setCurrent('de');
    await settle('de');

    expect(globals.$gettext('Save')).toBe('Speichern');
    expect(globals.$gettext('Cancel')).toBe('Cancel');
    expect(preloadError).toHaveBeenCalled();
    // then requested again with the next navigation to the view
    await expect($language.loadView('test/View')).rejects.toThrow('404');
    expect(error).toHaveBeenCalled();
    window.removeEventListener('vite:preloadError', preloadError);
  });

  it('keeps the last language chosen when an earlier choice finishes loading after it', async () => {
    const { globals, $language, settle } = await installLanguage();
    $language.firstLoad();
    await settle();
    await $language.loadView('test/View');
    // German is slow to come: held until released
    const held: (() => void)[] = [];
    let released = false;
    const served = fetch.getMockImplementation()!;
    fetch.mockImplementation((url: string) =>
      url.includes('-de') && !released ? new Promise((resolve) => held.push(() => resolve(served(url)))) : served(url)
    );

    $language.setCurrent('de');
    await vi.waitFor(() => expect(held).toHaveLength(1));
    $language.setCurrent('fr');
    released = true;
    held.forEach((release) => release());
    await new Promise((resolve) => setTimeout(resolve, 50));

    // German was loaded meanwhile, with its view
    expect(fetch.mock.calls.map(([url]) => url)).toContain('/assets/translations-de-test-View.json');
    expect($language.current).toBe('fr');
    expect(globals.$gettext('Save')).toBe('Enregistrer');
    expect(storedLanguage()).toBe('fr');
  });

  it('uses the IANA subtag for the page language', async () => {
    const { $language, settle } = await installLanguage();

    $language.setCurrent('zh_CN');
    await settle('zh_CN');

    expect(document.documentElement.getAttribute('lang')).toBe('zh');
  });

  it('maps languages to IANA subtags and ISO territories', async () => {
    const { $language } = await installLanguage();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect($language.getIANALanguageSubtag('zh_CN')).toBe('zh');
    expect($language.getIANALanguageSubtag('eu')).toBe('eu');
    expect($language.getIsoLanguageTerritory('en')).toBe('en_UK');
    expect($language.getIsoLanguageTerritory('zh')).toBe('zh_CN');
    expect($language.getIANALanguageSubtag('ru')).toBe('ru');
    expect($language.getIsoLanguageTerritory('ru')).toBe('ru_RU');
    expect(error).not.toHaveBeenCalled();
    expect($language.getIsoLanguageTerritory('xx')).toBe('xx');
  });

  it('lists the languages of the UI and of the API', async () => {
    const { $language } = await installLanguage();

    expect(Object.keys($language.availableUI)).toEqual(['fr', 'it', 'de', 'en', 'es', 'ca', 'eu', 'hu', 'zh_CN', 'sl']);
    expect(Object.keys($language.availableAPI)).toEqual(['fr', 'it', 'de', 'en', 'es', 'ca', 'eu', 'zh', 'sl']);
  });

  it('updates the components using $gettext on a language switch', async () => {
    const { $language, h, mount, nextTick, settle } = await installLanguage();
    $language.firstLoad();
    await settle();
    const wrapper = mount({
      render() {
        return h('p', this.$gettext('Save'));
      },
    });
    expect(wrapper.text()).toBe('Enregistrer');

    document.documentElement.removeAttribute('lang');
    $language.setCurrent('de');
    await settle('de');
    await nextTick();

    expect(wrapper.text()).toBe('Speichern');
  });

  it('translates v-translate elements', async () => {
    const { $language, mount, settle } = await installLanguage();
    $language.firstLoad();
    await settle();

    const wrapper = mount({
      template: `<div><span v-translate>Save</span><span v-translate translate-context="paragliding_ratings">1</span></div>`,
    });

    expect(wrapper.findAll('span').map((span) => span.text())).toEqual(['Enregistrer', 'P1']);
  });

  it('translates v-translate on a component rendering its slot, and keeps the slot in place', async () => {
    const { $language, mount, nextTick, settle } = await installLanguage();
    $language.firstLoad();
    await settle();

    // as <login-button>, <edit-link>, <association-history-link>...: Vue 3 renders the slot between two empty text
    // nodes, which it later inserts and removes content around
    const SlotLink = { template: '<a><slot /></a>' };
    const wrapper = mount({
      components: { SlotLink },
      data: () => ({ shown: true }),
      template: `<div><slot-link v-if="shown" v-translate>Save</slot-link><span>after</span></div>`,
    });

    expect(wrapper.find('a').text()).toBe('Enregistrer');

    await wrapper.setData({ shown: false });
    await nextTick();
    expect(wrapper.text()).toBe('after');
  });
});
