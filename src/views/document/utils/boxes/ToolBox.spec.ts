import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import ToolBox from './ToolBox.vue';

import c2c from '@/js/apis/c2c';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import type { CookedDocument } from '@/js/vue-plugins/document-utils';

// a window of the tool box, whose show() is recorded under its name
const shown: string[] = [];
const modal = (name: string) =>
  defineComponent({
    setup(_, { expose }) {
      expose({ show: () => shown.push(name) });
      return () => h('div');
    },
  });

const route = (): CookedDocument =>
  reactive({
    type: 'r',
    document_id: 12,
    protected: false,
    available_langs: ['fr', 'en'],
    cooked: { lang: 'fr' },
    quality: 'fine',
    activities: ['hiking'],
    geometry: null,
    associations: { waypoints: [], waypoint_children: [] },
  });

const mountToolBox = async (
  document: CookedDocument,
  stubs: Record<string, unknown> = {},
  globals: Record<string, unknown> = {}
) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', name: 'route', component: { render: () => h('div') } }],
  });
  await router.push('/routes/12/fr');

  return mount(ToolBox, {
    props: { document },
    global: {
      plugins: [router],
      directives: { translate: {} },
      stubs: {
        AssociatedDocuments: true,
        LicenseBox: true,
        DocumentLink: true,
        IconQuality: true,
        FaIcon: true,
        RouterLink: true,
        MergeDocumentWindow: modal('merge'),
        DeleteDocumentWindow: modal('delete document'),
        DeleteLocaleWindow: modal('delete locale'),
        TranslateWindow: modal('translate'),
        AssociationsWindow: modal('associations'),
        ...stubs,
      },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $documentUtils: { getDocumentType: (type: string) => ({ o: 'outing', i: 'image' })[type] ?? 'route' },
          $language: { current: 'fr' },
          $user: { isLogged: true, isModerator: true, id: 1 },
          $dateUtils: { toLocalizedString: (value: string) => value.slice(0, 10) },
          ...globals,
        } as never,
      },
    },
  });
};

const button = (wrapper: Awaited<ReturnType<typeof mountToolBox>>, label: string) =>
  wrapper.findAll('div.toolbox-button').find((element) => element.text() === label)!;

