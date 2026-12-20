// The moderation windows of a document: shown by their parents through template refs, they go back to the document
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import DeleteDocumentWindow from './DeleteDocumentWindow.vue';
import DeleteLocaleWindow from './DeleteLocaleWindow.vue';
import MergeDocumentWindow from './MergeDocumentWindow.vue';
import RevertVersionWindow from './RevertVersionWindow.vue';
import TranslateWindow from './TranslateWindow.vue';

import { ApiData } from '@/js/apis/BaseApi';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';

const api = vi.hoisted(() => ({
  deleteDocument: vi.fn(),
  deleteLocale: vi.fn(),
  mergeDocuments: vi.fn(),
  revertDocument: vi.fn(),
  getImagesOfDeletion: vi.fn(),
}));

vi.mock('@/js/apis/c2c', () => ({ default: { moderator: api } }));

const { notify } = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/js/toast', () => ({ notify }));

const response = () => new ApiData(Promise.resolve({ data: {} } as never));

const montBlanc = { document_id: 12, type: 'r', cooked: { lang: 'fr' } };

// the confirmation modal: it confirms on demand, and is shown and hidden by the windows
const modal = { show: vi.fn(), hide: vi.fn() };
const ModalStub = {
  emits: ['confirm'],
  setup(_: unknown, { expose }: { expose: (exposed: object) => void }) {
    expose(modal);
  },
  template: '<div><slot /></div>',
};

const Empty = { render: () => null };

let router: Router;

beforeEach(async () => {
  vi.clearAllMocks();
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes', name: 'routes', component: Empty },
      { path: '/routes/:id(\\d+)/:lang?/:title?', name: 'route', component: Empty },
      { path: '/routes/version/:id(\\d+)/:lang/:version(\\d+)', name: 'route-version', component: Empty },
    ],
  });
  await router.push('/routes/version/12/fr/3');
});

const mountWindow = (component: object, props: object, isModerator = true) =>
  mount(component, {
    props: { document: montBlanc, ...props },
    global: {
      plugins: [router],
      stubs: {
        ModalConfirmation: ModalStub,
        ModalWindow: ModalStub,
        // the merge window has its buttons in the footer
        ModalCard: { ...ModalStub, template: '<div><slot /><slot name="footer" /></div>' },
        InputDocument: { name: 'InputDocument', emits: ['update:modelValue'], template: '<div />' },
        MergeDocumentLink: true,
        FaIcon: true,
        EditLink: true,
      },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $filters: { uppercaseFirstLetter: (s: string) => s },
          $documentUtils: { getDocumentType: (type: string) => ({ r: 'route' })[type] },
          $user: { isModerator },
        } as never,
      },
      directives: { translate: {} },
    },
  });

const confirm = async (wrapper: ReturnType<typeof mountWindow>) => {
  wrapper.findComponent(ModalStub).vm.$emit('confirm');
  await flushPromises();
};

