import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter, type Router, RouterView } from 'vue-router';

import { confirmLeave, unshownErrorText, useDocumentEdition } from './document-edition';

import { ApiData } from '@/js/apis/BaseApi';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  create: vi.fn(),
  profile: vi.fn(),
  toast: vi.fn(),
  queueAdd: vi.fn(),
  queueEdit: vi.fn(),
  queueGet: vi.fn(),
  queueRemove: vi.fn(),
  queuePublish: vi.fn(),
  route: vi.fn(),
}));

vi.mock('@/js/apis/c2c', () => ({
  default: {
    book: { get: api.get, save: api.save, create: api.create },
    outing: { create: api.create },
    waypoint: { get: api.get },
    profile: { get: api.profile },
    route: { get: api.route },
  },
}));
vi.mock('@/js/toast', () => ({ toast: api.toast }));
// the autosave of the form (edit-autosave.spec.ts): its key, and done() once saved
const autosave = vi.hoisted(() => ({ done: vi.fn(), key: null as null | (() => string | null) }));
vi.mock('./edit-autosave', () => ({
  useEditAutosave: (_document: unknown, key: () => string | null) => {
    autosave.key = key;
    return { done: autosave.done };
  },
}));
// the outings kept on the phone (keepOnPhone)
vi.mock('@/stores/outing-queue', () => ({
  useOutingQueueStore: () => ({
    add: api.queueAdd,
    edit: api.queueEdit,
    get: api.queueGet,
    remove: api.queueRemove,
    publishFromForm: api.queuePublish,
  }),
}));

const response = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const failure = (data: unknown) => new ApiData(Promise.reject({ response: { data } }));

const book = () => ({
  document_id: 12,
  type: 'b',
  book_types: ['travel'],
  activities: ['hiking'],
  locales: [{ lang: 'fr', title: 'Premier de cordée' }],
  associations: {},
});

const hooks = {
  afterLoad: vi.fn(),
  beforeSave: vi.fn(),
  afterSave: vi.fn(),
  afterSaved: vi.fn(),
  afterCreated: vi.fn(),
};

// the hooks are given by the view: its instance has none of them (as a <script setup> component in production)
const View = {
  setup() {
    return useDocumentEdition(hooks);
  },
  render: () => null,
};

const Empty = { render: () => null };

type ViewInstance =
  ReturnType<typeof useDocumentEdition> extends infer R
    ? { [K in keyof R]: R[K] extends { value: infer V } ? V : R[K] }
    : never;

let router: Router;

async function mountAt(path: string, { isLogged = true } = {}) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/books/:id(\\d+)/:lang?', name: 'book', component: Empty },
      { path: '/books/edit/:id(\\d+)/:lang', name: 'book-edit', component: View },
      { path: '/books/add/:lang', name: 'book-add', component: View },
      { path: '/outings/add/:lang', name: 'outing-add', component: View },
      { path: '/outings/:id(\d+)/:lang?', name: 'outing', component: Empty },
      { path: '/drafts', name: 'drafts', component: Empty },
    ],
  });
  await router.push(path);
  // the view as a page, in a <router-view>: its onBeforeRouteLeave() needs the record of its route
  const wrapper = mount(
    { render: () => h(RouterView) },
    {
      global: {
        plugins: [router],
        config: {
          globalProperties: {
            $gettext: (text: string) => text,
            $user: { isLogged, isModerator: false, id: 7 },
            $documentUtils: {
              buildDocument: (type: string, lang: string) => ({ type, locales: [{ lang }], associations: {} }),
              buildLocale: (type: string, lang: string) => ({ lang }),
              getDocumentType: (letter: string) => ({ w: 'waypoint', r: 'route' })[letter],
              addAssociation: (doc: C2cDocument, child: C2cDocument) => {
                const kind = child.type === 'r' ? 'routes' : 'waypoints';
                doc.associations![kind] = [...(doc.associations![kind] ?? []), child] as never;
              },
            },
          } as never,
        },
      },
    }
  );
  await flushPromises();
  return { wrapper, vm: wrapper.findComponent(View).vm as unknown as ViewInstance };
}

