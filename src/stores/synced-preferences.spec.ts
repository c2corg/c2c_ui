import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';

import { siteNoticeKey, useSyncedPreferencesStore, wins } from './synced-preferences';

import type { UiPreferences } from '@/js/apis/c2c/schemas';

// the user: a visitor unless a test signs in; the listener the store gives for the sign-in and renewal answers
type Listener = (preferences: UiPreferences, signedIn: boolean) => void;
const user = vi.hoisted(() => ({
  state: null as unknown as { isLogged: boolean; id: number | null },
  listeners: [] as Listener[],
}));
vi.mock('@/stores/user', () => ({
  useUserStore: () =>
    Object.assign(user.state, {
      onAccountPreferences: (listener: Listener) => user.listeners.push(listener),
    }),
}));

const network = vi.hoisted(() => ({ state: null as unknown as { online: boolean } }));
vi.mock('@/stores/offline', () => ({ useOfflineStore: () => network.state }));

// the API: the store of the account it keeps, merged as PATCH does
const api = vi.hoisted(() => ({
  store: {} as Record<string, { v: unknown; t: string }>,
  uiPreferences: vi.fn(),
  updateUiPreferences: vi.fn(),
}));
vi.mock('@/js/apis/c2c', () => ({ default: { userProfile: api } }));

const SERVER_TIME = '2026-12-10T12:00:00.000Z';
const STORAGE = 'SyncedPreferences.preferences';

const ok = (data: unknown) => Promise.resolve({ data });
const networkError = () => Promise.reject(new Error('Network Error'));
const refused = () => Promise.reject(Object.assign(new Error('Bad Request'), { response: { status: 400 } }));

function patchAsTheApi(changes: Record<string, unknown>) {
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) {
      delete api.store[key];
    } else {
      api.store[key] = { v: value, t: SERVER_TIME };
    }
  }
  return ok({ ...api.store });
}

const stored = () => JSON.parse(window.localStorage.getItem(STORAGE) ?? '{}');

// the promises of the store (requests, then their callbacks)
const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
  await nextTick();
};

// the account has these preferences, given in the sign-in answer
function signIn(id: number, preferences: UiPreferences) {
  api.store = { ...preferences };
  user.state.isLogged = true;
  user.state.id = id;
  user.listeners.forEach((listener) => listener(preferences, true));
}

beforeEach(() => {
  window.localStorage.clear();
  user.state = reactive({ isLogged: false, id: null as number | null });
  user.listeners = [];
  network.state = reactive({ online: true });
  api.store = {};
  api.uiPreferences.mockReset().mockImplementation(() => ok({ ...api.store }));
  api.updateUiPreferences.mockReset().mockImplementation(patchAsTheApi);
});

