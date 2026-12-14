// The drafts page: the drafts of the user, what they lack, the old ones, the signed out notice
import { mount, RouterLinkStub } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import DraftsView from './DraftsView.vue';

import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import type { PendingOuting } from '@/pwa/outing-queue';

const queue = vi.hoisted(() => ({
  value: null as unknown as {
    pending: PendingOuting[];
    ready: PendingOuting[];
    onDevice: number;
    syncing: boolean;
    publish: () => Promise<void>;
    remove: (id: string) => Promise<void>;
  },
}));
vi.mock('@/stores/outing-queue', () => ({ useOutingQueueStore: () => queue.value }));
vi.mock('@/stores/offline', () => ({ useOfflineStore: () => ({ online: true, savedDocs: [] }) }));
vi.mock('@/js/composables/pull-refresh', () => ({ usePullRefresh: () => {} }));

const draft = (id: string, overrides: Partial<PendingOuting> = {}): PendingOuting => ({
  id,
  queuedAt: Date.now(),
  owner: 7,
  payload: { locales: [{ lang: 'fr', title: id }] },
  title: id,
  attempts: 0,
  lastError: null,
  needsRouteAssoc: false,
  routeNote: '',
  missing: [],
  conflict: false,
  freezeReason: null,
  ambiguous: false,
  ...overrides,
});

function mountPage({ isLogged = true } = {}) {
  return mount(DraftsView, {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        HtmlHeader: true,
        InputDocument: true,
        FaIcon: true,
      },
      mocks: { $route: { fullPath: '/drafts' } },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $language: { current: 'en' },
          $user: { id: isLogged ? 7 : null, isLogged },
        } as never,
      },
    },
  });
}

const titles = (wrapper: ReturnType<typeof mountPage>) =>
  wrapper.findAll('.draft .has-text-weight-semibold').map((title) => title.text());

describe('DraftsView', () => {
  beforeEach(() => {
    queue.value = reactive({
      pending: [],
      ready: [],
      onDevice: 0,
      syncing: false,
      publish: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    });
  });

  it('lists the drafts, the latest first, with what each one lacks', () => {
    queue.value.pending = [
      draft('Older', { queuedAt: 1000, missing: ['title', 'routes'] }),
      draft('Latest', { queuedAt: 2000 }),
    ];
    queue.value.ready = [queue.value.pending[1]!];
    const wrapper = mountPage();

    expect(titles(wrapper)).toEqual(['Latest', 'Older']);
    const [latest, older] = wrapper.findAll('.draft');
    expect(latest!.text()).toContain('Ready to publish');
    expect(older!.text()).toContain('To complete');
    expect(older!.text()).toContain('To complete before publishing: title, routes');
  });

  it('continues a draft in the outing form', () => {
    queue.value.pending = [draft('d1')];
    const link = mountPage().findComponent(RouterLinkStub);

    expect(link.props('to')).toEqual({ name: 'outing-add', params: { lang: 'en' }, query: { draft: 'd1' } });
  });

  it('publishes the complete ones on demand, and nothing when none is complete', async () => {
    queue.value.pending = [draft('d1', { missing: ['title'] })];
    const wrapper = mountPage();
    const button = wrapper.get('.drafts-header button');
    expect(button.attributes('disabled')).toBeDefined();

    queue.value.ready = [draft('d2')];
    await wrapper.vm.$nextTick();
    await button.trigger('click');
    expect(queue.value.publish).toHaveBeenCalledOnce();
  });

  it('points out a draft forgotten for more than a month', () => {
    queue.value.pending = [draft('Old', { queuedAt: Date.now() - 31 * 24 * 3600 * 1000 }), draft('New')];
    // the latest first
    const [recent, old] = mountPage().findAll('.draft');

    expect(old!.text()).toContain('Saved more than a month ago');
    expect(recent!.text()).not.toContain('Saved more than a month ago');
  });

  it('deletes a draft once confirmed', async () => {
    queue.value.pending = [draft('d1')];
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const remove = mountPage().get('.draft .is-text');

    await remove.trigger('click');
    expect(queue.value.remove).not.toHaveBeenCalled();
    await remove.trigger('click');
    expect(queue.value.remove).toHaveBeenCalledExactlyOnceWith('d1');
    confirm.mockRestore();
  });

  it('says when there is none', () => {
    expect(mountPage().text()).toContain('No drafts');
  });

  it('signed out, says drafts of the device wait for their author to sign in', () => {
    queue.value.onDevice = 2;
    const wrapper = mountPage({ isLogged: false });

    expect(wrapper.text()).toContain('2 outing drafts on this device.');
    expect(wrapper.text()).not.toContain('No drafts');
  });
});