describe('ToolBox', () => {
  afterEach(() => {
    shown.length = 0;
    vi.restoreAllMocks();
  });

  it.each([
    ['Edit associations', 'associations'],
    ['Translate', 'translate'],
    ['Merge with other document', 'merge'],
    ['Delete this locale', 'delete locale'],
    ['Delete this document', 'delete document'],
  ])('opens its windows: %s', async (label, name) => {
    const wrapper = await mountToolBox(route());

    await button(wrapper, label).trigger('click');

    expect(shown).toEqual([name]);
  });

  it('shows until when its author may delete an outing, then disables the button with why', async () => {
    const author = { $user: { isLogged: true, isModerator: false, id: 7 } };
    const outing = (createdAt: string, users = [{ document_id: 7 }]) =>
      reactive({
        ...route(),
        type: 'o',
        author: { user_id: 7, name: 'Lionel', created_at: createdAt },
        associations: { users, routes: [] },
      }) as unknown as CookedDocument;
    const recent = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    const until = new Date(recent.getTime() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);

    let deleteButton = button(await mountToolBox(outing(recent.toISOString()), {}, author), 'Delete this document');
    expect(deleteButton.attributes('title')).toBe('Deletable until ' + until);
    await deleteButton.trigger('click');
    expect(shown).toEqual(['delete document']);

    shown.length = 0;
    deleteButton = button(await mountToolBox(outing('2026-01-01T00:00:00Z'), {}, author), 'Delete this document');
    expect(deleteButton.attributes('title')).toBe('More than 30 days old');
    expect(deleteButton.classes()).toContain('is-disabled');
    await deleteButton.trigger('click');
    expect(shown).toEqual([]);

    const shared = outing(recent.toISOString(), [{ document_id: 7 }, { document_id: 8 }]);
    deleteButton = button(await mountToolBox(shared, {}, author), 'Delete this document');
    expect(deleteButton.attributes('title')).toBe('Other participants: unlink them first');
  });

  it('protects the document', async () => {
    const protect = vi.spyOn(c2c.moderator, 'protectDocument').mockResolvedValue({} as never);
    const document = route();
    const wrapper = await mountToolBox(document);

    await button(wrapper, 'Protect document').trigger('click');
    await flushPromises();

    expect(protect).toHaveBeenCalledWith(12);
    expect(document.protected).toBe(true);
    expect(button(wrapper, 'Unprotect document').exists()).toBe(true);
  });

  it('shows the quality, and the other langs of the document', async () => {
    const wrapper = await mountToolBox(route());

    expect(wrapper.find('.quality').text()).toBe('quality fine');
    expect(wrapper.findAll('.lang-switcher-box-list > span')).toHaveLength(1);
  });

  // the document's point, in EPSG:3857 as the API gives it; 45.8103,6.5577 in WGS 84
  const point = (...coordinates: number[]) => ({ geom: JSON.stringify({ type: 'Point', coordinates }) });

  it('links to the directions to an access waypoint, from its coordinates', async () => {
    const waypoint = reactive({ ...route(), type: 'w', waypoint_type: 'access', geometry: point(730000, 5750000) });
    const wrapper = await mountToolBox(waypoint as CookedDocument);

    expect(wrapper.find('a[href^="https://www.google.com/maps"]').attributes('href')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=45.8103,6.5577'
    );
  });

  it('links to the documents within 10 km of the document, whose point may have an elevation', async () => {
    const document = reactive({ ...route(), geometry: point(730000.6, 5750000.2, 1200) });
    const wrapper = await mountToolBox(document as CookedDocument, {
      RouterLink: { props: ['to'], template: '<a class="toolbox-button" :data-to="JSON.stringify(to)"><slot /></a>' },
    });

    const nearby = wrapper.findAll('a.toolbox-button').find((link) => link.text() === 'See other documents nearby')!;
    expect(JSON.parse(nearby.attributes('data-to')!)).toEqual({
      name: 'routes',
      query: { bbox: '720000,5740000,740000,5760000' },
    });
  });

  const image = (imageType: string, filename = '1764000000_123.jpg') =>
    reactive({
      ...route(),
      type: 'i',
      image_type: imageType,
      filename,
      creator: { user_id: 7, name: 'Lionel' },
      associations: {},
    }) as unknown as CookedDocument;
  const user = (id: number, isModerator = false) => ({ $user: { isLogged: true, isModerator, id } });
  const rotateButtons = (wrapper: Awaited<ReturnType<typeof mountToolBox>>) =>
    ['Rotate image left', 'Rotate image right'].filter((label) => button(wrapper, label));

  it.each([
    ['a moderator, a collaborative image', image('collaborative'), user(1, true), 2],
    ['its author, a personal image', image('personal'), user(7), 2],
    ['its author, a collaborative image', image('collaborative'), user(7), 0],
    ['another user, a personal image', image('personal'), user(8), 0],
    ['a moderator, an SVG image', image('collaborative', '1764000000_123.svg'), user(1, true), 0],
  ])('offers to rotate: %s', async (_, document, globals, count) => {
    expect(rotateButtons(await mountToolBox(document, {}, globals))).toHaveLength(count);
  });

  it('rotates the image, then shows its new file', async () => {
    const rotate = vi
      .spyOn(c2c, 'rotateImage')
      .mockResolvedValue({ data: { filename: '1764000001_456.jpg' } } as never);
    const document = image('personal');
    const wrapper = await mountToolBox(document, {}, user(7));

    await button(wrapper, 'Rotate image left').trigger('click');
    await flushPromises();

    expect(rotate).toHaveBeenCalledWith(12, -90);
    expect((document as unknown as { filename: string }).filename).toBe('1764000001_456.jpg');
  });

  it('keeps the image when the rotation fails', async () => {
    vi.spyOn(c2c, 'rotateImage').mockRejectedValue(new Error('500'));
    const document = image('collaborative');
    const wrapper = await mountToolBox(document, {}, user(1, true));

    await button(wrapper, 'Rotate image right').trigger('click');
    await flushPromises();

    expect((document as unknown as { filename: string }).filename).toBe('1764000000_123.jpg');
    expect(button(wrapper, 'Rotate image right').classes()).not.toContain('is-disabled');
  });

  it.each([
    [
      'private: its users only',
      { view_count: 1, public_view_count: false },
      '1 view (visible to the participants only)',
    ],
    ['public', { view_count: 42, public_view_count: true }, '42 views'],
    ['private, to another reader', { view_count: null, public_view_count: false }, null],
    ['an older API', {}, null],
  ])('shows the views of an outing: %s', async (_, views, expected) => {
    const outing = reactive({
      ...route(),
      type: 'o',
      associations: { users: [], routes: [] },
      ...views,
    }) as unknown as CookedDocument;
    const viewCount = (await mountToolBox(outing)).find('.view-count');

    if (expected === null) {
      expect(viewCount.exists()).toBe(false);
    } else {
      expect(viewCount.text().replace(/\s+/g, ' ')).toBe(expected);
    }
  });

  it('shows no views on another document', async () => {
    const document = reactive({ ...route(), view_count: 3 }) as unknown as CookedDocument;
    expect((await mountToolBox(document)).find('.view-count').exists()).toBe(false);
  });
});