afterEach(() => {
  // its listeners of the window and the document go with it
  useSyncedPreferencesStore().$dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('wins', () => {
  const entry = (v: unknown, t: string) => ({ v, t });

  it('keeps the value set last', () => {
    expect(wins('favourites.order', entry('recent', '2026-12-02'), entry('alphabetical', '2026-12-01'))).toBe(true);
    expect(wins('favourites.order', entry('recent', '2026-12-01'), entry('alphabetical', '2026-12-02'))).toBe(false);
  });

  it('keeps the greatest value of a max key, whenever it was set', () => {
    expect(wins('board_announcement', entry('2026-12-05', '2026-01-01'), entry('2026-12-01', '2026-12-09'))).toBe(true);
    expect(wins('site_notice.fr', entry('2026-11-01', '2026-12-09'), entry('2026-12-01', '2026-01-01'))).toBe(false);
  });

  it('takes any value over none', () => {
    expect(wins('onboarding.done', entry(true, '2026-12-01'), undefined)).toBe(true);
  });
});

// an answer the test gives when it wants
function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('a visitor', () => {
  it('closes an announcement in Chinese under a key the API accepts', () => {
    const preferences = useSyncedPreferencesStore();
    expect(siteNoticeKey('zh_CN')).toBe('site_notice.zh_cn');

    preferences.set(siteNoticeKey('zh_CN'), '2026-12-01');

    expect(preferences.get('site_notice.zh_cn')).toBe('2026-12-01');
  });

  it('keeps a change another tab stored before this one stores its own', () => {
    const preferences = useSyncedPreferencesStore();
    // stored by another tab; its storage event not received yet
    const other = { visitor: { entries: { 'onboarding.done': { v: true, t: SERVER_TIME } }, pending: [] } };
    window.localStorage.setItem(STORAGE, JSON.stringify({ ...stored(), ...other }));

    preferences.set('favourites.order', 'recent');

    expect(Object.keys(stored().visitor.entries).sort()).toEqual(['favourites.order', 'onboarding.done']);
    expect(preferences.get('onboarding.done')).toBe(true);
  });

  it('keeps the values on the device only', async () => {
    const preferences = useSyncedPreferencesStore();
    preferences.set('tracking_invite.dismissed', true);
    await settle();

    expect(preferences.get('tracking_invite.dismissed')).toBe(true);
    expect(stored().visitor.entries['tracking_invite.dismissed'].v).toBe(true);
    expect(stored().visitor.pending).toEqual([]);
    expect(api.updateUiPreferences).not.toHaveBeenCalled();
    expect(api.uiPreferences).not.toHaveBeenCalled();
  });

  it('refuses a key or a value the store does not know', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const preferences = useSyncedPreferencesStore();

    preferences.set('theme', 'dark');
    preferences.set('favourites.order', 'random');

    expect(preferences.get('theme')).toBeUndefined();
    expect(preferences.get('favourites.order')).toBeUndefined();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('keeps the grey map setting, a boolean', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const preferences = useSyncedPreferencesStore();

    preferences.set('map.force_grey_with_slopes', false);
    expect(preferences.get('map.force_grey_with_slopes')).toBe(false);
    preferences.set('map.force_grey_with_slopes', 'no');
    expect(preferences.get('map.force_grey_with_slopes')).toBe(false);
  });

  it('ignores what is stored with a wrong value', () => {
    window.localStorage.setItem(
      STORAGE,
      JSON.stringify({ visitor: { entries: { 'favourites.order': { v: 3, t: SERVER_TIME } }, pending: [] } })
    );
    expect(useSyncedPreferencesStore().get('favourites.order')).toBeUndefined();
  });
});

describe('a signed-in user', () => {
  beforeEach(() => {
    user.state.isLogged = true;
    user.state.id = 7;
  });

  it('reads the account at start', async () => {
    api.store = { 'home.personal_feed': { v: true, t: SERVER_TIME } };
    const preferences = useSyncedPreferencesStore();
    await settle();

    expect(api.uiPreferences).toHaveBeenCalledTimes(1);
    expect(preferences.get('home.personal_feed')).toBe(true);
    expect(stored()['account.7'].entries['home.personal_feed']).toEqual({ v: true, t: SERVER_TIME });
  });

  it('sends a value set, and keeps the time the API gives', async () => {
    const preferences = useSyncedPreferencesStore();
    await settle();
    preferences.set('favourites.order', 'recent');
    expect(preferences.get('favourites.order')).toBe('recent');
    await settle();

    expect(api.updateUiPreferences).toHaveBeenCalledWith({ 'favourites.order': 'recent' });
    expect(stored()['account.7']).toEqual({
      entries: { 'favourites.order': { v: 'recent', t: SERVER_TIME } },
      pending: [],
      unmerged: [],
    });
  });

  it('keeps a value set without a network, and sends it when the network is back', async () => {
    const preferences = useSyncedPreferencesStore();
    await settle();
    api.updateUiPreferences.mockImplementationOnce(networkError);
    preferences.set('onboarding.done', true);
    await settle();
    expect(stored()['account.7'].pending).toEqual(['onboarding.done']);

    network.state.online = false;
    await settle();
    network.state.online = true;
    await settle();

    expect(api.updateUiPreferences).toHaveBeenLastCalledWith({ 'onboarding.done': true });
    expect(stored()['account.7'].pending).toEqual([]);
    expect(preferences.get('onboarding.done')).toBe(true);
  });

  it('sends a value set again while a refused one was on its way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const preferences = useSyncedPreferencesStore();
    await settle();
    const first = deferred();
    api.updateUiPreferences.mockImplementationOnce(() => first.promise);
    preferences.set('favourites.order', 'recent');
    preferences.set('favourites.order', 'alphabetical');
    first.reject(Object.assign(new Error('Bad Request'), { response: { status: 400 } }));
    await settle();

    expect(api.updateUiPreferences).toHaveBeenLastCalledWith({ 'favourites.order': 'alphabetical' });
    expect(api.store['favourites.order'].v).toBe('alphabetical');
  });

  it('does not take a read of the account older than a value sent meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const preferences = useSyncedPreferencesStore();
    await settle();
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
    const read = deferred();
    api.uiPreferences.mockImplementationOnce(() => read.promise);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();

    preferences.set('home.personal_feed', true);
    await settle();
    read.resolve({ data: {} });
    await settle();

    expect(preferences.get('home.personal_feed')).toBe(true);
  });

  it('sends what waits for the account signed in while the former one was sending', async () => {
    const preferences = useSyncedPreferencesStore();
    await settle();
    const first = deferred();
    api.updateUiPreferences.mockImplementationOnce(() => first.promise);
    preferences.set('onboarding.done', true);

    user.state.id = 8;
    await settle();
    preferences.set('favourites.order', 'recent');
    first.resolve({ data: {} });
    await settle();

    expect(api.updateUiPreferences).toHaveBeenLastCalledWith({ 'favourites.order': 'recent' });
    expect(stored()['account.8'].pending).toEqual([]);
  });

  it('drops a value the API refuses', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const preferences = useSyncedPreferencesStore();
    await settle();
    api.updateUiPreferences.mockImplementationOnce(refused);
    preferences.set('onboarding.done', true);
    await settle();

    expect(api.updateUiPreferences).toHaveBeenCalledTimes(1);
    expect(stored()['account.7'].pending).toEqual([]);
  });

  it('reads the account again in the foreground, at most every 5 minutes, after sending what waits', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const preferences = useSyncedPreferencesStore();
    await settle();
    expect(api.uiPreferences).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.uiPreferences).toHaveBeenCalledTimes(1);

    // closed on another device
    api.store = { board_announcement: { v: '2026-12-09', t: SERVER_TIME } };
    // set here without a network
    api.updateUiPreferences.mockImplementationOnce(networkError);
    preferences.set('home.personal_feed', true);
    await settle();

    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();

    expect(api.uiPreferences).toHaveBeenCalledTimes(2);
    const sent = api.updateUiPreferences.mock.invocationCallOrder.at(-1)!;
    expect(sent).toBeLessThan(api.uiPreferences.mock.invocationCallOrder.at(-1)!);
    expect(preferences.get('board_announcement')).toBe('2026-12-09');
    expect(preferences.get('home.personal_feed')).toBe(true);
  });

  it('takes the values of the renewal answer, but not over a value waiting to be sent', async () => {
    const preferences = useSyncedPreferencesStore();
    await settle();
    api.updateUiPreferences.mockImplementationOnce(networkError);
    preferences.set('favourites.order', 'recent');
    await settle();

    user.listeners.forEach((listener) =>
      listener(
        {
          'favourites.order': { v: 'alphabetical', t: SERVER_TIME },
          'onboarding.done': { v: true, t: SERVER_TIME },
        },
        false
      )
    );

    expect(preferences.get('favourites.order')).toBe('recent');
    expect(preferences.get('onboarding.done')).toBe(true);
  });

  it('goes back to the copy of the visitors when signing out, and keeps the account one', async () => {
    api.store = { 'tracking_invite.dismissed': { v: true, t: SERVER_TIME } };
    const preferences = useSyncedPreferencesStore();
    await settle();
    expect(preferences.get('tracking_invite.dismissed')).toBe(true);

    user.state.isLogged = false;
    user.state.id = null;
    await settle();

    expect(preferences.get('tracking_invite.dismissed')).toBeUndefined();
    expect(stored()['account.7'].entries['tracking_invite.dismissed'].v).toBe(true);
  });
});