beforeEach(() => {
  api.get.mockImplementation(() => response(book()));
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('useDocumentEdition', () => {
  it('loads the document to edit, then calls afterLoad()', async () => {
    const { vm } = await mountAt('/books/edit/12/fr');

    expect(api.get).toHaveBeenCalledExactlyOnceWith('12', 'fr');
    expect(vm.mode).toBe('edit');
    expect(vm.documentType).toBe('book');
    expect(vm.document?.document_id).toBe(12);
    expect(vm.editedLocale).toEqual({ lang: 'fr', title: 'Premier de cordée' });
    expect(vm.fields.title).toBeDefined();
    expect(hooks.afterLoad).toHaveBeenCalledOnce();
    expect(vm.modified).toBe(true);
  });

  it('adds a locale to translate a document', async () => {
    api.get.mockImplementation(() => response({ ...book(), locales: [] }));

    const { vm } = await mountAt('/books/edit/12/de');

    expect(vm.editedLocale).toEqual({ lang: 'de' });
  });

  it('builds a new document, with the associations and activities of the url', async () => {
    api.get.mockImplementation(() => response({ document_id: 5, type: 'w' }));

    const { vm } = await mountAt('/books/add/fr?w=5&act=hiking,skitouring');

    expect(api.get).toHaveBeenCalledExactlyOnceWith('5');
    expect(vm.mode).toBe('add');
    expect(vm.document).toMatchObject({
      type: 'book',
      activities: ['hiking', 'skitouring'],
      associations: { waypoints: [{ document_id: 5 }] },
    });
    expect(hooks.afterLoad).toHaveBeenCalledOnce();
  });

  it('loads nothing when the user is not logged', async () => {
    const { vm } = await mountAt('/books/edit/12/fr', { isLogged: false });

    expect(api.get).not.toHaveBeenCalled();
    expect(vm.document).toBeUndefined();
  });

  it('saves the document, then shows it', async () => {
    api.save.mockImplementation(() => response({}));
    const { vm } = await mountAt('/books/edit/12/fr');
    const document = vm.document;

    vm.save('typo');
    await flushPromises();

    expect(hooks.beforeSave).toHaveBeenCalledOnce();
    expect(api.save).toHaveBeenCalledExactlyOnceWith(document, 'typo');
    expect(hooks.afterSave).toHaveBeenCalledOnce();
    expect(router.currentRoute.value.fullPath).toBe('/books/12/fr');
  });

  it('shows the saved document once its follow-up is done, even when it failed', async () => {
    api.save.mockImplementation(() => response({}));
    let finish!: (value: unknown) => void;
    hooks.afterSaved.mockReturnValueOnce(new Promise((_, reject) => (finish = reject)));
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');
    await flushPromises();
    expect(hooks.afterSaved).toHaveBeenCalledExactlyOnceWith(vm.document);
    expect(router.currentRoute.value.fullPath).toBe('/books/edit/12/fr');

    finish(new Error('network'));
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe('/books/12/fr');
  });

  it('gives a new document with its id once saved, not before', async () => {
    api.create.mockImplementation(() => response({ document_id: 34 }));
    const { vm } = await mountAt('/books/add/fr');
    Object.assign(vm.document!, { ...book(), document_id: undefined });

    vm.save('');
    expect(hooks.afterCreated).not.toHaveBeenCalled();
    await flushPromises();

    expect(hooks.afterCreated).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ document_id: 34 }));
    expect(router.currentRoute.value.fullPath).toBe('/books/34/fr');
  });

  it('keeps a document on the phone once, however many taps', async () => {
    const { vm } = await mountAt('/books/edit/12/fr');
    // the first save does not end: the second tap comes while it runs
    api.queueAdd.mockImplementation(() => new Promise(() => undefined));

    void vm.keepOnPhone('Kept');
    void vm.keepOnPhone('Kept');
    await flushPromises();

    expect(api.queueAdd).toHaveBeenCalledOnce();
  });

  it('keeps a document on the phone for the author of the form, though the session went meanwhile', async () => {
    const { wrapper, vm } = await mountAt('/books/edit/12/fr');
    api.queueAdd.mockResolvedValue({});
    // a 401 while saving: the user store signs the user out before the form keeps the outing
    (wrapper.vm as unknown as { $user: { id: number | null } }).$user.id = null;

    await vm.keepOnPhone('Kept');

    expect(api.queueAdd).toHaveBeenCalledWith(vm.document, expect.objectContaining({ owner: 7, unanswered: false }));
  });

  it('keeps an outing sent without an answer to be checked, not published again blindly', async () => {
    api.profile.mockImplementation(() => response({ document_id: 7, type: 'u' }));
    // the network goes while the API answers: no response
    api.create.mockImplementation(() => new ApiData(Promise.reject({ code: 'ERR_NETWORK', message: 'Network Error' })));
    api.queueAdd.mockResolvedValue({});
    const { vm } = await mountAt('/outings/add/fr');
    Object.assign(vm.document!, {
      locales: [{ lang: 'fr', title: 'Arête des Cosmiques' }],
      activities: ['mountain_climbing'],
      date_start: '2026-11-16',
      date_end: '2026-11-16',
      associations: { routes: [{ document_id: 1, type: 'r' }], users: [{ document_id: 7, type: 'u' }] },
    });

    vm.save('');
    await flushPromises();

    expect(api.create).toHaveBeenCalledOnce();
    expect(api.queueAdd).toHaveBeenCalledWith(vm.document, expect.objectContaining({ owner: 7, unanswered: true }));
  });

  it('does not save a document with errors', async () => {
    api.get.mockImplementation(() => response({ ...book(), locales: [{ lang: 'fr', title: '' }] }));
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');

    expect(api.save).not.toHaveBeenCalled();
    expect(vm.fields.title.error).not.toBeNull();
    expect(api.toast).toHaveBeenCalledOnce();
    // the errors as a list of texts: they come from the API
    const { message } = api.toast.mock.calls[0]![0] as { message: HTMLElement };
    expect(message.outerHTML).toBe('<ul><li>title : required field</li></ul>');
  });

  it('tells about a save the API did not answer', async () => {
    // a network error: the HTTP client gives no response
    api.save.mockImplementation(() => new ApiData(Promise.reject(new Error('Network Error'))));
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');
    await flushPromises();

    expect(vm.saving).toBe(false);
    expect(api.toast).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'An unexpected error occurred, please try again' })
    );
  });

  it('shows the errors of the API on their fields', async () => {
    api.save.mockImplementation(() =>
      failure({
        status: 'error',
        errors: [{ location: 'body', name: 'locales.0.title', description: 'Shorter than minimum length 1' }],
      })
    );
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');
    await flushPromises();

    expect(vm.saving).toBe(false);
    // the limit apart from the text, which is translated in the context of the API's messages
    expect(vm.fields.title.error).toEqual({
      location: 'body',
      name: 'locales.0.title',
      description: 'Shorter than minimum length',
      limit: 1,
      context: 'API message',
    });
    expect(api.toast).toHaveBeenCalledOnce();
    const list = api.toast.mock.calls[0][0].message as HTMLElement;
    expect(list.textContent).toMatch(/: Shorter than minimum length 1$/);
  });
});