describe('document windows', () => {
  it.each([
    ['DeleteDocumentWindow', DeleteDocumentWindow, {}],
    ['DeleteLocaleWindow', DeleteLocaleWindow, { localeLang: 'fr' }],
    ['RevertVersionWindow', RevertVersionWindow, { lang: 'fr' }],
    ['TranslateWindow', TranslateWindow, { missingLangs: ['en'] }],
  ])('%s is shown through its template ref', (_, component, props) => {
    // as ToolBox and DocumentVersionBanner do: the window's own instance is closed to its parent
    const Parent = { components: { TheWindow: component }, template: '<the-window ref="window" v-bind="$attrs" />' };
    const wrapper = mountWindow(Parent, props);

    (wrapper.vm.$refs.window as { show(): void }).show();

    expect(modal.show).toHaveBeenCalled();
  });

  it('goes to the document list once the document is deleted', async () => {
    api.deleteDocument.mockReturnValue(response());

    await confirm(mountWindow(DeleteDocumentWindow, {}));

    expect(api.deleteDocument).toHaveBeenCalledWith(12);
    expect(router.currentRoute.value.name).toBe('routes');
  });

  it('closes the window and tells the document is deleted', async () => {
    api.deleteDocument.mockReturnValue(response());

    await confirm(mountWindow(DeleteDocumentWindow, {}));

    expect(modal.hide).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith('Document deleted', 'is-success');
  });

  it('deletes only once while the API answers, and disables the button meanwhile', async () => {
    let answer: (value: unknown) => void = () => {};
    api.deleteDocument.mockReturnValue(new ApiData(new Promise((resolve) => (answer = resolve)) as never));
    const wrapper = mountWindow(DeleteDocumentWindow, {});

    await confirm(wrapper);
    await confirm(wrapper);

    expect(api.deleteDocument).toHaveBeenCalledOnce();
    expect(wrapper.findComponent(ModalStub).attributes('confirm-disabled')).toBe('true');
    answer({ data: {} });
    await flushPromises();
    expect(notify).toHaveBeenCalledOnce();
  });

  it('does not close the window nor notify when the deletion fails', async () => {
    api.deleteDocument.mockReturnValue(new ApiData(Promise.reject(new Error('boom')) as never));

    await confirm(mountWindow(DeleteDocumentWindow, {}));

    expect(modal.hide).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(router.currentRoute.value.name).toBe('route-version');
  });

  it('stays on the page, and tells the id deleted even when the document shown changed meanwhile', async () => {
    let answer: (value: unknown) => void = () => {};
    api.deleteDocument.mockReturnValue(new ApiData(new Promise((resolve) => (answer = resolve)) as never));
    const wrapper = mountWindow(DeleteDocumentWindow, { stayOnPage: true });

    await confirm(wrapper);
    await wrapper.setProps({ document: { ...montBlanc, document_id: 13 } } as never);
    answer({ data: {} });
    await flushPromises();

    expect(api.deleteDocument).toHaveBeenCalledWith(12);
    expect(wrapper.emitted('deleted')).toEqual([[12]]);
    // the window of the other document stays open, and no list
    expect(modal.hide).not.toHaveBeenCalled();
    expect(router.currentRoute.value.name).toBe('route-version');
  });

  it('goes to the target document once merged, with a notice', async () => {
    api.mergeDocuments.mockReturnValue(response());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const wrapper = mountWindow(MergeDocumentWindow, {});
    wrapper.findComponent({ name: 'InputDocument' }).vm.$emit('update:modelValue', { document_id: 34, type: 'r' });
    await flushPromises();

    await wrapper.find('footer button').trigger('click');
    await flushPromises();

    expect(api.mergeDocuments).toHaveBeenCalledWith(12, 34);
    expect(modal.hide).toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('Documents merged', 'is-success');
    expect(router.currentRoute.value.name).toBe('route');
    expect(router.currentRoute.value.params.id).toBe('34');
  });

  it('stays on the page the user went to while the merge ran', async () => {
    let answer: (value: unknown) => void = () => {};
    api.mergeDocuments.mockReturnValue(new ApiData(new Promise((resolve) => (answer = resolve)) as never));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const wrapper = mountWindow(MergeDocumentWindow, {});
    wrapper.findComponent({ name: 'InputDocument' }).vm.$emit('update:modelValue', { document_id: 34, type: 'r' });
    await flushPromises();

    await wrapper.find('footer button').trigger('click');
    await router.push('/routes');
    answer({ data: {} });
    await flushPromises();

    expect(notify).toHaveBeenCalledWith('Documents merged', 'is-success');
    expect(router.currentRoute.value.name).toBe('routes');
  });

  it('tells which images are deleted with the document, and which ones are left orphan', async () => {
    api.getImagesOfDeletion.mockReturnValue(
      new ApiData(
        Promise.resolve({ data: { deleted: 3, orphaned: { collaborative: 2, personal: 1, copyright: 0 } } } as never)
      )
    );
    const wrapper = mountWindow(DeleteDocumentWindow, {});
    // the rule, until the API answers
    expect(wrapper.text()).toContain('linked to this document only are deleted with it');

    (wrapper.vm as unknown as { show(): void }).show();
    await flushPromises();

    expect(api.getImagesOfDeletion).toHaveBeenCalledWith(12);
    const text = wrapper.text().replace(/\s+/g, ' ');
    expect(text).toContain('3 personal images of its author also deleted');
    expect(text).toContain('3 images kept, linked to no document any more (2 collaborative, 1 personal)');
  });

  it('lists the texts of other documents that show or link to it', async () => {
    const text = (id: number, title: string, langs = ['fr']) => ({ document_id: id, document_type: 'r', title, langs });
    api.getImagesOfDeletion.mockReturnValue(
      new ApiData(
        Promise.resolve({
          data: {
            deleted: 0,
            orphaned: {},
            embedded_in: [text(30, 'Arête')],
            linked_from: [text(30, 'Arête', ['en', 'fr']), text(31, 'Face nord')],
          },
        } as never)
      )
    );
    const wrapper = mountWindow(DeleteDocumentWindow, {});

    (wrapper.vm as unknown as { show(): void }).show();
    await flushPromises();

    expect(wrapper.text()).toContain('The texts of these documents show it or link to it:');
    expect(wrapper.findAll('.notification.is-light a').map((link) => link.text())).toEqual(['Arête', 'Face nord']);
    // one row per document, with the langs of both lists
    expect(
      wrapper
        .findAll('.notification.is-light p')[1]!
        .findAll('.tag')
        .map((tag) => tag.text())
    ).toEqual(['en', 'fr']);
  });

  it('tells why the API would refuse, and does not offer to delete', async () => {
    const error = Object.assign(new Error('400'), {
      config: { method: 'get', url: '/documents/delete/12/images' },
      response: {
        status: 400,
        data: {
          status: 'error',
          errors: [
            {
              location: 'querystring',
              name: 'document_id',
              description: 'Only documents less than 30 days old can be deleted',
            },
          ],
        },
      },
    });
    api.getImagesOfDeletion.mockReturnValue(new ApiData(Promise.reject(error)));
    const wrapper = mountWindow(DeleteDocumentWindow, {});

    (wrapper.vm as unknown as { show(): void }).show();
    await flushPromises();

    expect(wrapper.find('.notification.is-warning').text()).toBe('Only documents less than 30 days old can be deleted');
    expect(wrapper.findComponent(ModalStub).attributes('confirm-disabled')).toBe('true');
  });

  it('offers no deletion while the API is asked', async () => {
    api.getImagesOfDeletion.mockReturnValue(new ApiData(new Promise<never>(() => {})));
    const wrapper = mountWindow(DeleteDocumentWindow, {});

    (wrapper.vm as unknown as { show(): void }).show();
    await flushPromises();

    expect(wrapper.findComponent(ModalStub).attributes('confirm-disabled')).toBe('true');
    await confirm(wrapper);
    expect(api.deleteDocument).not.toHaveBeenCalled();
  });

  it('tells the moderators only that a moderator can restore the document', () => {
    expect(mountWindow(DeleteDocumentWindow, {}).text()).toContain('A moderator can restore it');
    expect(mountWindow(DeleteDocumentWindow, {}, false).text()).not.toContain('A moderator can restore it');
  });

  it('says nothing about the images when none is concerned', async () => {
    api.getImagesOfDeletion.mockReturnValue(
      new ApiData(Promise.resolve({ data: { deleted: 0, orphaned: { collaborative: 0 } } } as never))
    );
    const wrapper = mountWindow(DeleteDocumentWindow, {});

    (wrapper.vm as unknown as { show(): void }).show();
    await flushPromises();

    expect(wrapper.text()).not.toContain('images');
  });

  it('goes back to the document once a locale is deleted', async () => {
    api.deleteLocale.mockReturnValue(response());

    await confirm(mountWindow(DeleteLocaleWindow, { localeLang: 'fr' }));

    expect(api.deleteLocale).toHaveBeenCalledWith(12, 'fr');
    expect(router.currentRoute.value.path).toBe('/routes/12');
  });

  it('goes back to the document once a version is restored', async () => {
    api.revertDocument.mockReturnValue(response());

    await confirm(mountWindow(RevertVersionWindow, { lang: 'fr' }));

    expect(api.revertDocument).toHaveBeenCalledWith(12, 'fr', '3');
    expect(modal.hide).toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/routes/12');
  });
});
