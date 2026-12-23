// the bigger components moved to <script setup lang="ts">: what their scripts do
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import AssociationItems from './association-editor/AssociationItems.vue';
import DocumentsTable from './datatable/DocumentsTable.vue';
import MarkerGpsTrace from './datatable/cell-renderers/MarkerGpsTrace.vue';
import FeedWidget from './feed-widget/FeedWidget.vue';
import HelperWindow from './helper/HelperWindow.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { loadSanitizer } from '@/js/sanitizer';
import type { Helper } from '@/js/vue-plugins/helper-window';
import helperWindow from '@/js/vue-plugins/helper-window';

const apiData = (data: unknown) => new ApiData(Promise.resolve({ data } as never));

const ModalCard = defineComponent({
  name: 'ModalCard',
  setup(_, { expose, slots }) {
    expose({ show() {}, hide() {} });
    return () => h('div', [slots.title?.(), slots.default?.(), slots.footer?.()]);
  },
});

const globalProperties = {
  $gettext: (text: string) => text,
  $filters: { uppercaseFirstLetter: (text: string) => text },
  $language: { current: 'fr' },
  $screen: { isMobile: false },
  $user: { isLogged: false, isModerator: false, id: 1 },
  $documentUtils: {
    getDocumentTitle: (document: { title: string }) => document.title,
    getSortedAreaList: () => '',
  },
  $dateUtils: { toLocalizedString: (value: string) => value },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FeedWidget', () => {
  const item = (id: number, document: Record<string, unknown>) => ({
    id,
    time: '',
    change_type: 'created',
    user: {},
    participants: [],
    image1: null,
    document: { locales: [{}], ...document },
  });

  const mountFeed = async (items: ReturnType<typeof item>[]) => {
    // two columns
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(c2c.feed, 'getDefaultFeed')
      // the infinite scroll asks for the next page at once: there is none
      .mockReturnValue(apiData({ feed: [] }))
      .mockReturnValueOnce(apiData({ feed: items }));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { render: () => null } }],
    });
    await router.push('/');

    const wrapper = mount(FeedWidget, {
      props: { type: 'default' },
      global: {
        plugins: [router],
        config: { globalProperties: globalProperties as never },
        stubs: {
          FeedCard: defineComponent({ props: ['item'], setup: (props) => () => h('i', String(props.item.id)) }),
        },
      },
    });
    await flushPromises();
    return wrapper.findAll('.column').map((column) => column.text());
  };

  it('puts each card in the shortest column, the figures of its document making it longer', async () => {
    // 1 in the first column, 2 (with figures, longer) in the second: 3 goes to the first, now the shortest
    expect(await mountFeed([item(1, {}), item(2, { elevation_max: 4000 }), item(3, {})])).toEqual(['13', '2']);
  });

  it('shows the documents without locale too', async () => {
    expect(await mountFeed([item(1, { locales: [] }), item(2, {})])).toEqual(['1', '2']);
  });
});

describe('cell renderers', () => {
  enableAutoUnmount(afterEach);

  it('shows no GPS trace marker for a document without geometry', () => {
    // jsdom computes no style for a detached element (v-show hidden would read as visible): mounted in the document
    const wrapper = mount(MarkerGpsTrace, {
      attachTo: document.body,
      props: { params: { data: { geometry: null } } as never },
      global: { stubs: { GenericMarkerGpsTrace: { template: '<i class="trace" />' } } },
    });

    expect(wrapper.find('.trace').isVisible()).toBe(false);
  });
});

describe('HelperWindow', () => {
  it('registers as $helper, and shows the section of the article', async () => {
    vi.spyOn(c2c.article as DocumentService, 'getCooked').mockReturnValue(
      apiData({
        protected: true,
        cooked: {
          title: 'Ratings',
          description: '<h2 id="ski">Ski</h2><p>Ski ratings</p><h2 id="rock">Rock</h2><p>Rock ratings</p>',
        },
      })
    );
    const wrapper = mount(HelperWindow, {
      global: {
        plugins: [helperWindow],
        config: { globalProperties: globalProperties as never },
        components: { ModalCard },
        directives: { translate: {} },
      },
    });

    const helper = (wrapper.vm as unknown as { $helper: Helper }).$helper;
    helper.show('123#rock');
    await flushPromises();
    // the article is shown once DOMPurify is loaded (sanitizer.ts)
    await loadSanitizer();
    await flushPromises();

    expect((c2c.article as DocumentService).getCooked).toHaveBeenCalledWith(123, 'fr');
    expect(wrapper.text()).toContain('Rock');
    expect(wrapper.find('.content').html()).toContain('Rock ratings');
    expect(wrapper.find('.content').html()).not.toContain('Ski ratings');
  });
});

