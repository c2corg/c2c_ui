import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import { documentViewProps, useDocumentView } from './document-view';

import { ApiData } from '@/js/apis/BaseApi';
import { readSearchContext, saveSearchContext, SEARCH_CONTEXT_STATE } from '@/js/search-context';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({ getCooked: vi.fn(), getVersion: vi.fn(), cook: vi.fn() }));

vi.mock('@/js/apis/c2c', () => ({
  default: {
    route: { getCooked: api.getCooked, getVersion: api.getVersion },
    image: { getCooked: api.getCooked, getVersion: api.getVersion },
  },
}));
vi.mock('@/js/config', () => ({ default: { urls: { media: 'https://media.example.org' } } }));
vi.mock('@/js/cooker', () => ({ default: { cook: api.cook } }));
// DOMPurify, loaded apart (sanitizer.ts): the specs say when
const sanitizer = vi.hoisted(() => ({ loaded: Promise.resolve() as Promise<unknown> }));
vi.mock('@/js/sanitizer', () => ({ loadSanitizer: () => sanitizer.loaded }));

const response = (data: unknown) => new ApiData(Promise.resolve({ data } as never));

const montBlanc = () => ({
  document_id: 12,
  protected: false,
  cooked: { lang: 'fr', title: 'Mont Blanc', summary: 'La **voie** normale' },
  associations: { images: [] },
});

const View = {
  props: documentViewProps,
  setup(props: { draft: C2cDocument | null }) {
    return useDocumentView(props);
  },
  render: () => null,
};

// the routes show nothing: the specs mount View themselves
const Empty = { render: () => null };

type ViewInstance =
  ReturnType<typeof useDocumentView> extends infer R
    ? { [K in keyof R]: R[K] extends { value: infer V } ? V : R[K] }
    : never;

const head = (selector: string) => document.head.querySelector(selector);

let router: Router;

async function mountAt(path: string, draft: C2cDocument | null = null) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes/:id(\\d+)/:lang?/:title?', name: 'route', component: Empty },
      { path: '/routes/version/:id(\\d+)/:lang/:version(\\d+)', name: 'route-version', component: Empty },
      { path: '/routes/edit/:id(\\d+)/:lang', name: 'route-edit', component: Empty },
      { path: '/images/:id(\\d+)/:lang?/:title?', name: 'image', component: Empty },
    ],
  });
  await router.push(path);
  const wrapper = mount(View, {
    props: { draft },
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $language: { current: 'en', getIsoLanguageTerritory: (lang: string) => `${lang}_XX` },
          $user: { isModerator: false, id: 7 },
          $imageViewer: { clear: vi.fn() },
          $documentUtils: {
            getDocumentTitle: (doc: C2cDocument) => doc.cooked?.title ?? '',
            getLocaleSmart: (doc: C2cDocument) => doc.cooked,
          },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, vm: wrapper.vm as unknown as ViewInstance };
}

beforeEach(() => {
  api.getCooked.mockImplementation(() => response(montBlanc()));
});

afterEach(() => {
  vi.clearAllMocks();
  document.head.innerHTML = '';
});

