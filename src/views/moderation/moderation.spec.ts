// The moderation page: its tabs, and the deleted documents a moderator can restore
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import AccountRemovalItem from './AccountRemovalItem.vue';
import AccountRemovals from './AccountRemovals.vue';
import BrokenEmbeds from './BrokenEmbeds.vue';
import BrokenLinks from './BrokenLinks.vue';
import DeletedDocumentItem from './DeletedDocumentItem.vue';
import DeletedDocuments from './DeletedDocuments.vue';
import ExternalLinks from './ExternalLinks.vue';
import MergedDocumentItem from './MergedDocumentItem.vue';
import ModerationView from './ModerationView.vue';
import OrphanImages from './OrphanImages.vue';
import SiteAddresses from './SiteAddresses.vue';
import { daysLeft, documentRoute } from './deleted-documents';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type {
  AccountRemoval,
  BrokenEmbed,
  BrokenLink,
  DeletedDocument,
  ExternalLink,
  LinkArchive,
  MergedDocument,
  OrphanImage,
  SiteAddressesDocument,
} from '@/js/apis/c2c/schemas';
import { EXTERNAL_LINK_FILTERS } from '@/js/apis/c2c/schemas';
import { DATE_INPUT_SEARCH_DELAY } from '@/js/date-input';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';
import { isForumModerator } from '@/stores/forum-role';
import RemoveAccountWindow from '@/views/document/utils/windows/RemoveAccountWindow.vue';

const api = vi.hoisted(() => ({
  getDeletedDocuments: vi.fn(),
  getDeletedDocument: vi.fn(),
  restoreDeletedDocument: vi.fn(),
  unmergeDocument: vi.fn(),
  getAccountRemovals: vi.fn(),
  validateAccountRemoval: vi.fn(),
  unvalidateAccountRemoval: vi.fn(),
  cancelAccountRemoval: vi.fn(),
  updateAccountRemoval: vi.fn(),
  requestAccountRemoval: vi.fn(),
  getOrphanImages: vi.fn(),
  getBrokenEmbeds: vi.fn(),
  getBrokenLinks: vi.fn(),
  getSiteAddresses: vi.fn(),
  rewriteSiteAddresses: vi.fn(),
  getExternalLinks: vi.fn(),
  reviewExternalLink: vi.fn(),
  reviewExternalHost: vi.fn(),
  recheckExternalLink: vi.fn(),
  replaceExternalLink: vi.fn(),
  archiveExternalLink: vi.fn(),
  deleteDocument: vi.fn(),
}));

vi.mock('@/js/apis/c2c', () => ({ default: { moderator: api } }));

const roles = { topoguide: false, forum: true };

const removal = (id: number, extra: Partial<AccountRemoval> = {}): AccountRemoval => ({
  id,
  user_id: 300 + id,
  forum_id: 400 + id,
  user_name: 'User ' + id,
  user_forum_username: 'user' + id,
  reason: 'anonymization',
  user_request_date: '2026-11-15',
  executable_after: '2026-11-22',
  target_user_id: 811780,
  target_forum_id: 49513,
  forum_url: null,
  created_at: '2026-11-16T09:00:00+00:00',
  requested_by: { id: 7, name: 'Paul' },
  topoguide_validated_by: null,
  topoguide_validated_at: null,
  forum_validated_by: null,
  forum_validated_at: null,
  cancelled_by: null,
  cancelled_at: null,
  done_at: null,
  status: 'in_progress',
  ready_at: null,
  history: [{ action: 'create', by: { id: 7, name: 'Paul' }, at: '2026-11-16T09:00:00+00:00' }],
  can: { validate: ['forum'], unvalidate: [], update: true, cancel: true },
  ...extra,
});

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));

const user = (id: number, name: string) => ({ user_id: id, name, forum_username: name });

const outing = (id: number, extra: Partial<DeletedDocument> = {}): DeletedDocument => ({
  id,
  document_id: 1000 + id,
  document_type: 'o',
  lang: null,
  title: 'Outing ' + id,
  author: user(3, 'alice'),
  created_at: '2026-11-01T10:00:00+00:00',
  fields: { date_start: '2026-10-31', date_end: '2026-10-31', activities: ['skitouring'] },
  deleted_at: '2026-11-10T10:00:00+00:00',
  deleted_by: user(9, 'bob'),
  expires_at: '2026-12-09T10:00:00+00:00',
  restored_at: null,
  ...extra,
});

const merge = (id: number, extra: Partial<MergedDocument> = {}): MergedDocument => ({
  kind: 'merged',
  id,
  document_id: 2000 + id,
  document_type: 'r',
  lang: null,
  title: 'Route ' + id,
  author: user(3, 'alice'),
  target_document_id: 3000 + id,
  target_title: 'Target ' + id,
  deleted_at: '2026-11-12T10:00:00+00:00',
  deleted_by: user(9, 'bob'),
  expires_at: '2026-12-11T10:00:00+00:00',
  counts: { associations_moved: 3, associations_removed: 0, favourites_moved: 1, routes: 0, redirected: 0, files: 0 },
  earlier_merges: [],
  ...extra,
});

const Empty = { render: () => null };

// the button loading the next page
const moreButton = (wrapper: VueWrapper) => wrapper.findAll('button').find((button) => button.text() === 'More');

const InputDocumentStub = {
  name: 'InputDocument',
  emits: ['update:modelValue'],
  template: '<input class="input-document" />',
};

let router: Router;

beforeEach(async () => {
  isForumModerator.value = false;
  vi.clearAllMocks();
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/moderation/:tab?', name: 'moderation', component: Empty },
      { path: '/outings/:id/:lang?', name: 'outing', component: Empty },
      { path: '/routes/:id/:lang?', name: 'route', component: Empty },
      { path: '/routes/edit/:id/:lang', name: 'route-edit', component: Empty },
      { path: '/profiles/:id/:lang?', name: 'profile', component: Empty },
      { path: '/images/:id/:lang?', name: 'image', component: Empty },
      { path: '/articles/:id/:lang?', name: 'article', component: Empty },
      { path: '/waypoints/:id/:lang?', name: 'waypoint', component: Empty },
    ],
  });
  await router.push('/moderation');
});

const global = (isModerator = true) => ({
  plugins: [router, documentUtils],
  components: { TranslatedParts },
  stubs: {
    HtmlHeader: true,
    FaIcon: true,
    IconDocument: true,
    IconActivity: true,
    IconForum: true,
    Thumbnail: true,
    InputDocument: InputDocumentStub,
    ContributorLink: { props: ['contributor'], template: '<a class="contributor">{{ contributor.name }}</a>' },
    ModalConfirmation: {
      emits: ['confirm'],
      setup(_: unknown, { expose }: { expose: (exposed: object) => void }) {
        expose({ show: vi.fn(), hide: vi.fn() });
      },
      template: '<div class="confirmation"><slot /></div>',
    },
  },
  directives: { translate: {} },
  config: {
    globalProperties: {
      $gettext: fakeGettext,
      $ngettext: fakeNgettext,
      $filters: { uppercaseFirstLetter: (s: string) => s },
      $user: { isLogged: true, isModerator },
      $dateUtils: { toLocalizedString: (value: string) => 'date:' + value, timeAgo: () => '2 hours ago' },
    } as never,
  },
});

describe('deleted-documents helpers', () => {
  it('counts the days left, rounded up, never below 0', () => {
    const now = new Date('2026-11-16T10:00:00Z').getTime();
    expect(daysLeft('2026-11-17T09:00:00Z', now)).toBe(1);
    expect(daysLeft('2026-11-26T10:00:00Z', now)).toBe(10);
    expect(daysLeft('2026-11-15T10:00:00Z', now)).toBe(0);
  });

  it('links a document by its type letter, a user profile too', () => {
    expect(documentRoute('o', 12)).toEqual({ name: 'outing', params: { id: 12 } });
    expect(documentRoute('r', 12, 'fr')).toEqual({ name: 'route', params: { id: 12, lang: 'fr' } });
    expect(documentRoute('u', 3)).toEqual({ name: 'profile', params: { id: 3 } });
  });
});

describe('ModerationView', () => {
  it('is reserved to the moderators', () => {
    const wrapper = mount(ModerationView, { global: global(false) });
    expect(wrapper.text()).toContain('reserved to the moderators');
    expect(wrapper.findComponent(DeletedDocuments).exists()).toBe(false);
  });

  it('shows the deleted documents, the edits not yet available', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 0, documents: [] }));
    const wrapper = mount(ModerationView, { global: global() });
    await flushPromises();

    expect(wrapper.findComponent(DeletedDocuments).exists()).toBe(true);
    expect(wrapper.findAll('.tabs li').map((li) => li.text())).toEqual([
      'Deleted documents',
      'Orphan images',
      'Broken links',
      'Missing links',
      'Missing accesses',
      'Duplicate images',
      'Accounts',
      'Edits to check',
    ]);
    expect(wrapper.findAll('.tabs a.is-disabled')).toHaveLength(1);
  });

  it('shows the broken links, the broken images by a toggle and by the address of their former tab', async () => {
    api.getBrokenLinks.mockReturnValue(answer({ total: 0, links: [] }));
    api.getBrokenEmbeds.mockReturnValue(answer({ total: 0, embeds: [] }));
    await router.push('/moderation/broken-links');
    const wrapper = mount(ModerationView, { global: global() });
    await flushPromises();

    expect(wrapper.find('.tabs li.is-active').text()).toBe('Broken links');
    expect(wrapper.findComponent(BrokenLinks).exists()).toBe(true);
    expect(wrapper.findComponent(BrokenEmbeds).exists()).toBe(false);

    await router.push('/moderation/broken-links?kind=images');
    await flushPromises();
    expect(wrapper.findComponent(BrokenEmbeds).exists()).toBe(true);
    expect(wrapper.find('.buttons .is-selected').text()).toContain('[img]');

    await router.push('/moderation/broken-images');
    await flushPromises();
    expect(wrapper.find('.tabs li.is-active').text()).toBe('Broken links');
    expect(wrapper.findComponent(BrokenEmbeds).exists()).toBe(true);
    await router.push('/moderation');
  });

  it('shows the addresses of the site by a fourth toggle', async () => {
    api.getBrokenLinks.mockReturnValue(answer({ total: 0, links: [] }));
    api.getSiteAddresses.mockReturnValue(answer({ total: 0, documents: [] }));
    await router.push('/moderation/broken-links?kind=site');
    const wrapper = mount(ModerationView, { global: global() });
    await flushPromises();

    expect(wrapper.findComponent(SiteAddresses).exists()).toBe(true);
    expect(wrapper.findComponent(BrokenLinks).exists()).toBe(false);
    expect(wrapper.find('.buttons .is-selected').text()).toBe('Site addresses');
    await router.push('/moderation');
  });

  it('shows the links to other sites by a third toggle', async () => {
    api.getBrokenLinks.mockReturnValue(answer({ total: 0, links: [] }));
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: {}, links: [] }));
    await router.push('/moderation/broken-links?kind=external');
    const wrapper = mount(ModerationView, { global: global() });
    await flushPromises();

    expect(wrapper.findComponent(ExternalLinks).exists()).toBe(true);
    expect(wrapper.findComponent(BrokenLinks).exists()).toBe(false);
    expect(wrapper.find('.buttons .is-selected').text()).toBe('Other sites');
    await router.push('/moderation');
  });

  it('opens on the accounts for a moderator of the forum only, without the deleted documents', async () => {
    isForumModerator.value = true;
    api.getAccountRemovals.mockReturnValue(answer({ total: 0, removals: [], roles }));
    const wrapper = mount(ModerationView, { global: global(false) });
    await flushPromises();

    expect(wrapper.text()).not.toContain('reserved to the moderators');
    expect(wrapper.findComponent(DeletedDocuments).exists()).toBe(false);
    expect(wrapper.findComponent(AccountRemovals).exists()).toBe(true);
    expect(wrapper.findAll('.tabs a.is-disabled').map((a) => a.attributes('title'))).toEqual([
      'For the moderators of the topoguide',
      'For the moderators of the topoguide',
      'For the moderators of the topoguide',
      'For the moderators of the topoguide',
      'For the moderators of the topoguide',
      'For the moderators of the topoguide',
      'Coming soon',
    ]);
    expect(api.getDeletedDocuments).not.toHaveBeenCalled();
    expect(api.getAccountRemovals).toHaveBeenCalledWith('open', 0, 30);
  });
});