describe('AssociationItems', () => {
  it('offers no Remove without the right, and disables it with why when a rule of the API refuses it', () => {
    const mountItems = (props: object, isModerator: boolean) =>
      mount(AssociationItems, {
        props: props as never,
        global: {
          config: { globalProperties: { ...globalProperties, $user: { isModerator, id: 7 } } as never },
          stubs: { AssociationImageLink: true, PrettyRouteLink: true, PrettyWaypointLink: true },
        },
      });
    const outing = { document_id: 1, type: 'o', title: 'Outing', associations: { routes: [{}], users: [{}] } };

    // the last route of an outing: disabled, for the moderators too
    const routes = mountItems(
      { parent: outing, arrayName: 'routes', childType: 'route', current: [{ document_id: 2, type: 'r', title: 'R' }] },
      true
    );
    expect(routes.find('button').attributes('disabled')).toBeDefined();
    expect(routes.find('button').attributes('title')).toBe('Last route of the outing');

    // an image linked to this outing only (read when the editor opened), another one linked elsewhere too
    const images = mountItems(
      {
        parent: outing,
        arrayName: 'images',
        childType: 'image',
        current: [
          { document_id: 3, type: 'i', title: 'A' },
          { document_id: 4, type: 'i', title: 'B' },
        ],
        images: {
          3: { document_id: 3, type: 'i', image_type: 'collaborative', associations: { outings: [{}] } },
          4: { document_id: 4, type: 'i', image_type: 'collaborative', associations: { outings: [{}], routes: [{}] } },
        },
      },
      false
    );
    const [last, shared] = images.findAll('button');
    expect(last!.attributes('title')).toBe('Last document of the image: delete the image instead');
    expect(last!.attributes('disabled')).toBeDefined();
    expect(shared!.attributes('disabled')).toBeUndefined();

    // a route: not theirs to remove
    const route = { document_id: 5, type: 'r', title: 'Route', associations: {} };
    const waypoints = mountItems(
      {
        parent: route,
        arrayName: 'waypoints',
        childType: 'waypoint',
        current: [{ document_id: 6, type: 'w', title: 'W' }],
      },
      false
    );
    expect(waypoints.find('button').exists()).toBe(false);
  });

  it('offers to delete an image or leave it orphan instead of removing its last document', async () => {
    vi.spyOn(c2c.association, 'remove').mockReturnValue(apiData({}) as never);
    const outing = { document_id: 1, type: 'o', title: 'Outing', associations: { routes: [{}], users: [{}] } };
    const now = new Date().toISOString();
    const image = {
      document_id: 3,
      type: 'i',
      title: 'A',
      image_type: 'personal',
      creator: { user_id: 7, created_at: now },
      associations: { outings: [{}] },
    };
    const mountItems = (isModerator: boolean, current: object[]) =>
      mount(AssociationItems, {
        props: { parent: outing, arrayName: 'images', childType: 'image', current, images: { 3: image } } as never,
        global: {
          config: { globalProperties: { ...globalProperties, $user: { isModerator, id: 7 } } as never },
          stubs: { AssociationImageLink: true, ModalCard, Teleport: true, DeleteDocumentWindow: true },
        },
      });
    const buttons = (wrapper: ReturnType<typeof mountItems>) =>
      wrapper.findAll('button').map((button) => button.text());

    // its author in the deletion period: the window offers the deletion only
    const author = mountItems(false, [{ document_id: 3, type: 'i', title: 'A' }]);
    expect(author.find('button').attributes('disabled')).toBeUndefined();
    await author.find('button').trigger('click');
    await flushPromises();
    expect(buttons(author)).toEqual(['Remove', 'Delete the image', 'Cancel']);

    // a moderator may also leave it orphan: then it can be put back
    const listed = { document_id: 3, type: 'i', title: 'A' };
    const current = [listed];
    const moderator = mountItems(true, current);
    await moderator.find('button').trigger('click');
    await flushPromises();
    expect(buttons(moderator)).toEqual(['Remove', 'Delete the image', 'Leave it orphan', 'Cancel']);
    await moderator.findAll('button')[2]!.trigger('click');
    await flushPromises();
    expect(c2c.association.remove).toHaveBeenCalledWith(outing, listed, { allowOrphan: true });
    expect(current).toEqual([]);
    expect(buttons(moderator)[0]).toBe('Put it back');
  });

  it('shows the Remove of the last document to the author of the image, on a route too', () => {
    const route = { document_id: 5, type: 'r', title: 'Route', associations: {} };
    const image = {
      document_id: 3,
      type: 'i',
      title: 'A',
      image_type: 'personal',
      creator: { user_id: 7, created_at: new Date().toISOString() },
      associations: { routes: [{}] },
    };
    const mountItems = (userId: number) =>
      mount(AssociationItems, {
        props: {
          parent: route,
          arrayName: 'images',
          childType: 'image',
          current: [{ document_id: 3, type: 'i', title: 'A' }],
          images: { 3: image },
        } as never,
        global: {
          config: { globalProperties: { ...globalProperties, $user: { isModerator: false, id: userId } } as never },
          stubs: { AssociationImageLink: true, ModalCard, Teleport: true, DeleteDocumentWindow: true },
        },
      });

    // its author: the window offers to delete it
    expect(mountItems(7).find('button').attributes('disabled')).toBeUndefined();
    // another user: not theirs to remove, as before
    expect(mountItems(8).find('button').exists()).toBe(false);
  });

  it('removes the image whose orphan request answered, not the one picked meanwhile', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(c2c.association, 'remove').mockReturnValue(
      new ApiData(new Promise((resolve) => (answer = resolve)) as never) as never
    );
    const outing = { document_id: 1, type: 'o', title: 'Outing', associations: { routes: [{}], users: [{}] } };
    const imageA = { document_id: 3, type: 'i', title: 'A' };
    const imageB = { document_id: 4, type: 'i', title: 'B' };
    const current = [imageA, imageB];
    const read = (id: number) => ({
      document_id: id,
      type: 'i',
      image_type: 'collaborative',
      associations: { outings: [{}] },
    });
    const wrapper = mount(AssociationItems, {
      props: {
        parent: outing,
        arrayName: 'images',
        childType: 'image',
        current,
        images: { 3: read(3), 4: read(4) },
      } as never,
      global: {
        config: { globalProperties: { ...globalProperties, $user: { isModerator: true, id: 1 } } as never },
        stubs: { AssociationImageLink: true, ModalCard, Teleport: true, DeleteDocumentWindow: true },
      },
    });
    const rows = () => wrapper.findAll('.document-row button');
    const windowButton = (text: string) => wrapper.findAll('button').find((button) => button.text() === text)!;

    // A left orphan, B picked before the answer
    await rows()[0]!.trigger('click');
    await flushPromises();
    await windowButton('Leave it orphan').trigger('click');
    await rows()[1]!.trigger('click');
    await flushPromises();
    answer({ data: {} });
    await flushPromises();

    expect(current).toEqual([imageB]);
  });

  it('removes the image whose deletion answered, not the one picked meanwhile', async () => {
    const DeleteWindowStub = defineComponent({
      name: 'DeleteDocumentWindow',
      props: { document: { type: Object, required: true }, stayOnPage: Boolean },
      emits: ['deleted'],
      setup(_, { expose }) {
        expose({ show() {} });
        return () => h('div');
      },
    });
    const outing = { document_id: 1, type: 'o', title: 'Outing', associations: { routes: [{}], users: [{}] } };
    const imageA = { document_id: 3, type: 'i', title: 'A' };
    const imageB = { document_id: 4, type: 'i', title: 'B' };
    // reactive, as the lists of the document edited
    const current = reactive([imageA, imageB]);
    const read = (id: number) => ({
      document_id: id,
      type: 'i',
      image_type: 'collaborative',
      associations: { outings: [{}] },
    });
    const wrapper = mount(AssociationItems, {
      props: {
        parent: outing,
        arrayName: 'images',
        childType: 'image',
        current,
        images: { 3: read(3), 4: read(4) },
      } as never,
      global: {
        config: { globalProperties: { ...globalProperties, $user: { isModerator: true, id: 1 } } as never },
        stubs: { AssociationImageLink: true, ModalCard, Teleport: true, DeleteDocumentWindow: DeleteWindowStub },
      },
    });
    const rows = () => wrapper.findAll('.document-row button');
    const windowButton = (text: string) => wrapper.findAll('button').find((button) => button.text() === text)!;

    // A asked for deletion, then B
    await rows()[0]!.trigger('click');
    await flushPromises();
    await windowButton('Delete the image').trigger('click');
    await flushPromises();
    await rows()[1]!.trigger('click');
    await flushPromises();
    await windowButton('Delete the image').trigger('click');
    await flushPromises();
    const deleteWindow = wrapper.findComponent(DeleteWindowStub);
    expect((deleteWindow.props('document') as { document_id: number }).document_id).toBe(4);

    // A's deletion answers
    deleteWindow.vm.$emit('deleted', 3);
    await flushPromises();

    expect(current).toEqual([imageB]);
    // a deleted image is not put back
    expect(rows().map((button) => button.text())).toEqual(['Remove']);
  });

  it('associates a proposition, and puts back a removed document', async () => {
    vi.spyOn(c2c.association, 'create').mockReturnValue(apiData({}) as never);
    vi.spyOn(c2c.association, 'remove').mockReturnValue(apiData({}) as never);
    const current = [{ document_id: 2, type: 'w', title: 'Refuge' }];
    const wrapper = mount(AssociationItems, {
      props: {
        parent: { document_id: 1, type: 'r', title: 'Route' },
        arrayName: 'waypoints',
        childType: 'waypoint',
        current,
        propositions: { total: 1, documents: [{ document_id: 3, type: 'w', title: 'Summit' }] },
      },
      global: {
        config: { globalProperties: { ...globalProperties, $user: { isModerator: true, id: 1 } } as never },
        stubs: { PrettyWaypointLink: true },
      },
    });
    const buttons = () => wrapper.findAll('button').map((button) => button.text());
    expect(buttons()).toEqual(['Remove', 'Add']);

    await wrapper.findAll('button')[1].trigger('click');
    await flushPromises();
    expect(c2c.association.create).toHaveBeenCalledWith(
      { document_id: 1, type: 'r', title: 'Route' },
      { document_id: 3, type: 'w', title: 'Summit' }
    );
    expect(current.map((document) => document.document_id)).toEqual([2, 3]);

    await wrapper.findAll('button')[0].trigger('click');
    await flushPromises();
    expect(current.map((document) => document.document_id)).toEqual([3]);
    expect(buttons()).toEqual(['Put it back', 'Remove']);
  });
});

