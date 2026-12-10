// The preferences of the user kept on all their devices: what they closed or already saw (a banner, the welcome tour)
// and a few choices of theirs (the personal feed, the order of the favourites). The API keeps them for a signed-in
// user (/users/ui-preferences, v6_api #2694). The settings of a device (theme, text size, map, list display) stay in
// the local storage of the device only (getPreferences).
//
// Only the keys of SPECS are kept here, each one with the schema of its value and the rule that merges two values:
//   - newest: the value set last wins;
//   - max: the greatest value wins, e.g. the date of the last announcement closed.
//
// The page always reads the copy in the local storage: one per account, one for the visitors. Signed in:
//   - a value set is stored at once, then sent to the API; without a network it waits, and is sent when the network
//     is back;
//   - the sign-in answer gives the values of the account: they are merged with those of the visitors' copy (what was
//     closed before signing in stays closed), and what the account lacks is sent to it;
//   - the renewal answer, and a read when the app comes back to the foreground (at most every 5 minutes), bring what
//     was changed on another device. What waits to be sent is sent first, so that a read cannot undo it.
// Signing out goes back to the visitors' copy; the copy of the account stays on the device for the next sign in.
import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, watch } from 'vue';
import * as z from 'zod/mini';

import c2c from '@/js/apis/c2c';
import type { UiPreferences } from '@/js/apis/c2c/schemas';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useOfflineStore } from '@/stores/offline';
import { useUserStore } from '@/stores/user';

type Rule = 'newest' | 'max';

interface Spec {
  pattern: RegExp;
  schema: z.ZodMiniType;
  rule: Rule;
}

// the keys kept on the account (the API accepts ^[a-z0-9_.-]{1,64}$)
const SPECS: Spec[] = [
  // the welcome tour was seen (src/components/app/onboarding.ts)
  { pattern: /^onboarding\.done$/, schema: z.boolean(), rule: 'newest' },
  // the last forum announcement closed, by language: the date of its post (src/views/SiteNotice.vue)
  { pattern: /^site_notice\.[a-z]{2}$/, schema: z.string(), rule: 'max' },
  // the last board announcement closed: the date of its post (BoardAnnoucementWidget.vue)
  { pattern: /^board_announcement$/, schema: z.string(), rule: 'max' },
  // the invitation to link a tracking account was closed (TrackingInvite.vue)
  { pattern: /^tracking_invite\.dismissed$/, schema: z.boolean(), rule: 'newest' },
  // the personal feed of the home page (HomeView.vue)
  { pattern: /^home\.personal_feed$/, schema: z.boolean(), rule: 'newest' },
  // the order of the favourites (FavouritesView.vue)
  { pattern: /^favourites\.order$/, schema: z.enum(['alphabetical', 'recent']), rule: 'newest' },
];

// a value, and when it was set: by the API for the values of the account, by this device for the others
export interface Entry {
  v: unknown;
  t: string;
}

interface Copy {
  entries: Record<string, Entry>;
  // the keys set on this device that the API does not have yet (signed in only)
  pending: string[];
  // the keys read from the former storage of this device, merged with the account at its next read (signed in only)
  unmerged: string[];
}

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const VISITOR = 'visitor';

const specOf = (key: string) => SPECS.find((spec) => spec.pattern.test(key));

export const isValid = (key: string, value: unknown) => specOf(key)?.schema.safeParse(value).success ?? false;

// whether `candidate` replaces `current` (undefined: none)
export function wins(key: string, candidate: Entry, current: Entry | undefined): boolean {
  if (!current) {
    return true;
  }
  if (specOf(key)?.rule === 'max') {
    return String(candidate.v) > String(current.v);
  }
  return (Date.parse(candidate.t) || 0) > (Date.parse(current.t) || 0);
}

// the valid entries of a store of the API, or of a stored copy
function validEntries(entries: Record<string, Entry> | UiPreferences | undefined): Record<string, Entry> {
  return Object.fromEntries(
    Object.entries(entries ?? {}).filter(
      ([key, entry]) => entry && typeof entry.t === 'string' && isValid(key, entry.v)
    ) as [string, Entry][]
  );
}

// the API refused the change (400, 422): sent again, it would be refused again. Any other error (no network, a 5xx, a
// session ended) keeps it waiting
const isRefused = (error: unknown) =>
  [400, 422].includes((error as { response?: { status?: number } } | null)?.response?.status ?? 0);