describe('the sign in', () => {
  it('keeps what was closed before signing in, and sends it to the account', async () => {
    const preferences = useSyncedPreferencesStore();
    preferences.set('site_notice.fr', '2026-12-05T10:00:00Z');
    preferences.set('tracking_invite.dismissed', true);
    preferences.set('board_announcement', '2026-11-01T10:00:00Z');

    signIn(7, {
      // closed on another device: an older announcement
      'site_notice.fr': { v: '2026-12-01T10:00:00Z', t: SERVER_TIME },
      // a more recent one than the visitor closed
      board_announcement: { v: '2026-12-01T10:00:00Z', t: SERVER_TIME },
      'onboarding.done': { v: true, t: SERVER_TIME },
    });
    await settle();

    expect(preferences.get('site_notice.fr')).toBe('2026-12-05T10:00:00Z');
    expect(preferences.get('tracking_invite.dismissed')).toBe(true);
    expect(preferences.get('board_announcement')).toBe('2026-12-01T10:00:00Z');
    expect(preferences.get('onboarding.done')).toBe(true);
    expect(api.updateUiPreferences).toHaveBeenCalledWith({
      'site_notice.fr': '2026-12-05T10:00:00Z',
      'tracking_invite.dismissed': true,
    });
    // the answer of the sign in is the read: none more
    expect(api.uiPreferences).not.toHaveBeenCalled();
  });

  it('sends once the token of the session is on the requests, not during the sign in', async () => {
    const preferences = useSyncedPreferencesStore();
    preferences.set('tracking_invite.dismissed', true);

    signIn(7, {});
    expect(api.updateUiPreferences).not.toHaveBeenCalled();

    await settle();
    expect(api.updateUiPreferences).toHaveBeenCalledWith({ 'tracking_invite.dismissed': true });
  });

  it('keeps the choice of the account made after the visitor one', async () => {
    const preferences = useSyncedPreferencesStore();
    preferences.set('favourites.order', 'recent');

    signIn(7, { 'favourites.order': { v: 'alphabetical', t: '2999-01-01T00:00:00.000Z' } });
    await settle();

    expect(preferences.get('favourites.order')).toBe('alphabetical');
    expect(api.updateUiPreferences).not.toHaveBeenCalled();
  });
});