// leaving an edit form with unsaved changes asks for a confirmation
describe('outing drafts', () => {
  const outing = {
    locales: [{ lang: 'fr', title: 'Pic de Pièle de Mil' }],
    activities: ['hiking'],
    date_start: '2026-11-29',
    date_end: '2026-11-29',
    associations: { routes: [{ document_id: 52184, type: 'r' }], users: [{ document_id: 7, type: 'u' }] },
  };

  beforeEach(() => {
    api.profile.mockImplementation(() => response({ document_id: 7, type: 'u' }));
    api.queueAdd.mockResolvedValue({});
    api.queueEdit.mockResolvedValue(true);
    api.queueRemove.mockResolvedValue(undefined);
    // the lock of the draft, as the store takes it: the creation given, then the draft removed
    api.queuePublish.mockImplementation(async (_id: string, create: () => Promise<number>) => ({
      documentId: await create(),
      removed: true,
    }));
  });

  it('saves whatever is filled in, without the errors of a publication, and says what is missing', async () => {
    const { vm } = await mountAt('/outings/add/fr');
    Object.assign(vm.document!, { activities: ['hiking'], date_start: '2026-11-29' });

    vm.saveWithoutPublishing();
    await flushPromises();

    const [, options] = api.queueAdd.mock.calls[0]!;
    expect(options.missing).toEqual(expect.arrayContaining(['title', 'routes']));
    expect(hooks.beforeSave).toHaveBeenCalledOnce();
    expect(vm.fields.title.error).toBeNull();
    expect(api.toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'is-success' }));
    expect(router.currentRoute.value.name).toBe('drafts');
  });

  it('does not save an empty draft, which nobody could recognize', async () => {
    const { vm } = await mountAt('/outings/add/fr');

    vm.saveWithoutPublishing();
    await flushPromises();

    expect(api.queueAdd).not.toHaveBeenCalled();
    expect(api.toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'is-warning' }));
  });

  it('saves a complete draft as ready to publish', async () => {
    const { vm } = await mountAt('/outings/add/fr');
    Object.assign(vm.document!, structuredClone(outing));

    vm.saveWithoutPublishing();
    await flushPromises();

    expect(api.queueAdd.mock.calls[0]![1].missing).toEqual([]);
  });

  it('keeps the changes of a draft as a draft, complete or not', async () => {
    api.queueGet.mockResolvedValue({
      id: 'd1',
      payload: { locales: [{ lang: 'fr', title: '' }], activities: ['hiking'] },
    });
    const { vm } = await mountAt('/outings/add/fr?draft=d1');
    expect(vm.draftId).toBe('d1');

    vm.saveWithoutPublishing();
    await flushPromises();

    expect(api.queueAdd).not.toHaveBeenCalled();
    expect(api.queueEdit).toHaveBeenCalledWith('d1', vm.document, expect.objectContaining({ unanswered: false }));
    expect(api.queueEdit.mock.calls[0]![2].missing).toContain('title');
  });

  it('publishes a draft from the form under its lock, which is then no longer a draft', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: structuredClone(outing) });
    api.create.mockImplementation(() => response({ document_id: 99 }));
    const { vm } = await mountAt('/outings/add/fr?draft=d1');

    vm.save('');
    await flushPromises();

    expect(api.queuePublish).toHaveBeenCalledExactlyOnceWith('d1', expect.any(Function));
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.queueEdit).not.toHaveBeenCalled();
    expect(api.toast).not.toHaveBeenCalled();
    expect(router.currentRoute.value.fullPath).toBe('/outings/99/fr');
  });

  it('sends nothing again for a draft another tab published meanwhile, and keeps the form with its changes', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: structuredClone(outing) });
    api.queuePublish.mockResolvedValue('gone');
    const { vm } = await mountAt('/outings/add/fr?draft=d1');

    vm.save('');
    await flushPromises();

    expect(api.create).not.toHaveBeenCalled();
    expect(api.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'is-danger', message: expect.stringContaining('copy them') })
    );
    expect(router.currentRoute.value.fullPath).toBe('/outings/add/fr?draft=d1');
    expect(vm.modified).toBe(true);
    expect(vm.saving).toBe(false);
  });

  it('keeps the changes of a draft whose last send got no answer, still to be checked, sending nothing', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: structuredClone(outing) });
    api.queuePublish.mockResolvedValue('unanswered');
    const { vm } = await mountAt('/outings/add/fr?draft=d1');
    vm.document!.locales![0]!.title = 'Titre corrigé';

    vm.save('');
    await flushPromises();

    expect(api.create).not.toHaveBeenCalled();
    expect(api.queueEdit).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({ locales: [expect.objectContaining({ title: 'Titre corrigé' })] }),
      expect.objectContaining({ unanswered: true })
    );
    expect(api.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'is-warning', message: expect.stringContaining('may be published already') })
    );
    expect(router.currentRoute.value.name).toBe('drafts');
  });

  it('says to delete a published draft the device could not remove', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: structuredClone(outing) });
    api.queuePublish.mockResolvedValue({ documentId: 99, removed: false });
    const { vm } = await mountAt('/outings/add/fr?draft=d1');

    vm.save('');
    await flushPromises();

    expect(api.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'is-warning', message: expect.stringContaining('do not publish it again') })
    );
    expect(router.currentRoute.value.fullPath).toBe('/outings/99/fr');
  });

  it('keeps a draft sent without an answer to be checked', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: structuredClone(outing) });
    api.create.mockImplementation(() => new ApiData(Promise.reject({ code: 'ERR_NETWORK', message: 'Network Error' })));
    const { vm } = await mountAt('/outings/add/fr?draft=d1');

    vm.save('');
    await flushPromises();

    expect(api.queueEdit).toHaveBeenCalledWith('d1', vm.document, expect.objectContaining({ unanswered: true }));
  });

  it('does not publish an incomplete draft from the form', async () => {
    api.queueGet.mockResolvedValue({
      id: 'd1',
      payload: { locales: [{ lang: 'fr', title: '' }], activities: ['hiking'] },
    });
    const { vm } = await mountAt('/outings/add/fr?draft=d1');

    vm.save('');
    await flushPromises();

    expect(api.create).not.toHaveBeenCalled();
    expect(api.queueRemove).not.toHaveBeenCalled();
    expect(vm.fields.title.error).not.toBeNull();
  });

  it('gives a draft without a route the route of the page it is continued from', async () => {
    api.queueGet.mockResolvedValue({ id: 'd1', payload: { locales: [{ lang: 'fr', title: '' }], associations: {} } });
    api.route.mockImplementation(() => response({ document_id: 52184, type: 'r' }));
    const { vm } = await mountAt('/outings/add/fr?draft=d1&r=52184');

    expect(api.route).toHaveBeenCalledWith(52184);
    expect(vm.document!.associations!.routes).toEqual([{ document_id: 52184, type: 'r' }]);
    // the view fills the draft from it
    expect(vm.routeAddedToDraft).toBe(true);
  });

  it('keeps the route of a draft continued from the page of another one', async () => {
    api.queueGet.mockResolvedValue({
      id: 'd1',
      payload: { locales: [{ lang: 'fr', title: '' }], associations: { routes: [{ document_id: 1, type: 'r' }] } },
    });
    const { vm } = await mountAt('/outings/add/fr?draft=d1&r=52184');

    expect(api.route).not.toHaveBeenCalled();
    expect(vm.document!.associations!.routes).toEqual([{ document_id: 1, type: 'r' }]);
    expect(vm.routeAddedToDraft).toBe(false);
  });

  it('keeps the route of the latest address when two lookups cross', async () => {
    // a copy per read, as IndexedDB gives
    api.queueGet.mockImplementation(async () => ({
      id: 'd1',
      payload: { locales: [{ lang: 'fr', title: '' }], associations: {} },
    }));
    let answerFirst!: () => void;
    api.route.mockImplementationOnce(
      () =>
        new ApiData(
          new Promise<never>(
            (resolve) => (answerFirst = () => resolve({ data: { document_id: 5, type: 'r' } } as never))
          )
        )
    );
    api.route.mockImplementationOnce(() => response({ document_id: 6, type: 'r' }));
    const { vm } = await mountAt('/outings/add/fr?draft=d1&r=5');

    await router.push('/outings/add/fr?draft=d1&r=6');
    await flushPromises();
    answerFirst();
    await flushPromises();

    expect(vm.document!.associations!.routes).toEqual([{ document_id: 6, type: 'r' }]);
  });
});

