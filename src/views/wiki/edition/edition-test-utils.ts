// The edition views in specs, without loading nor saving: useDocumentEdition() is replaced by a fake whose document the
// spec sets, the hooks the view gives are kept to be called, and the map input exposes a fitMapToDocuments() spy.
//
//   vi.mock('./utils/document-edition', async (importOriginal) => {
//     const { fakeEdition } = await import('./edition-test-utils');
//     return { ...(await importOriginal()), useDocumentEdition: fakeEdition.use };
//   });
import { RouterLinkStub, shallowMount } from '@vue/test-utils';
import { vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref, type Component } from 'vue';

import type { EditionHooks, useDocumentEdition } from './utils/document-edition';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import constants from '@/js/constants';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

type Edition = ReturnType<typeof useDocumentEdition>;

export const fakeEdition: { use: (hooks?: EditionHooks) => Edition; next?: (hooks: EditionHooks) => Edition } = {
  use: (hooks = {}) => fakeEdition.next!(hooks),
};

// Vue reports errors thrown in watchers and in nextTick callbacks to this handler instead of throwing them
// `stubs`: components of the view to replace, besides those of all the views
export function mountEdition(
  view: Component,
  documentType: string,
  errors: unknown[] = [],
  stubs: Record<string, Component> = {}
) {
  const promise = ref<{ data?: C2cDocument | null }>({});
  const document = computed(() => promise.value.data ?? undefined);
  const fields = ref({ ...constants.objectDefinitions[documentType].fields });
  // the fields of the document given in the url of its form
  const givenInUrl = ref<string[]>([]);
  // the id of the draft the form continues, if any
  const draftId = ref<string | null>(null);
  // the route of the page the draft was continued from, added to it
  const routeAddedToDraft = ref(false);
  const language = reactive({ current: 'fr' });
  const save = vi.fn();
  let hooks: EditionHooks = {};

  fakeEdition.next = (given) => {
    hooks = given;
    return {
      promise,
      fields,
      saving: ref(false),
      draftId,
      routeAddedToDraft,
      givenInUrl,
      modified: ref(false),
      mode: computed(() => 'add'),
      documentType: computed(() => documentType),
      documentId: computed(() => '1'),
      lang: computed(() => 'fr'),
      document,
      editedLocale: computed(() => null),
      save,
    } as unknown as Edition;
  };

  const fitMapToDocuments = vi.fn(() => Promise.resolve([600000, 5600000, 800000, 5800000]));
  const setGeometry = vi.fn();
  const openGPSModal = vi.fn();
  const MapInputRow = defineComponent({
    name: 'MapInputRow',
    setup(_, { expose }) {
      expose({ fitMapToDocuments, setGeometry, openGPSModal });
      return () => h('div');
    },
  });
  // renders its content, as the real one once the document is loaded
  const EditionContainer = defineComponent({
    name: 'EditionContainer',
    props: { isLoading: Boolean },
    emits: ['save'],
    setup(_, { slots }) {
      return () => h('div', slots.default?.());
    },
  });

  // not the stub of the test utils: it would set its prefix prop on the element, where prefix is read-only
  const FormField = defineComponent({ inheritAttrs: false, render: () => h('div') });

  const wrapper = shallowMount(view, {
    global: {
      stubs: { MapInputRow, EditionContainer, FormField, RouterLink: RouterLinkStub, TranslatedParts, ...stubs },
      renderStubDefaultSlot: true,
      directives: { translate: {} },
      config: {
        errorHandler: (error) => errors.push(error),
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $user: { isModerator: false, id: 7 },
          $language: language,
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $dateUtils: { toLocalizedString: (date: Date | string) => new Date(date).toISOString().slice(0, 10) },
          $documentUtils: {
            getDocumentsBbox: () => null,
            getDocumentTitle: (doc: C2cDocument) => String(doc.document_id),
            propagateProperties: vi.fn(),
          },
        } as never,
      },
    },
  });

  return {
    save,
    wrapper,
    fitMapToDocuments,
    setGeometry,
    openGPSModal,
    fields,
    language,
    hooks: () => hooks,
    draftId,
    routeAddedToDraft,
    document: () => document.value!,
    setDocument: (doc: C2cDocument | null, given: string[] = []) => {
      promise.value = { data: doc };
      givenInUrl.value = given;
    },
  };
}