describe('the values stored before', () => {
  beforeEach(() => {
    window.localStorage.setItem('Onboarding.preferences', JSON.stringify({ done: true }));
    window.localStorage.setItem(
      'SiteNotice.preferences',
      JSON.stringify({ 'readdenPostKey.fr': '2026-10-19', 'readdenPostKey.de': '2026-10-20' })
    );
    window.localStorage.setItem(
      'BoardAnnouncementWidget.preferences',
      JSON.stringify({ readdenPostKey: '2026-10-21' })
    );
    window.localStorage.setItem('HomeView.preferences', JSON.stringify({ isPersonal: true, feed: true }));
    window.localStorage.setItem('FavouritesView.preferences', JSON.stringify({ order: 'recent' }));
    window.localStorage.setItem('c2c.trackingInviteDismissed', 'true');
  });

  const expected = {
    'onboarding.done': true,
    'site_notice.fr': '2026-10-19',
    'site_notice.de': '2026-10-20',
    board_announcement: '2026-10-21',
    'home.personal_feed': true,
    'favourites.order': 'recent',
    'tracking_invite.dismissed': true,
  };

  it('are read once, then removed', () => {
    const preferences = useSyncedPreferencesStore();

    for (const [key, value] of Object.entries(expected)) {
      expect(preferences.get(key)).toEqual(value);
    }
    expect(JSON.parse(window.localStorage.getItem('Onboarding.preferences')!)).toEqual({});
    expect(JSON.parse(window.localStorage.getItem('SiteNotice.preferences')!)).toEqual({});
    expect(JSON.parse(window.localStorage.getItem('BoardAnnouncementWidget.preferences')!)).toEqual({});
    // the settings of the device stay
    expect(JSON.parse(window.localStorage.getItem('HomeView.preferences')!)).toEqual({ feed: true });
    expect(JSON.parse(window.localStorage.getItem('FavouritesView.preferences')!)).toEqual({});
    expect(window.localStorage.getItem('c2c.trackingInviteDismissed')).toBeNull();
    expect(stored().formerValuesRead).toBe(true);
  });

  it('do not replace a choice the account made on another device, nor a later announcement closed', async () => {
    user.state.isLogged = true;
    user.state.id = 7;
    api.store = {
      'favourites.order': { v: 'alphabetical', t: SERVER_TIME },
      board_announcement: { v: '2026-12-01', t: SERVER_TIME },
      'site_notice.fr': { v: '2026-10-01', t: SERVER_TIME },
    };
    const preferences = useSyncedPreferencesStore();
    await settle();

    expect(preferences.get('favourites.order')).toBe('alphabetical');
    expect(preferences.get('board_announcement')).toBe('2026-12-01');
    expect(preferences.get('site_notice.fr')).toBe('2026-10-19');
    const sent = Object.fromEntries(
      Object.entries(expected).filter(([key]) => !['favourites.order', 'board_announcement'].includes(key))
    );
    expect(api.updateUiPreferences).toHaveBeenCalledWith(sent);
  });

  it('stay where they are when the new copy cannot be stored', () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === STORAGE) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    });

    const preferences = useSyncedPreferencesStore();

    expect(preferences.get('onboarding.done')).toBe(true);
    expect(JSON.parse(window.localStorage.getItem('Onboarding.preferences')!)).toEqual({ done: true });
    expect(window.localStorage.getItem('c2c.trackingInviteDismissed')).toBe('true');
  });

  it('are sent to the account of a signed-in user', async () => {
    user.state.isLogged = true;
    user.state.id = 7;
    useSyncedPreferencesStore();
    await settle();

    expect(api.updateUiPreferences).toHaveBeenCalledWith(expected);
  });
});

it('follows a change made in another tab', async () => {
  const preferences = useSyncedPreferencesStore();
  const other = { visitor: { entries: { 'onboarding.done': { v: true, t: SERVER_TIME } }, pending: [] } };
  window.localStorage.setItem(STORAGE, JSON.stringify(other));
  window.dispatchEvent(new StorageEvent('storage', { key: STORAGE, storageArea: window.localStorage }));

  expect(preferences.get('onboarding.done')).toBe(true);
});