describe('DeletedDocuments', () => {
  it('lists the deleted documents, and loads the next page on demand', async () => {
    api.getDeletedDocuments
      .mockReturnValueOnce(answer({ total: 3, documents: [outing(1), outing(2)] }))
      .mockReturnValueOnce(answer({ total: 3, documents: [outing(3)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    expect(api.getDeletedDocuments).toHaveBeenCalledWith(0, 30, expect.any(Object));
    expect(wrapper.findAllComponents(DeletedDocumentItem)).toHaveLength(2);

    await moreButton(wrapper)!.trigger('click');
    await flushPromises();

    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(2, 30, expect.any(Object));
    expect(wrapper.findAllComponents(DeletedDocumentItem)).toHaveLength(3);
    expect(moreButton(wrapper)).toBeUndefined();
  });

  it('filters by type, user and dates, from the first page, and clears the filters', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 1, documents: [outing(1)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();
    // the offset and the filters given, without the empty ones
    const lastQuery = () => {
      const [offset, , filters] = api.getDeletedDocuments.mock.lastCall!;
      return [offset, Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined))];
    };

    await wrapper.find('select.type-filter').setValue('o');
    await (wrapper.findAllComponents(InputDocumentStub)[0] as ReturnType<typeof mount>).vm.$emit('update:modelValue', {
      document_id: 3,
      name: 'alice',
    });
    const [since, until] = wrapper.findAll('input[type="date"]');
    vi.useFakeTimers();
    await since!.setValue('2026-11-01');
    await until!.setValue('2026-11-15');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();
    vi.useRealTimers();

    expect(lastQuery()).toEqual([
      0,
      { type: 'o', author: 3, deleted_since: '2026-11-01', deleted_until: '2026-11-15' },
    ]);
    expect(wrapper.find('.user-filter .tag').text()).toContain('alice');
    expect(wrapper.text()).toContain('Found: 1');

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Clear the filters')!
      .trigger('click');
    await flushPromises();

    expect(lastQuery()).toEqual([0, {}]);
    expect(wrapper.find('.user-filter .tag').exists()).toBe(false);
  });

  it('searches once a date is whole and the input still, and gets the next page with the dates shown', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 3, documents: [outing(1)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();
    const [since] = wrapper.findAll('input[type="date"]');
    const calls = () => api.getDeletedDocuments.mock.calls.length;
    vi.useFakeTimers();

    // two dates in a row: one search, once the input is still
    const before = calls();
    await since!.setValue('2026-11-02');
    await since!.setValue('2026-11-20');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY - 100);
    expect(calls()).toBe(before);
    await vi.advanceTimersByTimeAsync(100);
    await flushPromises();
    expect(calls()).toBe(before + 1);
    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(
      0,
      30,
      expect.objectContaining({ deleted_since: '2026-11-20' })
    );

    // its year typed again, digit after digit: no search
    await since!.setValue('0202-11-20');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    expect(calls()).toBe(before + 1);

    // the next page has the dates of the documents shown
    await moreButton(wrapper)!.trigger('click');
    await flushPromises();
    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(
      1,
      30,
      expect.objectContaining({ deleted_since: '2026-11-20' })
    );

    // a cleared date searches again
    await since!.setValue('');
    await vi.advanceTimersByTimeAsync(DATE_INPUT_SEARCH_DELAY);
    await flushPromises();
    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(
      0,
      30,
      expect.objectContaining({ deleted_since: undefined })
    );
    vi.useRealTimers();
  });

  it('drops a page answered after the filters changed', async () => {
    let answerFirst!: (value: unknown) => void;
    api.getDeletedDocuments
      .mockReturnValueOnce(new ApiData(new Promise((resolve) => (answerFirst = resolve)) as never))
      .mockReturnValueOnce(answer({ total: 1, documents: [outing(2)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });

    await wrapper.find('select.type-filter').setValue('o');
    await flushPromises();
    answerFirst({ data: { total: 1, documents: [outing(1)] } });
    await flushPromises();

    expect(wrapper.findAllComponents(DeletedDocumentItem).map((item) => item.props('document').id)).toEqual([2]);
  });

  it('says when there is nothing to restore', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 0, documents: [] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    expect(wrapper.text()).toContain('No deleted document to restore, nor merge to undo.');
  });

  it('removes a restored document from the list, and links to it', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 2, documents: [outing(1), outing(2)] }));
    api.restoreDeletedDocument.mockReturnValue(
      answer({ document_id: 1001, lang: null, skipped: { associations: 2, association_log: 1 }, missing_files: [] })
    );
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    const first = wrapper.findAllComponents(DeletedDocumentItem)[0]!;
    await (first.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();

    expect(api.restoreDeletedDocument).toHaveBeenCalledWith(1);
    // the list from the start: the merges of a restored document are listed again
    expect(api.getDeletedDocuments).toHaveBeenCalledTimes(2);
    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(0, 30, expect.any(Object));
    const notification = wrapper.find('.notification.is-success');
    expect(notification.find('a').attributes('href')).toBe('/outings/1001');
    expect(notification.text()).toContain('Outing 1');
  });
});

describe('DeletedDocuments with merges', () => {
  it('lists the merges with the deletions, each tagged, the same ids apart', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 2, documents: [merge(1), outing(1)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    expect(wrapper.findAllComponents(MergedDocumentItem)).toHaveLength(1);
    expect(wrapper.findAllComponents(DeletedDocumentItem)).toHaveLength(1);
    expect(wrapper.findComponent(MergedDocumentItem).find('.tag').text()).toBe('merged');
    expect(wrapper.findComponent(DeletedDocumentItem).find('.tag').text()).toBe('deleted');
  });

  it('filters the deletions or the merges', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 1, documents: [merge(1)] }));
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    await wrapper.find('select.kind-filter').setValue('merged');
    await flushPromises();

    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(0, 30, expect.objectContaining({ kind: 'merged' }));
    expect(wrapper.text()).toContain('Found: 1');
  });

  it('removes an undone merge from the list, and links to the document back', async () => {
    api.getDeletedDocuments.mockReturnValue(answer({ total: 2, documents: [merge(1), outing(1)] }));
    api.unmergeDocument.mockReturnValue(
      answer({ source_document_id: 2001, target_document_id: 3001, skipped: { associations: 1 }, missing_files: [] })
    );
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    await (
      wrapper.findComponent(MergedDocumentItem).findComponent('.confirmation') as ReturnType<typeof mount>
    ).vm.$emit('confirm');
    await flushPromises();

    expect(api.unmergeDocument).toHaveBeenCalledWith(1);
    expect(wrapper.findAllComponents(MergedDocumentItem)).toHaveLength(0);
    // the deletion with the same id stays
    expect(wrapper.findAllComponents(DeletedDocumentItem)).toHaveLength(1);
    const notification = wrapper.find('.notification.is-success');
    expect(notification.find('a').attributes('href')).toBe('/routes/2001');
    expect(notification.text()).toContain('Route 1');
    expect(notification.text()).toContain('1 item left with the other document, changed since the merge.');
  });

  it('drops a next page asked before an undo: its offset counted the undone merge', async () => {
    let answerPage!: (value: unknown) => void;
    api.getDeletedDocuments
      .mockReturnValueOnce(answer({ total: 3, documents: [merge(1), outing(1)] }))
      .mockReturnValueOnce(new ApiData(new Promise((resolve) => (answerPage = resolve)) as never))
      .mockReturnValueOnce(answer({ total: 2, documents: [outing(2)] }));
    api.unmergeDocument.mockReturnValue(
      answer({ source_document_id: 2001, target_document_id: 3001, skipped: {}, missing_files: [] })
    );
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    await moreButton(wrapper)!.trigger('click');
    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();
    // the page asked at offset 2 is answered after the undo, one entry too far
    answerPage({ data: { total: 2, documents: [outing(3)] } });
    await flushPromises();

    expect(wrapper.findAllComponents(DeletedDocumentItem).map((item) => item.props('document').id)).toEqual([1]);
    await moreButton(wrapper)!.trigger('click');
    await flushPromises();

    expect(api.getDeletedDocuments).toHaveBeenLastCalledWith(1, 30, expect.any(Object));
    expect(wrapper.findAllComponents(DeletedDocumentItem).map((item) => item.props('document').id)).toEqual([1, 2]);
  });

  it('reloads the list once a merge with earlier merges is undone: the next one is listed', async () => {
    const chained = merge(1, {
      earlier_merges: [{ id: 7, document_id: 2007, title: 'Route 7', target_document_id: 2001 }],
    });
    api.getDeletedDocuments
      .mockReturnValueOnce(answer({ total: 1, documents: [chained] }))
      .mockReturnValueOnce(answer({ total: 1, documents: [merge(7)] }));
    api.unmergeDocument.mockReturnValue(
      answer({ source_document_id: 2001, target_document_id: 3001, skipped: {}, missing_files: [] })
    );
    const wrapper = mount(DeletedDocuments, { global: global() });
    await flushPromises();

    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();

    expect(api.getDeletedDocuments).toHaveBeenCalledTimes(2);
    expect(wrapper.findComponent(MergedDocumentItem).props('merge').id).toBe(7);
    expect(wrapper.find('.notification.is-success').text()).toContain('The 1 merge into it before is listed again.');
  });
});

describe('MergedDocumentItem', () => {
  it('shows the source, the target linked, what was moved, who merged and the days left', () => {
    const wrapper = mount(MergedDocumentItem, { props: { merge: merge(1) }, global: global() });

    const text = wrapper.text();
    expect(text).toContain('Route 1');
    expect(wrapper.find('a[href="/routes/3001"]').text()).toBe('Target 1');
    expect(text).toContain('links moved: 3 · favourites moved: 1');
    // the counts at 0 are not shown
    expect(text).not.toContain('routes of this main waypoint');
    expect(wrapper.findAll('.contributor').map((c) => c.text())).toEqual(['alice', 'bob']);
    expect(text).toContain('date:2026-11-12T10:00:00+00:00');
    expect(text).toMatch(/\d+ days? left to undo it/);
    expect(wrapper.find('.earlier-merges').exists()).toBe(false);
  });

  it('hints the chain of the merges into its source before, nearest first', () => {
    const wrapper = mount(MergedDocumentItem, {
      props: {
        merge: merge(1, {
          earlier_merges: [
            { id: 7, document_id: 2007, title: 'Route 7', target_document_id: 2001 },
            { id: 8, document_id: 2008, title: null, target_document_id: 2007 },
          ],
        }),
      },
      global: global(),
    });

    expect(wrapper.find('.earlier-merges').text()).toContain(
      'Merged into it before, to undo after this one: Route 7, #2008'
    );
  });
});

describe('DeletedDocumentItem', () => {
  it('shows the author, the key fields, who deleted it and the days left', () => {
    const wrapper = mount(DeletedDocumentItem, { props: { document: outing(1) }, global: global() });

    expect(wrapper.findAll('.contributor').map((a) => a.text())).toEqual(['alice', 'bob']);
    // a one-day outing: one date
    expect(wrapper.text().match(/date:2026-10-31/g)).toHaveLength(1);
    expect(wrapper.findAllComponents({ name: 'IconActivity' })).toHaveLength(1);
    expect(wrapper.text()).toMatch(/\d+ days? left to restore it/);
    // the document is gone: no link to it
    expect(wrapper.find('p.is-size-5 a').exists()).toBe(false);
  });

  it('translates the values of the common attributes in their context, and shows the others as they are', () => {
    const base = global();
    const wrapper = mount(DeletedDocumentItem, {
      props: {
        document: outing(1, {
          document_type: 'b',
          fields: { book_types: ['novel', 'topo'], author: 'Gaston Rébuffat' },
        }),
      },
      global: {
        ...base,
        config: {
          globalProperties: {
            ...(base.config.globalProperties as object),
            $gettext: (s: string, context?: string) => (context ? `${context}:${s}` : `?${s}`),
            $ngettext: fakeNgettext,
          } as never,
        },
      },
    });

    expect(wrapper.text()).toContain('book_types:novel, book_types:topo');
    expect(wrapper.text()).toContain('Gaston Rébuffat');
    expect(wrapper.text()).not.toContain('?Gaston');
  });

  it('links a deleted locale to its document, still there', () => {
    const wrapper = mount(DeletedDocumentItem, {
      props: { document: outing(1, { lang: 'fr', fields: {} }) },
      global: global(),
    });

    expect(wrapper.find('p.is-size-5 a').attributes('href')).toBe('/outings/1001');
    expect(wrapper.find('.tag.is-warning').exists()).toBe(true);
  });

  it('tells when the author deleted it', () => {
    const wrapper = mount(DeletedDocumentItem, {
      props: { document: outing(1, { deleted_by: user(3, 'alice') }) },
      global: global(),
    });

    expect(wrapper.text()).toContain('its author');
  });

  it('loads the details once, when first shown', async () => {
    api.getDeletedDocument.mockReturnValue(
      answer({
        ...outing(1),
        locales: [{ lang: 'fr', title: 'Sortie' }],
        last_edited_by: user(3, 'alice'),
        last_edited_at: '2026-11-02T10:00:00+00:00',
        versions: 2,
        contributors: [user(3, 'alice')],
        associations: [
          { document_id: 55, document_type: 'r', title: 'Couloir', exists: true },
          { document_id: 56, document_type: 'r', title: null, exists: false },
        ],
        topics: [{ lang: 'fr', topic_id: 777 }],
        merged_document_ids: [],
        rows: {},
      })
    );
    const wrapper = mount(DeletedDocumentItem, { props: { document: outing(1) }, global: global() });
    const details = wrapper.findAll('button').find((b) => b.text() === 'Details')!;

    await details.trigger('click');
    await flushPromises();

    expect(api.getDeletedDocument).toHaveBeenCalledWith(1);
    expect(wrapper.find('a[href="/routes/55"]').text()).toBe('Couloir');
    expect(wrapper.text()).toContain('deleted since: this link will not be restored');
    expect(wrapper.find('a[href$="/t/777"]').exists()).toBe(true);

    await details.trigger('click');
    await details.trigger('click');
    expect(api.getDeletedDocument).toHaveBeenCalledTimes(1);
  });
});