describe('the autosave of the form', () => {
  beforeEach(() => {
    api.profile.mockImplementation(() => response({ document_id: 7, type: 'u' }));
    api.queueAdd.mockResolvedValue({});
  });

  it('keeps the copy of a document by its id, of a new one by its type, of a draft by the draft', async () => {
    await mountAt('/books/edit/12/fr');
    expect(autosave.key!()).toBe('autosave:7:book:12:fr');

    await mountAt('/books/add/fr');
    expect(autosave.key!()).toBe('autosave:7:book:new:fr');

    api.queueGet.mockResolvedValue({ id: 'd1', payload: { locales: [{ lang: 'fr', title: 'Brouillon' }] } });
    await mountAt('/outings/add/fr?draft=d1');
    expect(autosave.key!()).toBe('autosave:7:outing:draft-d1:fr');
  });

  it('keeps no copy signed out', async () => {
    await mountAt('/books/edit/12/fr', { isLogged: false });
    expect(autosave.key!()).toBeNull();
  });

  it('drops the copy once the document is saved', async () => {
    api.save.mockImplementation(() => response({}));
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');
    await flushPromises();

    expect(autosave.done).toHaveBeenCalledOnce();
  });

  it('drops the copy once the outing is kept as a draft: the draft is the copy', async () => {
    const { vm } = await mountAt('/outings/add/fr');
    Object.assign(vm.document!, { activities: ['hiking'] });

    vm.saveWithoutPublishing();
    await flushPromises();

    expect(autosave.done).toHaveBeenCalledOnce();
  });

  it('keeps the copy when saving fails', async () => {
    api.save.mockImplementation(() => new ApiData(Promise.reject(new Error('Network Error'))));
    const { vm } = await mountAt('/books/edit/12/fr');

    vm.save('typo');
    await flushPromises();

    expect(autosave.done).not.toHaveBeenCalled();
  });
});