describe('useDocumentView', () => {
  it('loads the document of the route, and puts its title in the url', async () => {
    const { vm } = await mountAt('/routes/12/fr');

    expect(api.getCooked).toHaveBeenCalledExactlyOnceWith(12, 'fr');
    expect(vm.documentType).toBe('route');
    expect(vm.documentId).toBe(12);
    expect(vm.document?.document_id).toBe(12);
    expect(vm.lang).toBe('fr');
    expect(vm.isNormalView).toBe(true);
    expect(vm.isEditable).toBe(true);
    expect(vm.isDeletable).toBe(false);
    // replaced once loaded, without loading the document again
    expect(router.currentRoute.value.fullPath).toBe('/routes/12/fr/mont-blanc');
  });

  it('goes to the document it was merged into, which takes its place in the search it was opened from', async () => {
    await mountAt('/routes/99/fr');
    const context = { id: 'a', documentType: 'route', query: null, start: 0, end: 2, total: 2 };
    saveSearchContext({ ...context, documents: [{ document_id: 11 }, { document_id: 10 }] });
    api.getCooked.mockImplementation((id: number) => response(id === 11 ? { redirects_to: 12 } : montBlanc()));

    await router.push({ path: '/routes/11/fr', state: { [SEARCH_CONTEXT_STATE]: 'a' } });
    await flushPromises();

    expect(router.currentRoute.value.params.id).toBe('12');
    expect(readSearchContext('a')?.documents).toEqual([{ document_id: 12 }, { document_id: 10 }]);
    window.sessionStorage.clear();
  });

  it('keeps the query and the hash when it puts the title in the url (the settings of the map)', async () => {
    await mountAt('/routes/12/fr?overlays=outing,route&pin=top#description');

    expect(api.getCooked).toHaveBeenCalledOnce();
    const { path, query, hash } = router.currentRoute.value;
    expect(path).toBe('/routes/12/fr/mont-blanc');
    expect(query).toEqual({ overlays: 'outing,route', pin: 'top' });
    expect(hash).toBe('#description');
  });

  // the anchor of the hash is in a text of the document, which Markdown.vue shows once DOMPurify is loaded
  it('scrolls to the anchor of the hash once the texts are shown', async () => {
    let load!: () => void;
    sanitizer.loaded = new Promise<void>((resolve) => (load = resolve));
    // the text, shown as Markdown.vue does: once DOMPurify is there
    const anchor = window.document.createElement('h2');
    anchor.id = 'intro';
    void sanitizer.loaded.then(() => window.document.body.append(anchor));
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    await mountAt('/routes/12/fr#intro');
    expect(scrollTo).not.toHaveBeenCalled();

    load();
    await flushPromises();
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).not.toHaveBeenCalledWith(0, 0);
    anchor.remove();
    sanitizer.loaded = Promise.resolve();
  });

  it('asks the document in the language of the interface when the url has none', async () => {
    await mountAt('/routes/12');

    expect(api.getCooked).toHaveBeenCalledWith(12, 'en');
  });

  it('loads another document on navigation', async () => {
    await mountAt('/routes/12/fr');
    api.getCooked.mockImplementation(() => response({ ...montBlanc(), document_id: 13 }));

    await router.push('/routes/13/fr');
    await flushPromises();

    expect(api.getCooked).toHaveBeenLastCalledWith(13, 'fr');
  });

  it('sets the head tags of the document, and removes them when unmounted', async () => {
    const { wrapper } = await mountAt('/routes/12/fr');

    expect(head('#meta-robots')?.getAttribute('content')).toBe('index');
    expect(head('#canonical')?.getAttribute('href')).toBe('https://www.camptocamp.org/routes/12/fr/mont-blanc');
    expect(head('#meta-og-title')?.getAttribute('content')).toBe('Mont Blanc');
    expect(head('#meta-og-url')?.getAttribute('content')).toBe('https://www.camptocamp.org/routes/12');
    expect(head('#meta-og-locale')?.getAttribute('content')).toBe('fr_XX');
    expect(head('#meta-description')?.getAttribute('content')).toBe('La voie normale');
    expect(JSON.parse(head('#json-ld')!.textContent!)).toMatchObject({
      '@type': 'NewsArticle',
      headline: 'Mont Blanc',
    });

    wrapper.unmount();

    expect(head('#canonical')).toBeNull();
  });

  it('lists the language versions of the document for search engines', async () => {
    api.getCooked.mockImplementation(() => response({ ...montBlanc(), available_langs: ['fr', 'es', 'xx'] }));

    const { wrapper } = await mountAt('/routes/12/fr');

    const alternates = [...document.head.querySelectorAll('link[rel="alternate"]')].map((link) => [
      link.getAttribute('hreflang'),
      link.getAttribute('href'),
      link.id,
    ]);
    expect(alternates).toEqual([
      ['fr', 'https://www.camptocamp.org/routes/12/fr', 'hreflang-fr'],
      ['es', 'https://www.camptocamp.org/routes/12/es', 'hreflang-es'],
      ['x-default', 'https://www.camptocamp.org/routes/12', 'hreflang-x-default'],
    ]);

    wrapper.unmount();

    expect(head('link[rel="alternate"]')).toBeNull();
  });

  it('shows the first image of the document in link previews', async () => {
    api.getCooked.mockImplementation(() =>
      response({ ...montBlanc(), associations: { images: [{ document_id: 3, filename: '1_2.jpg' }] } })
    );

    await mountAt('/routes/12/fr');

    expect(head('#meta-og-image')?.getAttribute('content')).toBe('https://media.example.org/1_2BI.jpg');
  });

  it('shows the image itself in the link previews of an image', async () => {
    api.getCooked.mockImplementation(() => response({ ...montBlanc(), document_id: 5, filename: '5_6.png' }));

    await mountAt('/images/5/fr');

    expect(head('#meta-og-image')?.getAttribute('content')).toBe('https://media.example.org/5_6BI.png');
  });

  it('shows a version, not indexed and not editable, with the links to the next and previous ones', async () => {
    api.getVersion.mockImplementation(() =>
      response({
        document: { ...montBlanc(), available_langs: ['fr', 'en'] },
        version: { version_id: 5 },
        next_version_id: 6,
        previous_version_id: 4,
      })
    );

    const { vm } = await mountAt('/routes/version/12/fr/5');

    expect(api.getVersion).toHaveBeenCalledExactlyOnceWith(12, 'fr', '5');
    expect(vm.version).toEqual({ version_id: 5, next_version_id: 6, previous_version_id: 4 });
    expect(vm.document?.associations?.users).toEqual([]);
    expect(vm.isEditable).toBe(false);
    expect(head('#meta-robots')?.getAttribute('content')).toBe('noindex');
    expect(head('link[rel="alternate"]')).toBeNull();
  });

  it('shows the cooked draft of the edition preview', async () => {
    api.cook.mockResolvedValue({ data: { lang: 'fr', title: 'Mont Blanc (draft)' } });
    const draft = { document_id: 12, locales: [{ lang: 'fr', title: 'Mont Blanc (draft)' }] };

    const { vm } = await mountAt('/routes/edit/12/fr', draft);

    expect(api.getCooked).not.toHaveBeenCalled();
    expect(api.cook).toHaveBeenCalledWith(draft.locales[0]);
    expect(vm.isDraftView).toBe(true);
    expect(vm.documentId).toBe(12);
    expect(vm.locale).toEqual({ lang: 'fr', title: 'Mont Blanc (draft)' });
    expect(vm.isEditable).toBe(false);
  });
});
