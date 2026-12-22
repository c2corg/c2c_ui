import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import WhatsNewView from './WhatsNewView.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';

// the directive loads the next page as soon as it is mounted in jsdom (no layout): the pages are loaded by the tests
vi.mock('@/js/directives/infinite-scroll', () => ({ default: {} }));

const change = (documentId: number, title: string) => ({
  written_at: '2026-12-22T10:00:00',
  lang: 'fr',
  document: { document_id: documentId, version: 1, title, type: 'r', quality: 'draft' },
  user: { user_id: 3, name: 'alice', username: 'alice', lang: 'fr', moderator: false },
  version_id: documentId * 10,
  comment: 'typo',
});

const answer = (feed: ReturnType<typeof change>[], token = '99') =>
  new ApiData(Promise.resolve({ data: feed.length ? { feed, pagination_token: token } : { feed } }) as never);

const mountView = async (url: string) => {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/whatsnew', name: 'whatsnew', component: WhatsNewView }],
  });
  await router.push(url);

  const wrapper = mount(WhatsNewView, {
    global: {
      plugins: [router],
      directives: { translate: {} },
      stubs: {
        HtmlHeader: true,
        LoadingNotification: true,
        AssociationHistoryLink: true,
        VersionLink: true,
        ContributorLink: true,
        DocumentLink: true,
        DiffLink: true,
        HistoryLink: true,
        MarkerQuality: true,
        IconDocument: true,
        ColoredIconDocument: true,
        QueryItem: true,
      },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $documentUtils: { getDocumentType: () => 'route' },
          $dateUtils: { toTechnicalString: (date: string) => date },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, router };
};

const typeChip = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) =>
  wrapper.findAll('.type-chips button').find((button) => button.text() === label)!;

describe('WhatsNewView', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks the API for the changes of the filters of the URL', async () => {
    const getRecentChanges = vi.spyOn(c2c, 'getRecentChanges').mockImplementation(() => answer([change(1, 'A')]));

    const { wrapper } = await mountView('/whatsnew?u=12&t=r,w&l=de&qa=fine,great');

    expect(getRecentChanges).toHaveBeenCalledWith({ u: '12', t: 'r,w', l: 'de', qa: 'fine,great' });
    expect(typeChip(wrapper, 'routes').attributes('aria-pressed')).toBe('true');
    expect(typeChip(wrapper, 'images').attributes('aria-pressed')).toBe('false');
    // no outings unless chosen, never the profiles
    expect(wrapper.findAll('.type-chips button')).toHaveLength(9);
  });

  it('starts the feed again, without the token of the previous one, when a type is chosen', async () => {
    const getRecentChanges = vi.spyOn(c2c, 'getRecentChanges').mockImplementation(() => answer([change(1, 'A')]));
    const { wrapper, router } = await mountView('/whatsnew?u=12');
    expect(wrapper.findAll('tr')).toHaveLength(2);

    await typeChip(wrapper, 'books').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ u: '12', t: 'b' });
    expect(getRecentChanges).toHaveBeenLastCalledWith({ u: '12', t: 'b' });
    // the feed of the filter only
    expect(wrapper.findAll('tr')).toHaveLength(2);

    await typeChip(wrapper, 'maps').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.t).toBe('b,m');

    // chosen again: taken out
    await typeChip(wrapper, 'books').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.t).toBe('m');
  });

  it('drops a token of the URL when the filters change', async () => {
    const getRecentChanges = vi.spyOn(c2c, 'getRecentChanges').mockImplementation(() => answer([change(1, 'A')]));
    const { wrapper, router } = await mountView('/whatsnew?token=50');
    // a page of the feed, from a link
    expect(getRecentChanges).toHaveBeenLastCalledWith({ token: '50' });

    await typeChip(wrapper, 'books').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ t: 'b' });
    expect(getRecentChanges).toHaveBeenLastCalledWith({ t: 'b' });
  });

  it('leaves out the answer of the filters given up while it was loading', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const first = new ApiData(new Promise((resolve) => (resolveFirst = resolve)) as never);
    vi.spyOn(c2c, 'getRecentChanges')
      .mockImplementationOnce(() => first)
      .mockImplementation(() => answer([change(2, 'Map')]));
    const { wrapper, router } = await mountView('/whatsnew');

    await router.push('/whatsnew?t=m');
    await flushPromises();
    resolveFirst({ data: { feed: [change(1, 'Old')], pagination_token: '5' } });
    await flushPromises();

    const titles = wrapper.findAll('td:last-child').map((cell) => cell.text());
    expect(titles).toHaveLength(1);
    expect(titles[0]).toContain('Map');
  });

  it('clears the filters, not the user', async () => {
    vi.spyOn(c2c, 'getRecentChanges').mockImplementation(() => answer([]));
    const { wrapper, router } = await mountView('/whatsnew?u=12&t=r&l=it&qa=fine,great');

    expect(wrapper.text()).toContain('No change matches these filters.');
    await wrapper.find('.whatsnew-filters .column.is-narrow button').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ u: '12' });
    expect(wrapper.find('.whatsnew-filters .column.is-narrow').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('No change matches these filters.');
  });
});