describe('AccountRemovals', () => {
  it('lists the open requests, and the done ones when asked', async () => {
    api.getAccountRemovals.mockReturnValue(answer({ total: 1, removals: [removal(1)], roles }));
    const wrapper = mount(AccountRemovals, { global: global(false) });
    await flushPromises();

    expect(wrapper.findAllComponents(AccountRemovalItem)).toHaveLength(1);
    expect(wrapper.emitted('count')).toEqual([[1]]);

    api.getAccountRemovals.mockReturnValue(answer({ total: 0, removals: [], roles }));
    await wrapper.findAll('.status-chips button')[1]!.trigger('click');
    await flushPromises();
    expect(api.getAccountRemovals).toHaveBeenLastCalledWith('done', 0, 30);
    expect(wrapper.text()).toContain('No request.');
  });
});

describe('AccountRemovalItem', () => {
  it('shows the buttons the API allows, and takes the request it answers', async () => {
    const validated = removal(1, {
      status: 'in_progress',
      forum_validated_by: { id: 9, name: 'Bob' },
      forum_validated_at: '2026-11-18T10:00:00+00:00',
      can: { validate: [], unvalidate: ['forum'], update: true, cancel: true },
    });
    api.validateAccountRemoval.mockReturnValue(answer(validated));
    const wrapper = mount(AccountRemovalItem, { props: { removal: removal(1) }, global: global(false) });

    const validate = wrapper.findAll('button').filter((b) => b.text() === 'Validate');
    expect(validate).toHaveLength(1);
    await validate[0]!.trigger('click');
    await flushPromises();

    expect(api.validateAccountRemoval).toHaveBeenCalledWith(1, 'forum');
    expect(wrapper.emitted('changed')).toEqual([[validated]]);
  });

  // the buttons of the rest of the site: their default size, and only the variants the CSS has (no is-outlined)
  it('has the buttons of the site', () => {
    const wrapper = mount(AccountRemovalItem, {
      props: {
        removal: removal(1, { can: { validate: ['forum'], unvalidate: ['topoguide'], update: true, cancel: true } }),
      },
      global: global(false),
    });

    const buttons = wrapper.findAll('button.button');
    expect(buttons.length).toBeGreaterThan(4);
    expect(buttons.filter((b) => b.classes('is-small') || b.classes('is-outlined'))).toEqual([]);
  });

  it('shows what the removal script did', async () => {
    const done = removal(2, {
      reason: 'spam',
      status: 'done',
      done_at: '2026-11-18T13:00:00+00:00',
      history: [
        {
          action: 'done',
          by: null,
          at: '2026-11-18T13:00:00+00:00',
          forum: 'deleted',
          topoguide: 'merged',
          documents: [1, 2],
        },
      ],
      can: { validate: [], unvalidate: [], update: false, cancel: false },
    });
    const wrapper = mount(AccountRemovalItem, { props: { removal: done }, global: global(false) });

    expect(wrapper.find('.has-addons input').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Cancel the request');
    await wrapper.find('.buttons button').trigger('click');
    expect(wrapper.text()).toContain('the removal script');
    expect(wrapper.text()).toContain('2 documents deleted');
  });
});

describe('RemoveAccountWindow', () => {
  const ModalCard = {
    setup(_: unknown, { expose }: { expose: (exposed: object) => void }) {
      expose({ show: vi.fn(), hide: vi.fn() });
    },
    template: '<div><slot name="title" /><slot /><slot name="footer" /></div>',
  };

  it('asks for the account on the moderation page, and tells the list once created', async () => {
    api.requestAccountRemoval.mockReturnValue(answer(removal(5)));
    const options = global(false);
    const wrapper = mount(RemoveAccountWindow, {
      global: { ...options, stubs: { ...options.stubs, ModalCard } },
    });
    const submit = () => wrapper.findAll('button').find((b) => b.text() === 'Request the removal')!;

    expect(wrapper.text()).toContain('Remove an account');
    expect(submit().attributes('disabled')).toBeDefined();

    wrapper.findComponent(InputDocumentStub).vm.$emit('update:modelValue', { document_id: 301 });
    await wrapper.vm.$nextTick();
    await submit().trigger('click');
    await flushPromises();

    expect(api.requestAccountRemoval).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 301, reason: 'anonymization' })
    );
    expect(wrapper.emitted('created')).toHaveLength(1);
  });
});

const orphan = (id: number, extra: Partial<OrphanImage> = {}): OrphanImage => ({
  document_id: 2000 + id,
  filename: `1700000000_${id}.jpg`,
  image_type: 'collaborative',
  title: 'Image ' + id,
  created_at: '2026-11-01T10:00:00+00:00',
  author: user(3, 'alice'),
  last_unlink: null,
  ...extra,
});

describe('OrphanImages', () => {
  const deleteButtons = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('.orphan-image button');

  it('lists the orphan images with their type, uploader and last link removed', async () => {
    api.getOrphanImages.mockReturnValue(
      answer({
        total: 3,
        images: [
          orphan(1, { image_type: 'personal' }),
          orphan(2, {
            last_unlink: {
              document_id: 12,
              document_type: 'r',
              title: 'Inizio del tratto più aperto',
              title_prefix: 'Pizzo Badile',
              by: user(9, 'bob'),
              at: '2026-11-02',
            },
          }),
          orphan(3, { last_unlink: { document_id: 13, document_type: 'w', by: null, at: '2026-11-02' } }),
        ],
      })
    );
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();

    expect(api.getOrphanImages).toHaveBeenCalledWith(0, 30, '');
    const cards = wrapper.findAll('.orphan-image');
    expect(cards).toHaveLength(3);
    expect(cards[0]!.find('.tag').text()).toBe('personal');
    expect(cards[0]!.text()).toContain('alice');
    expect(cards[1]!.text()).toContain('Unlinked from');
    // the full title of a route: after its main waypoint
    expect(cards[1]!.text()).toContain('Pizzo Badile : Inizio del tratto più aperto');
    expect(cards[1]!.text()).toContain('bob');
    // no title (older API): the id
    expect(cards[2]!.text()).toContain('#13');
    expect(wrapper.text()).toContain('Found: 3');
  });

  it('filters by image type, from the first page', async () => {
    api.getOrphanImages.mockReturnValue(answer({ total: 0, images: [] }));
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();
    expect(wrapper.text()).toContain('No orphan image.');

    await wrapper.find('select').setValue('collaborative');
    await flushPromises();

    expect(api.getOrphanImages).toHaveBeenLastCalledWith(0, 30, 'collaborative');
  });

  it('deletes an image on a second click, and drops it from the list', async () => {
    api.getOrphanImages.mockReturnValue(answer({ total: 2, images: [orphan(1), orphan(2)] }));
    api.deleteDocument.mockReturnValue(answer({}));
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();

    await deleteButtons(wrapper)[0]!.trigger('click');
    expect(api.deleteDocument).not.toHaveBeenCalled();
    expect(deleteButtons(wrapper)[0]!.text()).toBe('Confirm the deletion');

    await deleteButtons(wrapper)[0]!.trigger('click');
    await flushPromises();

    expect(api.deleteDocument).toHaveBeenCalledWith(2001);
    expect(wrapper.findAll('.orphan-image')).toHaveLength(1);
    expect(wrapper.text()).toContain('Found: 1');
  });

  it('shows the documents showing an image in their texts, and does not delete it', async () => {
    const embeddedIn = [
      { document_id: 1063876, document_type: 'c', title: 'Nidification', langs: ['fr', 'it'] },
      { document_id: 57, document_type: 'r', title: 'Face nord', title_prefix: 'Mont Blanc', langs: ['fr'] },
    ];
    api.getOrphanImages.mockReturnValue(
      answer({ total: 2, images: [orphan(1, { embedded_in: embeddedIn }), orphan(2)] })
    );
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();

    const cards = wrapper.findAll('.orphan-image');
    expect(cards[0]!.text()).toContain('Shown in the text of:');
    expect(cards[0]!.find('.embedded-in a').attributes('href')).toBe('/articles/1063876/fr');
    expect(cards[0]!.findAll('.embedded-in .tag').map((tag) => tag.text())).toEqual(['fr', 'it', 'fr']);
    expect(cards[0]!.findAll('.embedded-in')[1]!.text()).toContain('Mont Blanc : Face nord');
    expect(deleteButtons(wrapper)[0]!.attributes('disabled')).toBeDefined();
    expect(cards[1]!.text()).not.toContain('Shown in the text of:');
    expect(deleteButtons(wrapper)[1]!.attributes('disabled')).toBeUndefined();
  });

  it('shows the documents linking to an image in their texts, and does not delete it', async () => {
    const linkedFrom = [{ document_id: 37, document_type: 'w', title: 'Refuge', langs: ['de'] }];
    api.getOrphanImages.mockReturnValue(answer({ total: 1, images: [orphan(1, { linked_from: linkedFrom })] }));
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();

    const card = wrapper.find('.orphan-image');
    expect(card.text()).toContain('Linked from the text of:');
    expect(card.text()).not.toContain('Shown in the text of:');
    expect(card.find('.embedded-in a').attributes('href')).toBe('/waypoints/37/de');
    expect(deleteButtons(wrapper)[0]!.attributes('disabled')).toBeDefined();
    expect(deleteButtons(wrapper)[0]!.attributes('title')).toBe(
      'Shown in or linked from the text of a document: link it instead'
    );
  });

  it('arms one button at a time, and tells when a deletion fails', async () => {
    api.getOrphanImages.mockReturnValue(answer({ total: 2, images: [orphan(1), orphan(2)] }));
    api.deleteDocument.mockReturnValue(new ApiData(Promise.reject(new Error('403'))));
    const wrapper = mount(OrphanImages, { global: global() });
    await flushPromises();

    await deleteButtons(wrapper)[0]!.trigger('click');
    await deleteButtons(wrapper)[1]!.trigger('click');
    expect(api.deleteDocument).not.toHaveBeenCalled();
    expect(deleteButtons(wrapper)[0]!.text()).toBe('Delete');

    await deleteButtons(wrapper)[1]!.trigger('click');
    await flushPromises();

    expect(api.deleteDocument).toHaveBeenCalledWith(2002);
    expect(wrapper.findAll('.orphan-image')).toHaveLength(2);
    expect(wrapper.find('.notification.is-danger').text()).toContain('#2002');
  });
});

describe('DeletedDocumentItem with images', () => {
  it('tells how many images were deleted with the document', () => {
    const wrapper = mount(DeletedDocumentItem, {
      props: { document: outing(1, { deleted_images: 3 }) },
      global: global(),
    });
    expect(wrapper.find('.tag.is-info').text()).toBe('3 images deleted with it');
    expect(wrapper.text()).toContain('The 3 images deleted with it are restored too.');
  });
});

const broken = (imageId: number, extra: Partial<BrokenEmbed> = {}): BrokenEmbed => ({
  document_id: 1063876,
  document_type: 'c',
  title: 'Nidification',
  langs: ['fr'],
  image_id: imageId,
  reason: 'missing',
  image_document_type: null,
  deleted: null,
  ...extra,
});

const deletedWith = (documentId: number, documentType: string) => ({
  entry_id: 55,
  document_id: documentId,
  document_type: documentType,
  deleted_at: '2026-11-20T10:00:00+00:00',
  expires_at: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
  by: user(9, 'bob'),
});

describe('BrokenEmbeds', () => {
  it('lists the broken images with their reason, who deleted them and the days left', async () => {
    api.getBrokenEmbeds.mockReturnValue(
      answer({
        total: 4,
        embeds: [
          broken(1854248, { reason: 'deleted', deleted: deletedWith(1854248, 'i') }),
          broken(9999999),
          broken(37, { reason: 'not_image', image_document_type: 'w', image_document_title: 'Refuge' }),
          broken(1063876, { reason: 'not_image', image_document_type: 'c' }),
        ],
      })
    );
    const wrapper = mount(BrokenEmbeds, { global: global() });
    await flushPromises();

    expect(api.getBrokenEmbeds).toHaveBeenCalledWith(0, 30);
    const rows = wrapper.findAll('.broken-embed');
    expect(rows).toHaveLength(4);
    expect(rows[0]!.find('a').attributes('href')).toBe('/articles/1063876/fr');
    expect(rows[0]!.text()).toContain('[img=1854248]');
    expect(rows[0]!.text()).toContain('Deleted image');
    expect(rows[0]!.text()).toContain('bob');
    expect(rows[0]!.text()).toContain('3 days left to restore it');
    expect(rows[0]!.find('button.is-primary').exists()).toBe(true);
    expect(rows[1]!.text()).toContain('No such image');
    expect(rows[1]!.find('button').exists()).toBe(false);
    expect(rows[2]!.text()).toContain('Not an image');
    expect(rows[2]!.text()).toContain('it is the id of:');
    expect(rows[2]!.findAll('a')[1]!.text()).toBe('waypoint #37');
    expect(rows[2]!.text()).toContain('« Refuge »');
    expect(rows[2]!.findAll('a')[1]!.attributes('href')).toBe('/waypoints/37');
    expect(rows[3]!.text()).toContain('it is the id of this document itself');
    // one colour per reason
    expect(rows.map((row) => row.find('.tag.ml-2').classes())).toEqual([
      ['tag', 'ml-2', 'is-danger', 'is-light'],
      ['tag', 'ml-2', 'is-danger', 'is-light'],
      ['tag', 'ml-2', 'is-warning', 'is-light'],
      ['tag', 'ml-2', 'is-warning', 'is-light'],
    ]);
    expect(wrapper.text()).toContain('Found: 4');
  });

  it('says when no image is broken', async () => {
    api.getBrokenEmbeds.mockReturnValue(answer({ total: 0, embeds: [] }));
    const wrapper = mount(BrokenEmbeds, { global: global() });
    await flushPromises();

    expect(wrapper.text()).toContain('No broken image.');
  });

  it('restores the document an image was deleted with, then reloads', async () => {
    api.getBrokenEmbeds.mockReturnValueOnce(
      answer({ total: 1, embeds: [broken(24, { reason: 'deleted', deleted: deletedWith(1001, 'o') })] })
    );
    api.getBrokenEmbeds.mockReturnValueOnce(answer({ total: 0, embeds: [] }));
    api.restoreDeletedDocument.mockReturnValue(
      answer({ document_id: 1001, lang: null, skipped: {}, missing_files: [] })
    );
    const wrapper = mount(BrokenEmbeds, { global: global() });
    await flushPromises();

    expect(wrapper.find('.broken-embed').text()).toContain('with');
    await wrapper.find('.broken-embed button').trigger('click');
    expect(wrapper.find('.confirmation').text()).toContain('both come back');
    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();

    expect(api.restoreDeletedDocument).toHaveBeenCalledWith(55);
    expect(api.getBrokenEmbeds).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.notification.is-success a').attributes('href')).toBe('/outings/1001');
    expect(wrapper.text()).toContain('No broken image.');
  });
});