describe('document edition, leaving the form', () => {
  const gettext = (text: string) => text;

  it('leaves without asking when nothing changed', () => {
    const confirm = vi.spyOn(window, 'confirm');

    expect(confirmLeave(false, gettext)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('stays when the user cancels, leaves when they confirm', () => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);

    expect(confirmLeave(true, gettext)).toBe(false);
    expect(confirmLeave(true, gettext)).toBe(true);
  });
});

describe('unshownErrorText', () => {
  // a translation that shows the context
  const gettext = (text: string, context?: string) => (context ? `[${context}] ${text}` : `[] ${text}`);
  const error = (name: string, description: string, limit?: number) => ({ location: 'body', name, description, limit });

  it('translates an HTTP error, its title and text, as one message', () => {
    expect(unshownErrorText('Conflict', error('Conflict', "version of locale 'fr' has changed"), gettext)).toBe(
      "[] Conflict: version of locale 'fr' has changed"
    );
  });

  it('translates the text of a validation error as an API message, after the name of its field', () => {
    expect(
      unshownErrorText(
        'climbing_indoor_waypoint',
        error('associations.climbing_indoor_waypoint', 'climbing_indoor waypoint cannot be linked to a route'),
        gettext
      )
    ).toBe('[API message] climbing_indoor waypoint cannot be linked to a route');
    expect(unshownErrorText('elevation', error('elevation', 'Less than minimum value', 0), gettext)).toBe(
      '[] elevation: [API message] Less than minimum value 0'
    );
  });

  it('translates the text of an error without name', () => {
    expect(unshownErrorText('', error('', 'An unexpected error occurred, please try again'), gettext)).toBe(
      '[API message] An unexpected error occurred, please try again'
    );
  });
});