describe('DocumentsTable', () => {
  // on phones the page scrolls: nothing gives the grid a height, so it must take the one of its rows (blank page else)
  it.each([
    [true, 'autoHeight'],
    [false, 'normal'],
  ])('has the layout of the grid for isMobile=%s: %s', (isMobile, domLayout) => {
    const wrapper = mount(DocumentsTable, {
      props: { documentType: 'outing', documents: { documents: [] } },
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
          }),
        ],
        config: { globalProperties: { ...globalProperties, $screen: { isMobile } } as never },
        stubs: { AgGridVue: true },
      },
    });

    expect(wrapper.findComponent({ name: 'AgGridVue' }).props('domLayout')).toBe(domLayout);
  });

  it('exports the ratings of a route as they are shown', () => {
    const wrapper = mount(DocumentsTable, {
      props: { documentType: 'route', documents: { documents: [] } },
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
          }),
        ],
        config: { globalProperties: globalProperties as never },
        stubs: { AgGridVue: true },
      },
    });
    const { formatRating } = wrapper.vm as unknown as { formatRating(document: object): string };

    expect(
      formatRating({ global_rating: 'D', rock_free_rating: '6a', rock_required_rating: '5c', engagement_rating: 'III' })
    ).toBe('D 6a>5c III');
    expect(formatRating({ ski_rating: '4.2', labande_global_rating: 'AD', labande_ski_rating: 'S4' })).toBe(
      '4.2 / AD / S4'
    );
  });
});