const brokenLink = (targetId: number, extra: Partial<BrokenLink> = {}): BrokenLink => ({
  document_id: 37,
  document_type: 'w',
  title: 'Refuge',
  langs: ['fr', 'it'],
  target_id: targetId,
  target_type: 'routes',
  is_url: false,
  reason: 'missing',
  target_document_type: null,
  target_document_title: null,
  deleted: null,
  ...extra,
});

describe('BrokenLinks', () => {
  it('lists the broken links with their reason, the document of the id and how to write it', async () => {
    api.getBrokenLinks.mockReturnValue(
      answer({
        total: 5,
        links: [
          brokenLink(56, { target_type: 'waypoints', reason: 'deleted', deleted: deletedWith(56, 'w') }),
          brokenLink(9999999),
          brokenLink(38, { reason: 'wrong_type', target_document_type: 'w', target_document_title: 'Aiguille' }),
          brokenLink(39, {
            document_type: 'r',
            title: 'Face nord',
            title_prefix: 'Mont Blanc',
            target_type: 'route',
            reason: 'unknown_type',
            target_document_type: 'r',
            target_document_title: 'Arête',
            target_document_title_prefix: 'Ben Nevis',
          }),
          brokenLink(40, { is_url: true, target_type: 'outings' }),
        ],
      })
    );
    const wrapper = mount(BrokenLinks, { global: global() });
    await flushPromises();

    expect(api.getBrokenLinks).toHaveBeenCalledWith(0, 30);
    const rows = wrapper.findAll('.broken-link');
    expect(rows).toHaveLength(5);
    expect(rows[0]!.find('a').attributes('href')).toBe('/waypoints/37/fr');
    expect(rows[0]!.text()).toContain('[[waypoints/56|…]]');
    expect(rows[0]!.text()).toContain('Deleted document');
    expect(rows[0]!.text()).toContain('3 days left to restore it');
    expect(rows[0]!.find('button.is-primary').exists()).toBe(true);
    expect(rows[1]!.text()).toContain('No such document');
    expect(rows[1]!.text()).not.toContain('To write instead');
    expect(rows[1]!.find('button').exists()).toBe(false);
    expect(rows[2]!.text()).toContain('Wrong type');
    expect(rows[2]!.findAll('a')[1]!.text()).toBe('waypoint #38');
    expect(rows[2]!.findAll('a')[1]!.attributes('href')).toBe('/waypoints/38');
    expect(rows[2]!.text()).toContain('« Aiguille »');
    expect(rows[2]!.text()).toContain('To write instead: [[waypoints/38|…]]');
    // a route: the title of its main waypoint before its title
    expect(rows[3]!.find('a').text()).toBe('Mont Blanc : Face nord');
    expect(rows[3]!.text()).toContain('[[route/39|…]]');
    expect(rows[3]!.text()).toContain('Unknown type');
    expect(rows[3]!.text()).toContain('« Ben Nevis : Arête »');
    expect(rows[3]!.text()).toContain('To write instead: [[routes/39|…]]');
    expect(rows[4]!.text()).toContain('camptocamp.org/outings/40');
    // one colour per reason
    expect(rows.map((row) => row.find('.tag.ml-2').classes())).toEqual([
      ['tag', 'ml-2', 'is-danger', 'is-light'],
      ['tag', 'ml-2', 'is-danger', 'is-light'],
      ['tag', 'ml-2', 'is-warning', 'is-light'],
      ['tag', 'ml-2', 'is-warning', 'is-light'],
      ['tag', 'ml-2', 'is-danger', 'is-light'],
    ]);
    expect(wrapper.text()).toContain('Found: 5');
  });

  it('says when no link is broken', async () => {
    api.getBrokenLinks.mockReturnValue(answer({ total: 0, links: [] }));
    const wrapper = mount(BrokenLinks, { global: global() });
    await flushPromises();

    expect(wrapper.text()).toContain('No broken link.');
  });

  it('restores a deleted document, and takes its links out of the list without loading it again', async () => {
    api.getBrokenLinks.mockReturnValueOnce(
      answer({
        total: 4,
        links: [
          brokenLink(56, { target_type: 'waypoints', reason: 'deleted', deleted: deletedWith(56, 'w') }),
          // written as an address of the site: a summit is a waypoint
          brokenLink(56, { target_type: 'summits', is_url: true, reason: 'deleted', deleted: deletedWith(56, 'w') }),
          // a document deleted with it: back too
          brokenLink(57, { target_type: 'images', reason: 'deleted', deleted: deletedWith(56, 'w') }),
          brokenLink(9999999),
        ],
      })
    );
    api.getBrokenLinks.mockReturnValueOnce(answer({ total: 1, links: [] }));
    api.restoreDeletedDocument.mockReturnValue(answer({ document_id: 56, lang: null, skipped: {}, missing_files: [] }));
    const wrapper = mount(BrokenLinks, { global: global() });
    await flushPromises();

    await wrapper.find('.broken-link button').trigger('click');
    expect(wrapper.find('.confirmation').text()).toContain('comes back with its history');
    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();

    expect(api.restoreDeletedDocument).toHaveBeenCalledWith(55);
    // the count only
    expect(api.getBrokenLinks.mock.calls).toEqual([
      [0, 30],
      [0, 1],
    ]);
    expect(wrapper.find('.notification.is-success a').attributes('href')).toBe('/waypoints/56');
    const rows = wrapper.findAll('.broken-link');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain('[[routes/9999999|…]]');
    expect(wrapper.text()).toContain('Found: 1');
  });

  it('shows a link of another type than the document restored as wrong', async () => {
    api.getBrokenLinks.mockReturnValueOnce(
      answer({
        total: 2,
        links: [
          brokenLink(56, { reason: 'deleted', deleted: deletedWith(56, 'w') }),
          brokenLink(56, { target_type: 'peaks', reason: 'deleted', deleted: deletedWith(56, 'w') }),
        ],
      })
    );
    api.getBrokenLinks.mockReturnValueOnce(answer({ total: 2, links: [] }));
    api.restoreDeletedDocument.mockReturnValue(answer({ document_id: 56, lang: null, skipped: {}, missing_files: [] }));
    const wrapper = mount(BrokenLinks, { global: global() });
    await flushPromises();

    await wrapper.find('.broken-link button').trigger('click');
    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();

    const rows = wrapper.findAll('.broken-link');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('Wrong type');
    expect(rows[0]!.text()).toContain('To write instead: [[waypoints/56|…]]');
    expect(rows[1]!.text()).toContain('Unknown type');
    expect(wrapper.find('.broken-link button').exists()).toBe(false);
  });

  it('asks again for a page asked before a restore took rows out of the list', async () => {
    const first = Array.from({ length: 30 }, (_, i) => brokenLink(100 + i));
    first[0] = brokenLink(56, { target_type: 'waypoints', reason: 'deleted', deleted: deletedWith(56, 'w') });
    api.getBrokenLinks.mockReturnValueOnce(answer({ total: 40, links: first }));
    let more: (value: unknown) => void = () => undefined;
    api.getBrokenLinks.mockReturnValueOnce(new ApiData(new Promise((resolve) => (more = resolve)) as never));
    api.getBrokenLinks.mockReturnValue(answer({ total: 39, links: [] }));
    api.restoreDeletedDocument.mockReturnValue(answer({ document_id: 56, lang: null, skipped: {}, missing_files: [] }));
    const wrapper = mount(BrokenLinks, { global: global() });
    await flushPromises();

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'More')!
      .trigger('click');
    await wrapper.find('.broken-link button.is-primary').trigger('click');
    await (wrapper.findComponent('.confirmation') as ReturnType<typeof mount>).vm.$emit('confirm');
    await flushPromises();
    more({ data: { total: 40, links: [brokenLink(8888888)] } });
    await flushPromises();

    expect(api.getBrokenLinks.mock.calls).toContainEqual([29, 30]);
    expect(wrapper.text()).not.toContain('8888888');
  });
});

const externalLink = (url: string, extra: Partial<ExternalLink> = {}): ExternalLink => ({
  url,
  host: new URL(url).hostname,
  host_review: null,
  status: 'dead',
  http_status: null,
  error: 'dns',
  final_url: null,
  first_title: null,
  last_title: null,
  failures: 3,
  first_failure_at: '2026-11-01T10:00:00+00:00',
  last_ok_at: null,
  last_checked_at: '2026-11-27T10:00:00+00:00',
  next_check_at: '2027-02-25T10:00:00+00:00',
  review: null,
  reviewed_at: null,
  documents_count: 1,
  documents: [{ document_id: 37, document_type: 'w', title: 'Refuge', title_prefix: null, langs: ['fr'] }],
  ...extra,
});

const COUNTS = {
  gone: 0,
  dead: 2,
  failing: 0,
  parked: 1,
  suspect: 1,
  offsite: 0,
  moved: 4,
  blocked: 0,
  ok: 9,
  unchecked: 0,
};

// the reason shown for a link with these fields
const detailOf = (extra: Partial<ExternalLink>) => {
  api.getExternalLinks.mockReturnValueOnce(
    answer({ total: 1, counts: {}, links: [externalLink('http://x.example/', extra)] })
  );
  const wrapper = mount(ExternalLinks, { global: global() });
  return flushPromises().then(() => wrapper.find('.external-link-item .has-text-grey').text());
};

