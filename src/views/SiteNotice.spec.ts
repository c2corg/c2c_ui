import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SiteNotice from './SiteNotice.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import forum from '@/js/apis/forum';
import { httpResponse } from '@/js/apis/http-test-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';
import { useUserStore } from '@/stores/user';

enableAutoUnmount(afterEach);

// jsdom computes no style for a detached element (v-show hidden would read as visible): mounted in the document
const mountSiteNotice = () =>
  mount(SiteNotice, {
    attachTo: document.body,
    global: {
      config: { globalProperties: { $user: { lang: 'fr' }, $gettext: (text: string) => text } as never },
    },
  });

// let pending promises settle, and node report unhandled rejections
const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('SiteNotice', () => {
  const onUnhandledRejection = vi.fn();

  beforeEach(() => {
    // no announcement closed
    window.localStorage.clear();
    onUnhandledRejection.mockClear();
    // stub the HTTP layer only, so that requests go through the real ApiData wrapper
    vi.spyOn(forum.http, 'get');
    process.on('unhandledRejection', onUnhandledRejection);
  });

  afterEach(() => {
    process.off('unhandledRejection', onUnhandledRejection);
    vi.restoreAllMocks();
  });

  it('shows a visible announcement', async () => {
    vi.mocked(forum.http.get).mockResolvedValue(
      httpResponse({
        data: {
          tags: ['visible'],
          post_stream: { posts: [{ updated_at: '2026-10-18', cooked: '<p>Header</p><p>Content</p>' }] },
        },
      })
    );

    const wrapper = mountSiteNotice();
    // shown once the module of forum-cooked.ts, with DOMPurify, is loaded (sanitizer.ts)
    await vi.waitFor(() => expect(wrapper.isVisible()).toBe(true));

    expect(wrapper.text()).toContain('Header');
    // the close button, an icon only, has a name for screen readers
    expect(wrapper.find('button.delete').attributes('aria-label')).toBe('Close');
  });

  it('shows nothing, and throws nothing, when the forum is unreachable', async () => {
    vi.mocked(forum.http.get).mockRejectedValue(new Error('Network Error'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const wrapper = mountSiteNotice();
    await flush();

    expect(error).toHaveBeenCalledWith('Error retrieving site announcement :', expect.any(Error));
    expect(onUnhandledRejection).not.toHaveBeenCalled();
    expect(wrapper.isVisible()).toBe(false);
  });

  it('hides once closed on another device, and shows again an announcement edited since', async () => {
    const announcement = (updatedAt: string) =>
      httpResponse({
        data: { tags: ['visible'], post_stream: { posts: [{ updated_at: updatedAt, cooked: '<p>Header</p>' }] } },
      });
    vi.mocked(forum.http.get).mockResolvedValue(announcement('2026-10-19'));
    const wrapper = mountSiteNotice();
    await vi.waitFor(() => expect(wrapper.isVisible()).toBe(true));

    useSyncedPreferencesStore().set('site_notice.fr', '2026-10-19');
    await flush();
    expect(wrapper.isVisible()).toBe(false);

    vi.mocked(forum.http.get).mockResolvedValue(announcement('2026-10-20'));
    const edited = mountSiteNotice();
    await vi.waitFor(() => expect(edited.isVisible()).toBe(true));
  });

  it('shows an announcement closed by the account once signed out, if the visitor did not close it', async () => {
    window.localStorage.setItem(
      'SyncedPreferences.preferences',
      JSON.stringify({
        formerValuesRead: true,
        'account.7': { entries: { 'site_notice.fr': { v: '2026-10-19', t: '2026-10-19T00:00:00Z' } }, pending: [] },
      })
    );
    // the account is not read again (no API in the tests)
    vi.spyOn(c2c.userProfile, 'uiPreferences').mockReturnValue(new ApiData(new Promise<never>(() => {})) as never);
    const user = useUserStore();
    user.token = 'token';
    user.id = 7;
    vi.mocked(forum.http.get).mockResolvedValue(
      httpResponse({
        data: { tags: ['visible'], post_stream: { posts: [{ updated_at: '2026-10-19', cooked: '<p>Header</p>' }] } },
      })
    );
    const wrapper = mountSiteNotice();
    await flush();
    expect(wrapper.isVisible()).toBe(false);

    user.token = null;
    user.id = null;

    await vi.waitFor(() => expect(wrapper.isVisible()).toBe(true));
    expect(wrapper.text()).toContain('Header');
  });

  it('remembers a closed announcement, with the synced preferences', async () => {
    vi.mocked(forum.http.get).mockResolvedValue(
      httpResponse({
        data: {
          tags: ['visible'],
          post_stream: { posts: [{ updated_at: '2026-10-19', cooked: '<p>Closed header</p>' }] },
        },
      })
    );
    const wrapper = mountSiteNotice();
    // shown once forum-cooked.ts, with DOMPurify, is loaded (sanitizer.ts)
    await vi.waitFor(() => expect(wrapper.isVisible()).toBe(true));

    await wrapper.find('button.delete').trigger('click');

    expect(wrapper.isVisible()).toBe(false);
    const stored = JSON.parse(window.localStorage.getItem('SyncedPreferences.preferences')!);
    expect(stored.visitor.entries['site_notice.fr'].v).toBe('2026-10-19');

    const next = mountSiteNotice();
    await flush();
    expect(next.isVisible()).toBe(false);
  });
});