// The values stored locally before this store, read once into it, then removed. In the local storage of the device:
// the getPreferences name, its property, and the key here; `prefix`: every property starting with it
const FORMER_VALUES: { name: string; property: string; key: (property: string) => string; prefix?: boolean }[] = [
  { name: 'Onboarding', property: 'done', key: () => 'onboarding.done' },
  {
    name: 'SiteNotice',
    property: 'readdenPostKey.',
    prefix: true,
    key: (property) => 'site_notice.' + property.slice('readdenPostKey.'.length),
  },
  { name: 'BoardAnnouncementWidget', property: 'readdenPostKey', key: () => 'board_announcement' },
  { name: 'HomeView', property: 'isPersonal', key: () => 'home.personal_feed' },
  { name: 'FavouritesView', property: 'order', key: () => 'favourites.order' },
];
const FORMER_TRACKING_INVITE = 'c2c.trackingInviteDismissed';

export const useSyncedPreferencesStore = defineStore('synced-preferences', () => {
  const user = useUserStore();
  const offline = useOfflineStore();
  const storage = getPreferences('SyncedPreferences');
  // as it is now: another tab may have changed it since this one read it
  storage.reload();

  const accountId = computed(() => (user.isLogged && user.id !== null ? user.id : null));
  const owner = (id: number | null) => (id === null ? VISITOR : `account.${id}`);

  function read(name: string): Copy {
    const stored = storage.get<Partial<Copy> | undefined>(name);
    const entries = validEntries(stored?.entries);
    const keys = (list: unknown) => (Array.isArray(list) ? list.filter((key) => key in entries) : []);
    return { entries, pending: keys(stored?.pending), unmerged: keys(stored?.unmerged) };
  }

  // when the account was last read (its store, from the API)
  let lastRead = 0;

  // the copy of the account signed in, or the visitors' one
  let copyOwner = owner(accountId.value);
  const copy = ref<Copy>(read(copyOwner));

  function save() {
    try {
      storage.set(copyOwner, copy.value);
    } catch {
      // storage blocked or full: kept for this visit
    }
  }

  function useCopyOf(id: number | null) {
    const name = owner(id);
    if (name !== copyOwner) {
      copyOwner = name;
      copy.value = read(name);
      // another account: read it at once
      lastRead = 0;
    }
  }

  // the value of a key, or undefined (none, or not valid)
  function get<T>(key: string): T | undefined {
    const entry = copy.value.entries[key];
    return entry && isValid(key, entry.v) ? (entry.v as T) : undefined;
  }

  function set(key: string, value: unknown) {
    if (!isValid(key, value)) {
      console.error(`Invalid synced preference ${key}:`, value);
      return;
    }
    const entries = { ...copy.value.entries, [key]: { v: value, t: new Date().toISOString() } };
    const pending = accountId.value === null ? [] : [...new Set([...copy.value.pending, key])];
    const unmerged = copy.value.unmerged.filter((other) => other !== key);
    copy.value = { entries, pending, unmerged };
    save();
    void flush();
  }

  // The store of the account replaces the copy, except the keys waiting to be sent. The values read from the former
  // storage are merged with it: kept, and to be sent, when they win
  function applyAccount(preferences: UiPreferences) {
    const entries = validEntries(preferences);
    const pending = new Set(copy.value.pending);
    for (const key of copy.value.unmerged) {
      if (wins(key, copy.value.entries[key], entries[key])) {
        pending.add(key);
      }
    }
    for (const key of pending) {
      entries[key] = copy.value.entries[key];
    }
    copy.value = { entries, pending: [...pending], unmerged: [] };
    save();
  }

  // Sends what waits, if there is a network. One send at a time: a value set meanwhile is sent by the next one
  let flushing: Promise<void> | null = null;
  function flush(): Promise<void> {
    if (!flushing) {
      flushing = send().finally(() => {
        flushing = null;
      });
    }
    return flushing;
  }

  async function send() {
    while (accountId.value !== null && copy.value.pending.length && offline.online) {
      const id = accountId.value;
      const sent = Object.fromEntries(copy.value.pending.map((key) => [key, copy.value.entries[key]]));
      const changes = Object.fromEntries(Object.entries(sent).map(([key, entry]) => [key, entry?.v ?? null]));
      try {
        const { data } = await c2c.userProfile.updateUiPreferences(changes);
        if (accountId.value !== id) {
          return;
        }
        // sent: no longer waiting, unless set again meanwhile
        const pending = copy.value.pending.filter((key) => copy.value.entries[key] !== sent[key]);
        copy.value = { ...copy.value, pending };
        applyAccount(data);
      } catch (error) {
        if (!isRefused(error) || accountId.value !== id) {
          return;
        }
        console.error('Synced preferences refused:', error);
        const pending = copy.value.pending.filter((key) => !(key in sent));
        copy.value = { ...copy.value, pending };
        save();
      }
    }
  }

  // sends what waits, then reads the store of the account again; `force`: even if read less than 5 minutes ago
  async function refresh(force = false) {
    if (accountId.value === null || !offline.online) {
      return;
    }
    const id = accountId.value;
    // what waits is sent anyway; only the read waits for its 5 minutes
    await flush();
    if (!force && Date.now() - lastRead < REFRESH_INTERVAL_MS) {
      return;
    }
    lastRead = Date.now();
    if (accountId.value !== id || copy.value.pending.length) {
      // signed out meanwhile, or not sent: read next time
      return;
    }
    try {
      const { data } = await c2c.userProfile.uiPreferences();
      if (accountId.value === id) {
        applyAccount(data);
        // the former values that won
        void flush();
      }
    } catch {
      // read next time
    }
  }

  // The sign in: the visitors' values that win over the account's are kept, and sent. The renewal: the account's
  user.onAccountPreferences((preferences, signedIn) => {
    const visitor = signedIn ? read(VISITOR).entries : {};
    useCopyOf(accountId.value);
    lastRead = Date.now();
    applyAccount(preferences);
    if (accountId.value === null) {
      return;
    }
    const won = Object.entries(visitor).filter(([key, entry]) => wins(key, entry, copy.value.entries[key]));
    if (won.length) {
      copy.value = {
        entries: { ...copy.value.entries, ...Object.fromEntries(won) },
        pending: [...new Set([...copy.value.pending, ...won.map(([key]) => key)])],
        unmerged: copy.value.unmerged,
      };
      save();
    }
    void flush();
  });

  // signed out, or in another tab: the copy of the visitors or of that account (read already when signed in here)
  watch(accountId, (id) => {
    useCopyOf(id);
    void refresh();
  });

  // another tab changed the copy
  function onStorage(event: StorageEvent) {
    if (event.storageArea === window.localStorage && event.key === storage.key) {
      storage.reload();
      copy.value = read(copyOwner);
    }
  }
  window.addEventListener('storage', onStorage);

  // back in the foreground, or the network is back: what waits is sent, and the account read again
  function onVisibility() {
    if (document.visibilityState === 'visible') {
      void refresh();
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  // the store disposed ($dispose, in the tests)
  onScopeDispose(() => {
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibility);
  });
  watch(
    () => offline.online,
    (online) => {
      if (online) {
        void refresh();
      }
    }
  );

  // The values stored before this store: read into the copy in use, then removed. Dated long ago: a choice of the
  // account made on another device wins over them (the greatest date of an announcement closed still wins)
  function readFormerValues() {
    if (storage.get('formerValuesRead')) {
      return;
    }
    const longAgo = new Date(0).toISOString();
    const found: [string, unknown][] = [];
    try {
      for (const { name, property, key, prefix } of FORMER_VALUES) {
        const preferences = getPreferences(name);
        preferences.reload();
        const properties = prefix
          ? Object.keys(preferences.data_).filter((stored) => stored.startsWith(property))
          : [property];
        for (const stored of properties) {
          const value = preferences.get(stored);
          if (value !== undefined) {
            found.push([key(stored), value]);
            preferences.remove(stored);
          }
        }
      }
      if (window.localStorage.getItem(FORMER_TRACKING_INVITE) === 'true') {
        found.push(['tracking_invite.dismissed', true]);
      }
      window.localStorage.removeItem(FORMER_TRACKING_INVITE);
      storage.set('formerValuesRead', true);
    } catch {
      // storage blocked: nothing to read
      return;
    }
    const kept = found.filter(
      ([key, value]) => isValid(key, value) && !(key in copy.value.entries) && value !== null && value !== ''
    );
    if (kept.length) {
      copy.value = {
        entries: { ...copy.value.entries, ...Object.fromEntries(kept.map(([key, v]) => [key, { v, t: longAgo }])) },
        pending: copy.value.pending,
        // signed in: merged with the account once read
        unmerged: accountId.value === null ? [] : kept.map(([key]) => key),
      };
      save();
    }
  }

  readFormerValues();
  void refresh(true);

  return { get, set, flush, refresh };
});