describe('ExternalLinks', () => {
  beforeEach(() => {
    api.getExternalLinks.mockReset();
    api.reviewExternalLink.mockReset();
    api.reviewExternalHost.mockReset();
    api.recheckExternalLink.mockReset();
    api.replaceExternalLink.mockReset();
  });

  it('searches the address of a link marked on a document page, every status', async () => {
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    await router.push({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://dead.example/a' },
    });
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    expect(api.getExternalLinks).toHaveBeenCalledWith(0, 30, {
      statuses: [...EXTERNAL_LINK_FILTERS],
      host: undefined,
      reviewed: false,
      q: 'http://dead.example/a',
      hand: false,
      newLinks: false,
      archived: false,
      videos: false,
    });
    expect((wrapper.find('input.link-search').element as HTMLInputElement).value).toBe('http://dead.example/a');
  });

  it('opens the links to check by hand for a link marked so on a document page', async () => {
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    await router.push({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://gallica.example/1', view: 'hand' },
    });
    mount(ExternalLinks, { global: global() });
    await flushPromises();

    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({ q: 'http://gallica.example/1', hand: true });
  });

  it('follows the address when it changes while the list is shown', async () => {
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    await router.push({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://gallica.example/1', view: 'hand' },
    });
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    // "Other sites" again: the default list, no search
    await router.push({ name: 'moderation', params: { tab: 'broken-links' }, query: { kind: 'external' } });
    await flushPromises();
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({
      statuses: ['gone', 'dead', 'failing', 'parked', 'suspect', 'offsite'],
      q: undefined,
      hand: false,
    });
    expect((wrapper.find('input.link-search').element as HTMLInputElement).value).toBe('');

    // another mark: its address
    await router.push({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://dead.example/a' },
    });
    await flushPromises();
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({
      statuses: [...EXTERNAL_LINK_FILTERS],
      q: 'http://dead.example/a',
      hand: false,
    });
  });

  it('lists the links by site, with their status, why, titles and documents', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 4,
        counts: COUNTS,
        links: [
          externalLink('http://dead.example/a'),
          externalLink('http://dead.example/b', {
            status: 'failing',
            error: 'home',
            final_url: 'http://dead.example/',
          }),
          externalLink('http://parked.example/', { status: 'parked', error: null, http_status: 200, failures: 0 }),
          externalLink('http://blog.example/', {
            status: 'suspect',
            error: null,
            http_status: 200,
            failures: 0,
            first_title: 'Topo du Vercors',
            last_title: 'Best casino',
            host_review: 'trusted',
            documents_count: 25,
            documents: [
              {
                document_id: 39,
                document_type: 'r',
                title: 'Face nord',
                title_prefix: 'Mont Blanc',
                langs: ['de', 'fr'],
              },
            ],
          }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    expect(api.getExternalLinks).toHaveBeenCalledWith(0, 30, {
      statuses: ['gone', 'dead', 'failing', 'parked', 'suspect', 'offsite'],
      host: undefined,
      reviewed: false,
      q: undefined,
      hand: false,
      newLinks: false,
      archived: false,
      videos: false,
    });
    const hosts = wrapper.findAll('.external-host');
    expect(hosts.map((host) => host.find('h3').text())).toEqual([
      'dead.example',
      'parked.example',
      'blog.example Trusted site',
    ]);
    expect(hosts[2]!.find('.host-trust').text()).toBe('Do not trust this site');
    const items = wrapper.findAll('.external-link-item');
    expect(items).toHaveLength(4);
    expect(items[0]!.text()).toContain('Dead');
    expect(items[0]!.text()).toContain('No such domain');
    expect(items[0]!.text()).toContain('3 failures since');
    expect(items[0]!.find('.url a').attributes()).toMatchObject({
      href: 'http://dead.example/a',
      rel: 'noopener noreferrer nofollow',
    });
    expect(items[0]!.find('.documents a').attributes('href')).toBe('/waypoints/37/fr');
    expect(items[1]!.text()).toContain('Sent to the home page');
    expect(await detailOf({ error: 'closed' })).toBe('Site closed by its host');
    expect(await detailOf({ error: 'login', http_status: 401 })).toBe('Password required');
    expect(await detailOf({ error: 'local_file' })).toBe('A file of a computer, not a web page');
    expect(await detailOf({ error: 'malformed' })).toBe('Malformed address');
    expect(await detailOf({ status: 'suspect', error: 'title_changed' })).toBe('Title changed completely');
    expect(await detailOf({ status: 'suspect', error: 'spam_title' })).toBe('Spam word in the title');
    expect(items[1]!.text()).toContain('→ http://dead.example/');
    expect(items[2]!.text()).toContain('Domain for sale');
    expect(items[3]!.text().replace(/\s+/g, ' ')).toContain(
      'Title at the first check: « Topo du Vercors » Title now: « Best casino »'
    );
    // a route: the title of its main waypoint before its title; the documents not shown are counted
    expect(items[3]!.find('.documents a').text()).toBe('Mont Blanc : Face nord');
    expect(items[3]!.text()).toContain('and 24 others');
    // the counts of the filters, the default ones selected
    const filters = wrapper.findAll('.status-filter');
    expect(filters.map((f) => f.text().replace(/\s+/g, ' '))).toContain('Moved 4');
    expect(
      filters.filter((f) => f.attributes('aria-pressed') === 'true').map((f) => f.text().replace(/\s+/g, ' '))
    ).toEqual([
      'Not the right page (by hand) 0',
      'Dead 2',
      'Failing 0',
      'Domain for sale 1',
      'Suspect page 1',
      'Redirected to another site 0',
    ]);
    expect(wrapper.text()).toContain('Found: 4');
  });

  it('filters by status, site and review', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    await wrapper.findAll('.status-filter')[6]!.trigger('click');
    expect(api.getExternalLinks).toHaveBeenLastCalledWith(0, 30, {
      statuses: ['gone', 'dead', 'failing', 'parked', 'suspect', 'offsite', 'moved'],
      host: undefined,
      reviewed: false,
      q: undefined,
      hand: false,
      newLinks: false,
      archived: false,
      videos: false,
    });
    await flushPromises();
    await wrapper.find('.host-name').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].host).toBe('dead.example');
    await flushPromises();
    await wrapper.find('.view-reviewed').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].reviewed).toBe(true);
    await flushPromises();
    await wrapper.find('.host-clear').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].host).toBeUndefined();
    await flushPromises();
    // a search in the addresses, sent when submitted
    await wrapper.find('.link-search').setValue(' bpt6k ');
    expect(api.getExternalLinks).toHaveBeenCalledTimes(5);
    await wrapper.find('form[role="search"]').trigger('submit');
    expect(api.getExternalLinks.mock.lastCall![2].q).toBe('bpt6k');
  });

  it('shows a link of the address field of a document as its website, not a language', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        links: [
          externalLink('http://refuge.example/', {
            documents: [
              { document_id: 37, document_type: 'w', title: 'Refuge', title_prefix: null, langs: [], fields: ['url'] },
            ],
          }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const doc = wrapper.find('.documents li');
    expect(doc.find('.field-tag').text()).toBe('Website');
    expect(doc.findAll('.tag.is-light:not(.field-tag)')).toHaveLength(0);
  });

  it('shows how the texts write a link: its labels, an image, the address alone', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        links: [
          externalLink('https://topo.example/', {
            documents: [
              {
                document_id: 37,
                document_type: 'r',
                title: 'Voie',
                title_prefix: null,
                langs: ['fr', 'it'],
                labels: ['', 'le topo'],
                bare: true,
              },
              { document_id: 38, document_type: 'r', title: 'Autre', title_prefix: null, langs: ['fr'] },
            ],
          }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const [doc, older] = wrapper.findAll('.documents li');
    expect(doc!.findAll('.link-label').map((label) => label.text())).toEqual(['«\u00a0le topo\u00a0»']);
    expect(doc!.find('.image-tag').text()).toBe('Image');
    expect(doc!.find('.bare-tag').text()).toBe('Bare address');
    // an older API: nothing said
    expect(older!.find('.link-label').exists()).toBe(false);
    expect(older!.find('.bare-tag').exists()).toBe(false);
  });

  it('tags the labels of a new link that are the address of another site', async () => {
    const doc = {
      document_id: 37,
      document_type: 'r',
      title: 'Voie',
      title_prefix: null,
      langs: ['fr'],
      labels: ['le topo', 'trusted.org'],
      other_site_labels: ['trusted.org'],
    };
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 2,
        counts: COUNTS,
        links: [
          externalLink('http://spam.example/', { new: true, documents: [doc] }),
          // not a new link: not tagged
          externalLink('http://old.example/', { new: false, documents: [{ ...doc, document_id: 38 }] }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const [fresh, old] = wrapper.findAll('.documents li');
    const tags = fresh!.findAll('.other-site-tag');
    expect(tags.map((tag) => tag.text())).toEqual(['Label of another site']);
    // right after the label it is about
    expect(tags[0]!.element.previousElementSibling!.textContent).toBe('«\u00a0trusted.org\u00a0»');
    expect(old!.find('.other-site-tag').exists()).toBe(false);
  });

  it('lists the new links, when and by whom they were added, and drops one once reviewed', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        new_links: 1,
        links: [
          externalLink('http://shop.example/topo', {
            status: 'ok',
            error: null,
            http_status: 200,
            failures: 0,
            documents: [
              {
                document_id: 37,
                document_type: 'w',
                title: 'Refuge',
                title_prefix: null,
                langs: ['fr'],
                added_at: '2026-12-03T10:00:00+00:00',
                added_by: { user_id: 5, name: 'Paul', forum_username: 'paul' },
              },
            ],
          }),
        ],
      })
    );
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://shop.example/topo', review: 'genuine' }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.view-new').text().replace(/\s+/g, ' ')).toBe('New links 1');

    await wrapper.find('.view-new').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({ newLinks: true, hand: false });
    await flushPromises();
    // no status filters meanwhile, whatever their status
    expect(wrapper.findAll('.status-filter')).toHaveLength(0);
    const added = wrapper.find('.documents .added').text().replace(/\s+/g, ' ');
    expect(added).toContain('added date:2026-12-03T10:00:00+00:00');
    expect(wrapper.find('.documents .added .contributor').text()).toBe('Paul');

    // reviewed: off the list
    await wrapper.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(api.reviewExternalLink).toHaveBeenCalledWith('http://shop.example/topo', 'genuine');
    expect(wrapper.findAll('.external-link-item')).toHaveLength(0);

    // the two special lists exclude each other
    await wrapper.find('.view-hand').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({ newLinks: false, hand: true });
  });

  it('lists the links to check by hand of the sites the checker cannot read', async () => {
    const gallica = (url: string, extra: Partial<ExternalLink> = {}) =>
      externalLink(url, {
        status: 'unchecked',
        error: null,
        http_status: 403,
        failures: 0,
        host_uncheckable: true,
        hand_check_due: true,
        ...extra,
      });
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 2,
        counts: COUNTS,
        hand_checks: 2,
        links: [
          gallica('http://gallica.example/1'),
          gallica('http://gallica.example/2', {
            review: 'genuine',
            reviewed_at: '2025-10-01T10:00:00+00:00',
            reviewed_by: { user_id: 3, name: 'Marie', forum_username: 'marie' },
          }),
        ],
      })
    );
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://gallica.example/1', review: 'gone' }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.view-hand').text().replace(/\s+/g, ' ')).toBe('To check by hand 2');

    await wrapper.find('.view-hand').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].hand).toBe(true);
    await flushPromises();
    // no status filters meanwhile
    expect(wrapper.findAll('.status-filter')).toHaveLength(0);
    // the case said plainly, trusted or not
    const notice = wrapper.find('.host-uncheckable').text();
    expect(notice).toContain('This site cannot be checked automatically');
    expect(notice).toContain('The site is not trusted');
    const items = wrapper.findAll('.external-link-item');
    expect(items[0]!.find('.reviewed-by').text()).toBe('Never checked by hand');
    expect(items[1]!.find('.reviewed-by').text()).toContain('Marie');
    expect(items[1]!.find('.reviewed-by').text()).toContain('to check again');
    // checked a year ago: confirmed again, or undone
    expect(items[1]!.find('.review-genuine').exists()).toBe(true);
    expect(items[1]!.find('.review-undo').exists()).toBe(true);

    await items[0]!.find('.review-gone').trigger('click');
    await flushPromises();
    expect(api.reviewExternalLink).toHaveBeenCalledWith('http://gallica.example/1', 'gone');
    // it leaves the links to check by hand
    expect(api.getExternalLinks).toHaveBeenCalledTimes(3);
  });

  it('lists the links of the videos, what their site says of each', async () => {
    const video = (url: string, status: string, extra: Partial<ExternalLink['video']> = {}) =>
      externalLink(url, {
        status: 'ok',
        error: null,
        http_status: 200,
        failures: 0,
        video: { provider: 'youtube', video_id: url.slice(-11), status, checked_at: null, ...extra },
      });
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 3,
        counts: COUNTS,
        videos_not_playable: 1,
        links: [
          video('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'gone'),
          video('https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'ok', {
            title: 'Big Buck Bunny',
            author_name: 'Blender',
          }),
          video('https://www.youtube.com/watch?v=aaaaaaaaaaa', 'unchecked'),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.view-videos').text().replace(/\s+/g, ' ')).toBe('Videos 1');

    await wrapper.find('.view-videos').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].videos).toBe(true);
    await flushPromises();
    expect(wrapper.findAll('.status-filter')).toHaveLength(0);
    const items = wrapper.findAll('.external-link-item');
    expect(items.map((item) => item.find('.video-tag').text())).toEqual([
      'video removed',
      'video plays',
      'video not checked yet',
    ]);
    expect(items[0]!.find('.video-tag').classes()).toContain('is-danger');
    expect(items[1]!.find('.video-credit').text().replace(/\s+/g, ' ')).toBe('Big Buck Bunny · Blender');
    expect(items[0]!.find('.video-credit').exists()).toBe(false);
    // what the video checker says only: not the link checker's status, nor its page title
    expect(items.every((item) => !item.find('.link-status-tag').exists())).toBe(true);
    expect(items.map((item) => item.find('.video-checked').text())).toEqual([
      'Not checked yet',
      'Not checked yet',
      'Not checked yet',
    ]);
  });

  it('dates a video from the video checker, a link from the link checker', async () => {
    const link = externalLink('https://vimeo.com/10042498', {
      status: 'unchecked',
      last_checked_at: null,
      last_title: 'Vimeo page',
      video: {
        provider: 'vimeo',
        video_id: '10042498',
        status: 'ok',
        checked_at: new Date(Date.now() - 27 * 60 * 1000).toISOString(),
      },
    });
    api.getExternalLinks.mockReturnValue(answer({ total: 1, counts: COUNTS, videos_not_playable: 0, links: [link] }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    // the other lists: the link checker's status
    expect(wrapper.find('.link-status-tag').exists()).toBe(true);

    await wrapper.find('.view-videos').trigger('click');
    await flushPromises();
    const item = wrapper.find('.external-link-item');
    expect(item.find('.link-status-tag').exists()).toBe(false);
    expect(item.find('.video-checked').text()).toMatch(/^Checked /);
    expect(item.text()).not.toContain('Vimeo page');

    // "Check again": said, without the link checker's date
    api.recheckExternalLink.mockReturnValue(answer({ url: link.url, next_check_at: null }));
    await item.find('.recheck').trigger('click');
    await flushPromises();
    const checked = wrapper.find('.external-link-item .video-checked').text();
    expect(checked).toContain('to be checked again at the next run');
    expect(checked).toMatch(/^Checked /);
  });

  it('keeps a reviewed link in the videos, whatever its site says', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        videos_not_playable: 0,
        // a video written in a field: no video said
        links: [externalLink('https://youtu.be/dQw4w9WgXcQ', { video: null })],
      })
    );
    api.reviewExternalLink.mockReturnValue(
      new ApiData(Promise.resolve({ data: { url: 'https://youtu.be/dQw4w9WgXcQ', review: 'genuine' } }) as never)
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.view-videos').trigger('click');
    await flushPromises();
    await wrapper.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(wrapper.find('.external-link-item').text()).toContain('Reviewed genuine');
  });

  it('says a trusted site that cannot be checked is taken as genuine', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        links: [
          externalLink('http://gallica.example/1', {
            review: 'gone',
            reviewed_at: '2026-11-29T10:00:00+00:00',
            host_review: 'trusted',
            host_uncheckable: true,
          }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.host-uncheckable').text()).toContain('The site is trusted');
    const item = wrapper.find('.external-link-item');
    expect(item.text()).toContain('Not the right page any more');
    expect(item.find('.review-genuine').exists()).toBe(false);
    expect(item.find('.review-undo').exists()).toBe(true);
  });

  it('loads the list again when a gone review is undone', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        links: [externalLink('http://ok.example/', { status: 'ok', review: 'gone' })],
      })
    );
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://ok.example/', review: null }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.review-undo').trigger('click');
    await flushPromises();
    expect(api.reviewExternalLink).toHaveBeenCalledWith('http://ok.example/', null);
    // an ok link without review: out of the gone status
    expect(api.getExternalLinks).toHaveBeenCalledTimes(2);
  });

  it('reviews a link, trusts a site, asks for a check again', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 2,
        counts: COUNTS,
        links: [externalLink('http://dead.example/a'), externalLink('http://parked.example/')],
      })
    );
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://parked.example/', review: 'taken_over' }));
    api.reviewExternalHost.mockReturnValue(answer({ host: 'dead.example', review: 'trusted' }));
    api.recheckExternalLink.mockReturnValue(answer({ url: 'http://dead.example/a', next_check_at: null }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    const items = () => wrapper.findAll('.external-link-item');
    await items()[1]!.find('.review-taken-over').trigger('click');
    await flushPromises();
    expect(api.reviewExternalLink).toHaveBeenCalledWith('http://parked.example/', 'taken_over');
    // taken over: still listed, until removed from the texts
    expect(items()[1]!.text()).toContain('Reviewed taken over');
    expect(items()[1]!.find('.review-undo').exists()).toBe(true);

    await items()[0]!.find('.recheck').trigger('click');
    await flushPromises();
    expect(api.recheckExternalLink).toHaveBeenCalledWith('http://dead.example/a');
    expect(items()[0]!.text()).toContain('to be checked again at the next run');
    expect(items()[0]!.find('.recheck').attributes('disabled')).toBeDefined();

    // genuine, trusted: a dead link stays listed (a review does not keep a page from being gone)
    await items()[0]!.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(api.reviewExternalLink).toHaveBeenLastCalledWith('http://dead.example/a', 'genuine');
    await wrapper.find('.host-trust').trigger('click');
    await flushPromises();
    expect(api.reviewExternalHost).toHaveBeenCalledWith('dead.example', 'trusted');
    expect(items()).toHaveLength(2);
    expect(wrapper.find('.external-host').text()).toContain('Trusted site');
    // the list never loaded again: only the counts, after each change
    const offsets = api.getExternalLinks.mock.calls.map((call) => [call[0], call[1]]);
    expect(offsets).toEqual([
      [0, 30],
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
  });

  it('colors the filters by what is to do, explains the statuses and the reviews', async () => {
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const filter = (label: string) => wrapper.findAll('.status-filter').find((f) => f.text().startsWith(label))!;
    // selected: solid in its color, with a check; the others plain, a dot of their color
    expect(filter('Dead').classes()).toContain('is-danger');
    expect(filter('Dead').find('.status-dot').exists()).toBe(false);
    expect(filter('Moved').classes()).toEqual(['button', 'status-filter', 'is-unselected']);
    expect(filter('Moved').find('.status-dot').classes()).toContain('has-text-info');
    expect(filter('OK').find('.status-dot').classes()).toContain('has-text-success');
    expect(filter('Failing').classes()).toContain('is-warning');
    expect(filter('Not checkable').find('.status-dot').classes()).toContain('has-text-grey-light');
    await filter('Not checkable').trigger('click');
    expect(filter('Not checkable').classes()).toContain('is-dark');

    const help = wrapper.find('.link-help').text();
    expect(help).toContain('Never followed, even reviewed or of a trusted site');
    expect(help).toContain('The domain belongs to someone else now');
    expect(help).toContain('rel="nofollow"');
  });

  it('shows a review on the row loaded meanwhile', async () => {
    // new rows at each load
    api.getExternalLinks.mockImplementation(() =>
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
    );
    let stored: (value: unknown) => void = () => undefined;
    api.reviewExternalLink.mockReturnValue(new ApiData(new Promise((resolve) => (stored = resolve)) as never));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.review-genuine').trigger('click');
    // the list loaded again before the review is stored: new rows
    await wrapper.find('form[role="search"]').trigger('submit');
    await flushPromises();
    stored({ data: { url: 'http://dead.example/a', review: 'genuine' } });
    await flushPromises();
    // a dead link stays listed, reviewed
    expect(wrapper.find('.external-link-item').text()).toContain('Reviewed genuine');
    expect(wrapper.find('.review-genuine').exists()).toBe(false);
  });

  it('asks again for a page asked before a row left the list', async () => {
    const first = Array.from({ length: 30 }, (_, i) => externalLink(`http://a.example/${i}`, { status: 'offsite' }));
    api.getExternalLinks.mockReturnValueOnce(answer({ total: 40, counts: COUNTS, links: first }));
    let more: (value: unknown) => void = () => undefined;
    api.getExternalLinks.mockReturnValueOnce(new ApiData(new Promise((resolve) => (more = resolve)) as never));
    api.getExternalLinks.mockReturnValue(answer({ total: 39, counts: COUNTS, links: [] }));
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://a.example/0', review: 'genuine' }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'More')!
      .trigger('click');
    // a link settled while the next page is on its way: that page dropped, asked again from the new offset
    await wrapper.find('.review-genuine').trigger('click');
    await flushPromises();
    more({ data: { total: 40, counts: COUNTS, links: [externalLink('http://late.example/x')] } });
    await flushPromises();
    const calls = api.getExternalLinks.mock.calls.map((call) => [call[0], call[1]]);
    expect(calls).toContainEqual([29, 30]);
    expect(wrapper.text()).not.toContain('late.example');
  });

  it('takes a link settled here out of the list, the others staying', async () => {
    api.getExternalLinks.mockReturnValueOnce(
      answer({
        total: 3,
        counts: COUNTS,
        links: [
          externalLink('http://a.example/x', { status: 'offsite' }),
          externalLink('http://b.example/y', { status: 'suspect' }),
          externalLink('http://b.example/z', { status: 'offsite' }),
        ],
      })
    );
    api.getExternalLinks.mockReturnValue(answer({ total: 1, counts: { ...COUNTS, offsite: 0 }, links: [] }));
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://a.example/x', review: 'genuine' }));
    api.reviewExternalHost.mockReturnValue(answer({ host: 'b.example', review: 'trusted' }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const urls = () => wrapper.findAll('.external-link-item .url a').map((a) => a.text());

    await wrapper.findAll('.external-link-item')[0]!.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(urls()).toEqual(['http://b.example/y', 'http://b.example/z']);
    // the counts of the answer, the list kept
    expect(wrapper.text()).toContain('Found: 1');

    // trusting a site: its offsite link settled, its changed page still to look at
    const hosts = wrapper.findAll('.host-trust');
    await hosts[0]!.trigger('click');
    await flushPromises();
    expect(urls()).toEqual(['http://b.example/y']);
  });

  it('shows a check asked for until a later one is loaded', async () => {
    const link = externalLink('http://dead.example/a', { last_checked_at: '2020-01-01T00:00:00+00:00' });
    api.getExternalLinks.mockReturnValueOnce(answer({ total: 1, counts: COUNTS, links: [link] }));
    api.recheckExternalLink.mockReturnValue(answer({ url: link.url, next_check_at: null }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.recheck').trigger('click');
    await flushPromises();
    expect(wrapper.find('.recheck').attributes('disabled')).toBeDefined();

    // the list again, the link checked since
    api.getExternalLinks.mockReturnValueOnce(
      answer({
        total: 1,
        counts: COUNTS,
        links: [{ ...link, last_checked_at: new Date(Date.now() + 1000).toISOString() }],
      })
    );
    await wrapper.find('.view-reviewed').trigger('click');
    await flushPromises();
    expect(wrapper.find('.recheck').attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).not.toContain('to be checked again');
  });

  it('shows a check done when the server clock is behind the browser', async () => {
    const link = externalLink('http://dead.example/a', { last_checked_at: '2020-01-01T00:00:00+00:00' });
    api.getExternalLinks.mockReturnValueOnce(answer({ total: 1, counts: COUNTS, links: [link] }));
    api.recheckExternalLink.mockReturnValue(answer({ url: link.url, next_check_at: null }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.recheck').trigger('click');
    await flushPromises();

    // checked since, at a time before the browser's clock
    api.getExternalLinks.mockReturnValueOnce(
      answer({ total: 1, counts: COUNTS, links: [{ ...link, last_checked_at: '2020-01-02T00:00:00+00:00' }] })
    );
    await wrapper.find('.view-reviewed').trigger('click');
    await flushPromises();
    expect(wrapper.find('.recheck').attributes('disabled')).toBeUndefined();
  });

  it('drops the answer of a query replaced meanwhile', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    api.getExternalLinks.mockReturnValueOnce(new ApiData(new Promise((resolve) => (resolveFirst = resolve)) as never));
    api.getExternalLinks.mockReturnValueOnce(
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://new.example/')] })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await wrapper.find('.view-reviewed').trigger('click');
    await flushPromises();
    resolveFirst({ data: { total: 9, counts: COUNTS, links: [externalLink('http://old.example/')] } });
    await flushPromises();
    expect(wrapper.findAll('.external-link-item .url a').map((a) => a.text())).toEqual(['http://new.example/']);
    expect(wrapper.text()).toContain('Found: 1');
  });

  it('shows the lists as tabs and says what the list shows', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const summary = () => wrapper.find('.list-summary').text().replace(/\s+/g, ' ');

    expect(wrapper.find('.link-views .is-active').text()).toBe('To review');
    expect(wrapper.find('.view-hint').text()).toContain('the reviewed ones still to act on');
    expect(summary()).toBe('To review · the statuses to look at — Found: 1');

    // a status more: listed by name
    await wrapper.findAll('.status-filter')[6]!.trigger('click');
    await flushPromises();
    expect(summary()).toContain(
      'Not the right page (by hand), Dead, Failing, Domain for sale, Suspect page, Redirected to another site, Moved'
    );
    await wrapper.find('.statuses-all').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].statuses).toHaveLength(10);
    await flushPromises();
    expect(summary()).toContain('all statuses');
    await wrapper.find('.statuses-default').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].statuses).toEqual([
      'gone',
      'dead',
      'failing',
      'parked',
      'suspect',
      'offsite',
    ]);
    await flushPromises();

    // a search: shown, undone in one click
    await wrapper.find('.link-search').setValue('topo');
    await wrapper.find('form[role="search"]').trigger('submit');
    await flushPromises();
    expect(summary()).toContain('« topo »');
    await wrapper.find('.search-clear').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2].q).toBeUndefined();
    expect((wrapper.find('.link-search').element as HTMLInputElement).value).toBe('');
    await flushPromises();

    // the reviewed links: statuses kept; the new links: no statuses
    await wrapper.find('.view-reviewed').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({ reviewed: true, hand: false, newLinks: false });
    await flushPromises();
    expect(wrapper.find('.link-views .is-active').text()).toBe('Reviewed');
    expect(summary()).toContain('Reviewed · the statuses to look at');
    await wrapper.find('.view-new').trigger('click');
    expect(api.getExternalLinks.mock.lastCall![2]).toMatchObject({ reviewed: false, newLinks: true });
    await flushPromises();
    expect(wrapper.find('.status-filters').exists()).toBe(false);
    expect(summary()).toBe('New links — Found: 1');
  });

  it('tags the new links and keeps a reviewed link that moved, its titles before and after', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 2,
        counts: COUNTS,
        links: [
          externalLink('http://27crag.example/a', {
            status: 'offsite',
            error: null,
            http_status: 200,
            failures: 0,
            final_url: 'https://thetopo.example/a',
            permanent: true,
            replaceable: true,
            first_title: '27 Crags - Rocher',
            last_title: 'theTopo - Rocher',
          }),
          externalLink('http://shop.example/', { status: 'ok', error: null, http_status: 200, new: true }),
        ],
      })
    );
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://27crag.example/a', review: 'genuine' }));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const items = () => wrapper.findAll('.external-link-item');

    expect(items()[0]!.find('.new-tag').exists()).toBe(false);
    expect(items()[1]!.find('.new-tag').text()).toBe('New');
    // the title of reference and the one now, whatever the status
    expect(items()[0]!.find('.title-change').text().replace(/\s+/g, ' ')).toBe(
      'Title at the first check: « 27 Crags - Rocher » Title now: « theTopo - Rocher »'
    );

    // reviewed genuine: still to do, its new address to use; the title now is the one of reference (as the API)
    await items()[0]!.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(items()).toHaveLength(2);
    expect(items()[0]!.find('.new-address-tag').text()).toBe('New address to use');
    expect(items()[0]!.find('.replace').exists()).toBe(true);
    expect(items()[0]!.find('.title-change').exists()).toBe(false);
    expect(items()[0]!.text()).toContain('Title: « theTopo - Rocher »');

    // a new link reviewed: not new any more
    api.reviewExternalLink.mockReturnValue(answer({ url: 'http://shop.example/', review: 'genuine' }));
    await items()[1]!.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(wrapper.find('.new-tag').exists()).toBe(false);
  });

  it('takes as reference the title seen at the review, not one loaded meanwhile', async () => {
    // dead: still listed once reviewed
    const link = externalLink('http://topo.example/', {
      first_title: 'Topo',
      last_title: 'Topo 2025',
    });
    api.getExternalLinks.mockReturnValueOnce(answer({ total: 1, counts: COUNTS, links: [link] }));
    let stored: (value: unknown) => void = () => undefined;
    api.reviewExternalLink.mockReturnValue(new ApiData(new Promise((resolve) => (stored = resolve)) as never));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.review-genuine').trigger('click');
    // loaded again before the review is stored: a newer title
    api.getExternalLinks.mockReturnValue(
      answer({ total: 1, counts: COUNTS, links: [{ ...link, last_title: 'Topo 2026' }] })
    );
    await wrapper.find('form[role="search"]').trigger('submit');
    await flushPromises();
    stored({ data: { url: link.url, review: 'genuine' } });
    await flushPromises();
    expect(wrapper.find('.title-change').text().replace(/\s+/g, ' ')).toMatch(
      /^Title when reviewed \(date:.+\): « Topo 2025 » Title now: « Topo 2026 »$/
    );
  });

  it('says when the title of reference was taken: at a review', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({
        total: 1,
        counts: COUNTS,
        links: [
          externalLink('http://topo.example/', {
            status: 'ok',
            error: null,
            http_status: 200,
            review: 'genuine',
            reviewed_at: '2026-11-01T10:00:00+00:00',
            first_title: 'Topo du Vercors',
            last_title: 'Topo du Vercors - 2026',
          }),
        ],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.title-change').text().replace(/\s+/g, ' ')).toBe(
      'Title when reviewed (date:2026-11-01T10:00:00+00:00): « Topo du Vercors » Title now: « Topo du Vercors - 2026 »'
    );
  });

  it('moves between the lists with the arrow keys, as tabs', async () => {
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    const wrapper = mount(ExternalLinks, { global: global(), attachTo: document.body });
    await flushPromises();
    const tabs = () => wrapper.findAll('[role="tab"]');
    expect(wrapper.find('[role="tablist"]').exists()).toBe(true);
    expect(tabs().map((tab) => [tab.attributes('aria-selected'), tab.attributes('tabindex')])).toEqual([
      ['true', '0'],
      ['false', '-1'],
      ['false', '-1'],
      ['false', '-1'],
      ['false', '-1'],
      ['false', '-1'],
    ]);
    expect(wrapper.find('[role="tabpanel"]').attributes('aria-labelledby')).toBe('external-links-tab-review');

    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(api.getExternalLinks.mock.lastCall![2].reviewed).toBe(true);
    expect(document.activeElement?.id).toBe('external-links-tab-reviewed');
    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowLeft' });
    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowLeft' });
    await flushPromises();
    // from the first, the last: the links of the videos
    expect(api.getExternalLinks.mock.lastCall![2].videos).toBe(true);
    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'ArrowLeft' });
    await flushPromises();
    expect(api.getExternalLinks.mock.lastCall![2].archived).toBe(true);
    await wrapper.find('[role="tablist"]').trigger('keydown', { key: 'Home' });
    await flushPromises();
    expect(wrapper.find('[role="tabpanel"]').attributes('aria-labelledby')).toBe('external-links-tab-review');
    wrapper.unmount();
  });

  it('filters by site with a button (keyboard)', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('.host-name').element.tagName).toBe('BUTTON');
    expect(wrapper.find('.host-name').attributes('type')).toBe('button');
  });

  it('says when a review cannot be saved, and when no link is listed', async () => {
    api.getExternalLinks.mockReturnValue(
      answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
    );
    api.reviewExternalLink.mockReturnValue(new ApiData(Promise.reject(new Error('500'))));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.review-genuine').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('The change could not be saved.');

    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: {}, links: [] }));
    const empty = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(empty.text()).toContain('No link.');
  });

  describe('replacing a link that moved', () => {
    const moved = () =>
      externalLink('http://moved.example/old', {
        status: 'moved',
        error: null,
        failures: 0,
        final_url: 'https://moved.example/new',
        replaceable: true,
        documents_count: 2,
        documents: [
          { document_id: 37, document_type: 'w', title: 'Refuge', title_prefix: null, langs: ['fr'] },
          { document_id: 38, document_type: 'r', title: 'Voie', title_prefix: null, langs: ['fr', 'de'] },
        ],
      });

    const mountMoved = async () => {
      api.getExternalLinks.mockReturnValue(
        answer({ total: 2, counts: COUNTS, links: [moved(), externalLink('http://dead.example/a')] })
      );
      const wrapper = mount(ExternalLinks, { global: global() });
      await flushPromises();
      return wrapper;
    };

    it('is offered for a link the API says replaceable only', async () => {
      const wrapper = await mountMoved();
      const items = wrapper.findAll('.external-link-item');
      expect(items[0]!.find('.replace').exists()).toBe(true);
      expect(items[1]!.find('.replace').exists()).toBe(false);
    });

    it('asks a confirmation, replaces, and removes the row', async () => {
      api.replaceExternalLink.mockReturnValue(
        answer({
          url: 'http://moved.example/old',
          new_url: 'https://moved.example/new',
          documents: [37, 38],
          skipped: [],
        })
      );
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      expect(api.replaceExternalLink).not.toHaveBeenCalled();
      expect(wrapper.find('.replace-confirm').text()).toContain('https://moved.example/new');
      expect(wrapper.find('.replace').attributes('disabled')).toBeDefined();

      // cancelled: nothing asked
      await wrapper.find('.replace-cancel').trigger('click');
      expect(wrapper.find('.replace-confirm').exists()).toBe(false);

      await wrapper.find('.replace').trigger('click');
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      expect(api.replaceExternalLink).toHaveBeenCalledWith(
        'http://moved.example/old',
        'https://moved.example/new',
        true
      );
      expect(wrapper.findAll('.external-link-item').map((item) => item.find('.url a').text())).toEqual([
        'http://dead.example/a',
      ]);
      expect(wrapper.find('.replaced').text()).toContain('2');
      // the counts asked again
      expect(api.getExternalLinks).toHaveBeenLastCalledWith(0, 1, expect.anything());
    });

    it('keeps the row of a link still written otherwise in some texts', async () => {
      api.replaceExternalLink.mockReturnValue(
        answer({
          url: 'http://moved.example/old',
          new_url: 'https://moved.example/new',
          documents: [37],
          skipped: [{ document_id: 38, lang: 'de' }],
        })
      );
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      const item = wrapper.findAll('.external-link-item')[0]!;
      expect(item.find('.url a').text()).toBe('http://moved.example/old');
      expect(item.find('.replace').exists()).toBe(false);
      const skipped = item.find('.replace-skipped');
      expect(skipped.text()).toContain('Voie');
      expect(skipped.find('a').attributes('href')).toBe('/routes/38/de');
    });

    const refused = (description: string) =>
      new ApiData(
        Promise.reject({
          response: {
            status: 400,
            data: { status: 'error', errors: [{ location: 'body', name: 'Bad Request', description }] },
          },
        })
      );

    it('shows why the API refused', async () => {
      api.replaceExternalLink.mockReturnValue(refused('the new address does not answer'));
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      const item = wrapper.findAll('.external-link-item')[0]!;
      expect(item.find('.replace-error').text()).toContain('does not answer');
      expect(item.find('.replace-confirm').exists()).toBe(false);
      // the row stays, the button too (to try again later)
      expect(item.find('.replace').attributes('disabled')).toBeUndefined();
    });

    it('says when the site answers too slowly', async () => {
      api.replaceExternalLink.mockReturnValue(refused('the site answers too slowly, try later'));
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      const item = wrapper.findAll('.external-link-item')[0]!;
      expect(item.find('.replace-error').text()).toBe('The site answers too slowly: try later.');
    });

    it.each([504, 502, undefined])(
      'loads the list again when the answer did not come back (%s): the replacement may be done',
      async (status) => {
        api.replaceExternalLink.mockReturnValue(
          new ApiData(Promise.reject(status ? { response: { status, data: '<html>Gateway Time-out</html>' } } : {}))
        );
        const wrapper = await mountMoved();
        api.getExternalLinks.mockClear();
        // replaced all the same: the link is not listed any more
        api.getExternalLinks.mockReturnValue(
          answer({ total: 1, counts: COUNTS, links: [externalLink('http://dead.example/a')] })
        );
        await wrapper.find('.replace').trigger('click');
        await wrapper.find('.replace-confirm-button').trigger('click');
        await flushPromises();
        expect(wrapper.find('.replace-error').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('The change could not be saved.');
        expect(wrapper.find('.replace-unsure').text()).toContain('may have been replaced');
        expect(wrapper.find('.replace-unsure .url').text()).toBe('http://moved.example/old');
        expect(api.getExternalLinks).toHaveBeenCalledWith(0, expect.any(Number), expect.anything());
        expect(wrapper.findAll('.external-link-item').map((item) => item.find('.url a').text())).toEqual([
          'http://dead.example/a',
        ]);
      }
    );

    it('replaces at once a redirection not known permanent, without a second confirmation', async () => {
      api.replaceExternalLink.mockReturnValue(
        answer({ url: 'http://moved.example/old', new_url: 'https://moved.example/new', documents: [37], skipped: [] })
      );
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      expect(wrapper.find('.replace-temporary').exists()).toBe(false);
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      expect(api.replaceExternalLink).toHaveBeenCalledTimes(1);
      expect(api.replaceExternalLink).toHaveBeenCalledWith(
        'http://moved.example/old',
        'https://moved.example/new',
        true
      );
      expect(wrapper.find('.replaced').exists()).toBe(true);
    });

    it('shows the other address the API found, then replaces by it once confirmed', async () => {
      api.replaceExternalLink.mockReturnValueOnce(
        new ApiData(
          Promise.reject({
            response: {
              status: 400,
              data: {
                status: 'error',
                errors: [
                  { location: 'body', name: 'new_url', description: 'the link now leads to another address' },
                  { location: 'body', name: 'final_url', description: 'https://moved.example/newer' },
                ],
              },
            },
          })
        )
      );
      const wrapper = await mountMoved();
      await wrapper.find('.replace').trigger('click');
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      const item = wrapper.findAll('.external-link-item')[0]!;
      // no error: the confirmation stays, with the new address
      expect(item.find('.replace-error').exists()).toBe(false);
      expect(item.find('.replace-moved-again').exists()).toBe(true);
      expect(item.find('.replace-confirm').text()).toContain('https://moved.example/newer');

      api.replaceExternalLink.mockReturnValueOnce(
        answer({
          url: 'http://moved.example/old',
          new_url: 'https://moved.example/newer',
          documents: [37],
          skipped: [],
        })
      );
      await item.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      expect(api.replaceExternalLink).toHaveBeenLastCalledWith(
        'http://moved.example/old',
        'https://moved.example/newer',
        true
      );
      expect(wrapper.find('.replaced').exists()).toBe(true);
    });

    it('says a redirection recorded temporary at once', async () => {
      api.getExternalLinks.mockReturnValue(
        answer({ total: 1, counts: COUNTS, links: [{ ...moved(), permanent: false }] })
      );
      api.replaceExternalLink.mockReturnValue(
        answer({ url: 'http://moved.example/old', new_url: 'https://moved.example/new', documents: [37], skipped: [] })
      );
      const wrapper = mount(ExternalLinks, { global: global() });
      await flushPromises();
      expect(wrapper.find('.temporary-redirection').exists()).toBe(true);
      await wrapper.find('.replace').trigger('click');
      expect(wrapper.find('.replace-temporary').exists()).toBe(true);
      await wrapper.find('.replace-confirm-button').trigger('click');
      await flushPromises();
      expect(api.replaceExternalLink).toHaveBeenCalledTimes(1);
      expect(api.replaceExternalLink).toHaveBeenCalledWith(
        'http://moved.example/old',
        'https://moved.example/new',
        true
      );
    });
  });
});

const siteDocument = (documentId: number, extra: Partial<SiteAddressesDocument> = {}): SiteAddressesDocument => ({
  document_id: documentId,
  document_type: 'r',
  title: 'Face nord',
  title_prefix: 'Mont Blanc',
  rewrites: [
    {
      lang: 'fr',
      field: 'description',
      address: 'https://www.camptocamp.org/summits/12/fr/x',
      link: 'waypoints/12',
    },
  ],
  unsafe: [],
  ...extra,
});

describe('SiteAddresses', () => {
  beforeEach(() => {
    api.getSiteAddresses.mockReset();
    api.rewriteSiteAddresses.mockReset();
  });

  it('lists the documents with the links their addresses would become, and rewrites one', async () => {
    api.getSiteAddresses.mockReturnValue(
      answer({
        total: 3,
        documents: [siteDocument(1), siteDocument(2, { unsafe: ['de'] }), siteDocument(3, { rewrites: [] })],
      })
    );
    api.rewriteSiteAddresses.mockReturnValueOnce(answer({ document_id: 1, rewritten: 1, unsafe: [] }));
    api.rewriteSiteAddresses.mockReturnValueOnce(answer({ document_id: 2, rewritten: 1, unsafe: ['de'] }));
    const wrapper = mount(SiteAddresses, { global: global() });
    await flushPromises();

    expect(api.getSiteAddresses).toHaveBeenCalledWith(0, 30);
    const rows = () => wrapper.findAll('.site-address');
    expect(rows()).toHaveLength(3);
    // a route: the title of its main waypoint before its title
    expect(rows()[0]!.find('a').text()).toBe('Mont Blanc : Face nord');
    expect(rows()[0]!.find('.rewrites').text().replace(/\s+/g, ' ')).toBe(
      'fr https://www.camptocamp.org/summits/12/fr/x → [[waypoints/12|…]]'
    );
    expect(rows()[1]!.find('.unsafe').text()).toContain('de');
    // nothing to rewrite: no button
    expect(rows()[2]!.find('.rewrite').exists()).toBe(false);
    expect(rows()[2]!.find('.cannot-rewrite').text()).toBe('Cannot rewrite automatically.');

    await rows()[0]!.find('.rewrite').trigger('click');
    await flushPromises();
    expect(api.rewriteSiteAddresses).toHaveBeenCalledWith(1);
    // done: off the list
    expect(rows()).toHaveLength(2);
    expect(wrapper.text()).toContain('Found: 2');

    // a text left to edit by hand: it stays, said rewritten
    await rows()[0]!.find('.rewrite').trigger('click');
    await flushPromises();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]!.find('.rewritten').text()).toContain('1');
    expect(rows()[0]!.find('.rewrite').exists()).toBe(false);
  });

  it('lists the addresses left as they are, with why and a link to edit the text', async () => {
    const manual = [
      {
        lang: 'fr',
        field: 'description',
        address: 'https://www.camptocamp.org/routes/5/fr/x',
        reason: 'not_understood',
      },
      { lang: 'de', field: 'remarks', address: 'https://www.camptocamp.org/routes/9', reason: 'missing' },
      { lang: 'it', field: 'description', address: 'https://www.camptocamp.org/routes/7', reason: 'unsafe' },
    ];
    api.getSiteAddresses.mockReturnValue(
      answer({ total: 2, documents: [siteDocument(1, { manual }), siteDocument(2, { rewrites: [], manual })] })
    );
    api.rewriteSiteAddresses.mockReturnValueOnce(answer({ document_id: 1, rewritten: 1, unsafe: [] }));
    const wrapper = mount(SiteAddresses, { global: global() });
    await flushPromises();

    const rows = () => wrapper.findAll('.site-address');
    const left = rows()[1]!.find('.manual');
    expect(left.text()).toContain('Cannot rewrite automatically:');
    const items = left.findAll('li');
    expect(items.map((item) => item.find('.address').text())).toEqual(manual.map((m) => m.address));
    expect(items.map((item) => item.find('.reason').text())).toEqual([
      'address not understood (written oddly, or another page of the site)',
      'the document does not exist any more',
      'the text cannot be rewritten safely here (in code…)',
    ]);
    // the lang leads to the edit page of the document in that lang
    expect(items[1]!.find('a').attributes('href')).toBe('/routes/edit/2/de');
    // the old list of the langs to edit is not shown twice
    expect(rows()[1]!.find('.unsafe').exists()).toBe(false);
    expect(rows()[1]!.find('.cannot-rewrite').exists()).toBe(false);

    // rewritten, with addresses left: it stays, to look at
    await rows()[0]!.find('.rewrite').trigger('click');
    await flushPromises();
    expect(rows()).toHaveLength(2);
    expect(rows()[0]!.find('.rewrite').exists()).toBe(false);
    expect(rows()[0]!.find('.manual').exists()).toBe(true);
  });

  it('says when a rewrite fails, and when no document is listed', async () => {
    api.getSiteAddresses.mockReturnValue(answer({ total: 1, documents: [siteDocument(1)] }));
    api.rewriteSiteAddresses.mockReturnValue(new ApiData(Promise.reject(new Error('500'))));
    const wrapper = mount(SiteAddresses, { global: global() });
    await flushPromises();
    await wrapper.find('.rewrite').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('The document could not be rewritten.');
    expect(wrapper.findAll('.site-address')).toHaveLength(1);

    api.getSiteAddresses.mockReturnValue(answer({ total: 0, documents: [] }));
    const empty = mount(SiteAddresses, { global: global() });
    await flushPromises();
    expect(empty.text()).toContain('No document.');
  });
});

describe('ExternalLinks: archived copies', () => {
  const COPY = 'https://web.archive.org/web/20160423101010/http://dead.example/a';
  const proposed = (extra: Partial<LinkArchive> = {}): LinkArchive => ({
    url: COPY,
    captured_at: '2016-04-23T10:10:10+00:00',
    title: 'Traversée',
    doubts: [],
    looked_up_at: '2026-12-10T10:00:00+00:00',
    review: null,
    reviewed_at: null,
    reviewed_by: null,
    ...extra,
  });
  const listed = (archive: LinkArchive | null) =>
    answer({
      total: 1,
      counts: COUNTS,
      archived_links: 4,
      links: [externalLink('http://dead.example/a', { archive, last_ok_at: '2016-05-01T10:00:00+00:00' })],
    });
  const decided = (archive: LinkArchive | null, documents: number[] = [37], skipped: unknown[] = []) =>
    answer({ url: 'http://dead.example/a', archive, documents, skipped });

  beforeEach(() => {
    api.getExternalLinks.mockReset();
    api.archiveExternalLink.mockReset();
  });

  it('uses the copy proposed once opened and checked', async () => {
    api.getExternalLinks.mockReturnValueOnce(listed(proposed({ doubts: ['home', 'unknown'] })));
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, archived_links: 5, links: [] }));
    api.archiveExternalLink.mockReturnValue(decided(proposed({ review: 'validated' })));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();

    const panel = wrapper.find('details.archive');
    expect(panel.attributes('open')).toBeUndefined();
    expect(panel.find('summary').text()).toContain('Replace the link with its archived copy');
    // the doubts the UI knows only
    expect(panel.findAll('.archive-doubt').map((tag) => tag.text())).toEqual(['Home page?']);
    expect(panel.find('.archive-why').text()).toContain('the last copy before the page was last seen working');
    expect(wrapper.find('.view-archived').text()).toContain('4');

    const use = panel.find('.archive-use');
    expect(use.attributes('disabled')).toBeDefined();
    // the checklist waits for the copy to be opened
    expect(panel.find('.archive-same-page').attributes('disabled')).toBeDefined();
    await panel.find('.archive-open').trigger('click');
    await panel.find('.archive-same-page').setValue(true);
    expect(use.attributes('disabled')).toBeDefined();
    await panel.find('.archive-content').setValue(true);
    expect(use.attributes('disabled')).toBeUndefined();

    await use.trigger('click');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenCalledWith('http://dead.example/a', 'use', undefined);
    // no text links the address any more: off this list, counted in the Archived one
    expect(wrapper.findAll('.external-link-item')).toHaveLength(0);
    expect(wrapper.find('.replaced').text()).toContain(COPY);
    expect(wrapper.find('.view-archived').text()).toContain('5');
  });

  it('keeps the row of a link some texts still write otherwise', async () => {
    api.getExternalLinks.mockReturnValueOnce(listed(proposed()));
    api.getExternalLinks.mockReturnValue(answer({ total: 1, counts: COUNTS, links: [] }));
    api.archiveExternalLink.mockReturnValue(
      decided(proposed({ review: 'validated' }), [37], [{ document_id: 37, lang: 'de' }])
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    const panel = wrapper.find('details.archive');
    await panel.find('.archive-open').trigger('click');
    await panel.find('.archive-same-page').setValue(true);
    await panel.find('.archive-content').setValue(true);
    await panel.find('.archive-use').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('.external-link-item')).toHaveLength(1);
    expect(wrapper.find('.replace-skipped').text()).toContain('de');
    expect(wrapper.find('details.archive summary').text()).toContain('Replaced by the archived copy');
  });

  it('refuses the copy, a tag then, the panel back on demand', async () => {
    api.getExternalLinks.mockReturnValueOnce(listed(proposed()));
    api.getExternalLinks.mockReturnValue(answer({ total: 1, counts: COUNTS, links: [] }));
    api.archiveExternalLink.mockReturnValueOnce(
      decided(proposed({ review: 'refused', reviewed_at: '2026-12-11T10:00:00+00:00' }), [])
    );
    api.archiveExternalLink.mockReturnValueOnce(decided(proposed(), []));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.archive-refuse').trigger('click');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenCalledWith('http://dead.example/a', 'refuse', undefined);
    expect(wrapper.find('details.archive').exists()).toBe(false);
    expect(wrapper.find('.archive-refused').text()).toContain('No usable archive');

    await wrapper.find('.archive-reopen').trigger('click');
    expect(wrapper.find('details.archive').attributes('open')).toBeDefined();
    expect(wrapper.find('.archive-refuse').exists()).toBe(false);
    await wrapper.find('.archive-check .archive-cancel').trigger('click');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenLastCalledWith('http://dead.example/a', 'cancel', undefined);
    expect(wrapper.find('.archive-refused').exists()).toBe(false);
    expect(wrapper.find('details.archive').exists()).toBe(true);
  });

  it('shows the calendar of the archive when no copy was found', async () => {
    api.getExternalLinks.mockReturnValueOnce(listed(proposed({ url: null, captured_at: null, title: null })));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('details.archive').exists()).toBe(false);
    expect(wrapper.find('.archive-none').text()).toContain('No archive');
    expect(wrapper.find('.archive-calendar').attributes('href')).toBe(
      'https://web.archive.org/web/*/http://dead.example/a'
    );
    // a copy found by hand in the calendar: pasted, used
    const copy = 'https://web.archive.org/web/20150101000000/http://dead.example/a';
    api.archiveExternalLink.mockReturnValue(decided(proposed({ url: copy, review: 'validated' }), [37]));
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, links: [] }));
    await wrapper.find('.archive-none .archive-other').trigger('click');
    await wrapper.find('.archive-other-url').setValue(copy);
    await wrapper.find('form.archive-choose').trigger('submit');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenCalledWith('http://dead.example/a', 'use', copy);
  });

  it('says a copy from before the domain changed hands', async () => {
    api.getExternalLinks.mockReturnValueOnce(
      answer({
        total: 1,
        counts: COUNTS,
        links: [externalLink('http://dead.example/a', { status: 'parked', archive: proposed() })],
      })
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    expect(wrapper.find('details.archive summary').text()).toContain('before the domain changed hands)');
  });

  it('lists the archived links, another copy chosen, the decision undone', async () => {
    const validated = proposed({
      review: 'validated',
      reviewed_at: '2026-12-11T10:00:00+00:00',
      reviewed_by: { user_id: 3, name: 'Modo', forum_username: 'modo' },
    });
    api.getExternalLinks.mockReturnValueOnce(listed(null));
    api.getExternalLinks.mockReturnValueOnce(listed(validated));
    api.getExternalLinks.mockReturnValue(answer({ total: 0, counts: COUNTS, archived_links: 3, links: [] }));
    const other = 'https://web.archive.org/web/20150101000000/http://dead.example/a';
    api.archiveExternalLink.mockReturnValueOnce(decided({ ...validated, url: other }));
    api.archiveExternalLink.mockReturnValueOnce(decided(proposed({ url: other }), [37]));
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.view-archived').trigger('click');
    await flushPromises();
    expect(api.getExternalLinks.mock.calls[1]![2]).toMatchObject({ archived: true });

    const panel = wrapper.find('details.archive');
    expect(panel.find('summary').text()).toContain('Replaced by the archived copy');
    expect(panel.find('summary').text()).toContain('Modo');
    // no checklist for a copy in use
    expect(panel.find('.archive-check').exists()).toBe(false);

    await panel.find('.archive-other').trigger('click');
    const submit = wrapper.find('.archive-other-use');
    await wrapper.find('.archive-other-url').setValue('https://example.com/');
    expect(submit.attributes('disabled')).toBeDefined();
    await wrapper.find('.archive-other-url').setValue(other);
    await wrapper.find('form.archive-choose').trigger('submit');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenCalledWith('http://dead.example/a', 'use', other);
    expect(wrapper.findAll('.external-link-item')).toHaveLength(1);

    await wrapper.find('.archive-cancel').trigger('click');
    await flushPromises();
    expect(api.archiveExternalLink).toHaveBeenLastCalledWith('http://dead.example/a', 'cancel', undefined);
    // the texts link the address again: off the Archived list
    expect(wrapper.findAll('.external-link-item')).toHaveLength(0);
    expect(wrapper.find('.replaced').text()).toContain(other);
  });

  it('says why the API refused a copy', async () => {
    api.getExternalLinks.mockReturnValueOnce(listed(proposed()));
    api.archiveExternalLink.mockReturnValue(
      new ApiData(
        Promise.reject({
          response: {
            status: 400,
            data: {
              status: 'error',
              errors: [
                {
                  location: 'body',
                  name: 'Bad Request',
                  description: 'not a copy of this link in the Wayback Machine',
                },
              ],
            },
          },
        })
      )
    );
    const wrapper = mount(ExternalLinks, { global: global() });
    await flushPromises();
    await wrapper.find('.archive-other').trigger('click');
    await wrapper
      .find('.archive-other-url')
      .setValue('https://web.archive.org/web/20150101000000/http://other.example/');
    await wrapper.find('form.archive-choose').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.archive-error').text()).toContain('not a copy of this link');
  });
});
