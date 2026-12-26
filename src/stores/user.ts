// The user: their session (token, roles...) and their language, kept in the local storage of the browser
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type { LoginResponse, UiPreferences } from '@/js/apis/c2c/schemas';
import type { SessionRefusal } from '@/js/apis/c2c/session-refusal';
import forum from '@/js/apis/forum';
import trackingService from '@/js/apis/tracking-service';
import config from '@/js/config';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useLanguageStore } from '@/stores/language';

// a remembered session is renewed when its token has less than this left (it lasts 14 days)
const RENEW_BEFORE_SECONDS = 7 * 24 * 3600;
// one tab renews at a time: the renewal revokes the token the other tabs share
const RENEW_LOCK = 'c2c-session-renewal';

const STORED_FIELDS = [
  'userName',
  'id',
  'lang',
  'roles',
  'name',
  'forumUsername',
  'token',
  'expire',
  'remember',
] as const;

type StoredUser = {
  userName: string | null;
  id: number | null;
  lang: string;
  roles: string[];
  name: string | null;
  forumUsername: string | null;
  token: string | null;
  expire: number | null;
  remember: boolean;
};

// An expired session is forgotten: the API refuses its token (401), so it cannot even be logged out. The forum session
// of this browser is closed with it (signOutOfForum).
function isExpired(expire: number | null): boolean {
  return !expire || Date.now() / 1000 > expire;
}

export const useUserStore = defineStore('user', () => {
  const language = useLanguageStore();

  // stored under the name of the former User component, so that existing sessions are kept
  const preferences = getPreferences('User');
  const data = preferences.get<Partial<StoredUser>>(config.urls.api, {});
  const expired = isExpired(data.expire ?? null);

  // The unique name, used to login
  const userName = ref(expired ? null : (data.userName ?? null));
  // unique numerical ID
  const id = ref(expired ? null : (data.id ?? null));
  // user lang, read write property everywhere : $user.lang
  // ($language.current is null only while the page updates after the first load)
  const lang = ref(data.lang ?? (language.current as string));
  // list of roles
  const roles = ref<string[]>(expired ? [] : (data.roles ?? []));
  // public name, a simple label
  const name = ref(expired ? null : (data.name ?? null));
  // forum name
  const forumUsername = ref(expired ? null : (data.forumUsername ?? null));
  // private token used for API auth
  const token = ref(expired ? null : (data.token ?? null));
  // token expiration date, in seconds
  const expire = ref(expired ? null : (data.expire ?? null));
  // "remember me" at the sign in: the session is renewed (the sessions stored before it was asked are remembered)
  const remember = ref(data.remember ?? true);

  if (expired && data.token) {
    signOutOfForum(data.forumUsername ?? null);
  }

  // why the API refused the session, until the next sign in: the navigation tells the user
  const sessionEnded = ref<SessionRefusal | null>(null);

  const isModerator = computed(() => roles.value.includes('moderator'));
  const isLogged = computed(() => Boolean(token.value));

  const stored = { userName, id, lang, roles, name, forumUsername, token, expire, remember };

  // told the UI preferences of the account that come with the sign in (signedIn: true) and the renewal answers
  // (src/stores/synced-preferences.ts): no request more
  const accountPreferencesListeners: ((preferences: UiPreferences, signedIn: boolean) => void)[] = [];
  function onAccountPreferences(listener: (preferences: UiPreferences, signedIn: boolean) => void) {
    accountPreferencesListeners.push(listener);
  }
  function tellAccountPreferences(preferences: UiPreferences | undefined, signedIn: boolean) {
    if (preferences) {
      accountPreferencesListeners.forEach((listener) => listener(preferences, signedIn));
    }
  }

  // Another tab signed in or out: follow it, and read the storage again, so that what this tab stores next does not
  // bring back the former session
  function onStorage(event: StorageEvent) {
    if (event.storageArea !== window.localStorage || event.key !== preferences.key) {
      return;
    }
    followStored();
  }
  window.addEventListener('storage', onStorage);

  // take the session stored by another tab
  function followStored() {
    preferences.reload();
    const other = preferences.get<Partial<StoredUser>>(config.urls.api, {});
    const otherExpired = isExpired(other.expire ?? null);
    token.value = otherExpired ? null : (other.token ?? null);
    expire.value = otherExpired ? null : (other.expire ?? null);
    roles.value = otherExpired ? [] : (other.roles ?? []);
    id.value = otherExpired ? null : (other.id ?? null);
    userName.value = otherExpired ? null : (other.userName ?? null);
    name.value = otherExpired ? null : (other.name ?? null);
    forumUsername.value = otherExpired ? null : (other.forumUsername ?? null);
    remember.value = other.remember ?? true;
    // the language of a session signed in there, as signIn() applies it: set first, so that no preference is sent
    if (!otherExpired && other.token && other.lang && other.lang !== lang.value) {
      lang.value = other.lang;
      language.setCurrent(other.lang);
    }
  }

  function needsRenewal() {
    return (
      isLogged.value &&
      remember.value &&
      expire.value !== null &&
      expire.value - Date.now() / 1000 < RENEW_BEFORE_SECONDS
    );
  }

  // Renew a remembered session whose token expires soon, so that it does not end while it is used. The tabs renew one
  // at a time (Web Locks): the renewal revokes the former token, so a tab waiting for the lock first takes the session
  // another tab may have renewed meanwhile.
  async function renewIfNeeded() {
    if (!needsRenewal()) {
      return;
    }
    if (navigator.locks) {
      await navigator.locks.request(RENEW_LOCK, renewOnce);
    } else {
      await renewOnce();
    }
  }

  async function renewOnce() {
    const current = token.value;
    followStored();
    if (token.value !== current || !needsRenewal()) {
      return;
    }
    try {
      const { data } = await c2c.userProfile.renew();
      if (token.value !== current) {
        // signed out or in meanwhile
        return;
      }
      token.value = data.token;
      expire.value = data.expire;
      roles.value = data.roles;
      name.value = data.name;
      forumUsername.value = data.forum_username;
      commitToLocalStorage();
      tellAccountPreferences(data.ui_preferences, false);
    } catch {
      // a refused session is forgotten (onSessionRefused); else the next check tries again
    }
  }

  function commitToLocalStorage() {
    preferences.set(config.urls.api, Object.fromEntries(STORED_FIELDS.map((field) => [field, stored[field].value])));
  }

  // Open the session of an answer of the API: its token, the user, their language and preferences
  function openSession(data: LoginResponse, rememberMe: boolean) {
    lang.value = data.lang;
    token.value = data.token;
    roles.value = data.roles;
    id.value = data.id;
    userName.value = data.username;
    name.value = data.name;
    forumUsername.value = data.forum_username;
    expire.value = data.expire;
    remember.value = rememberMe;
    sessionEnded.value = null;

    language.setCurrent(lang.value);
    commitToLocalStorage();
    tellAccountPreferences(data.ui_preferences, true);
  }

  // ApiData: the request, thenable; its then() returns the request itself, not the callback's promise
  function signIn(
    username: string,
    password: string,
    acceptTos: boolean,
    sso?: string,
    sig?: string,
    rememberMe = true
  ) {
    return c2c.userProfile.login(username, password, acceptTos, sso, sig, rememberMe).then((response) => {
      openSession(response.data, rememberMe);
      return response;
    });
  }

  // Validate a new account with the code of the registration email: the API signs its user in, remembered as the sign in
  // form does by default. A session already open in this browser (another account) is kept.
  function validateRegisterEmail(nonce: string) {
    return c2c.userProfile.validateRegisterEmail(nonce).then((response) => {
      if (!isLogged.value) {
        openSession(response.data, true);
      }
      return response;
    });
  }

  // asked before signing out (src/stores/favourites.ts sends what waits): one false keeps the session. Without any, the
  // sign out is done at once
  const signOutGuards: (() => Promise<boolean>)[] = [];
  function beforeSignOut(guard: () => Promise<boolean>) {
    signOutGuards.push(guard);
  }

  // whether the user is signed out
  async function signout() {
    for (const guard of signOutGuards) {
      if (!(await guard().catch(() => true))) {
        return false;
      }
    }
    c2c.userProfile.logout();
    signOutOfForum(forumUsername.value);
    forget();
    return true;
  }

  // The forum session of this browser ends with the camptocamp.org one: the sign in opened both (SSO), and the forum's
  // own sign out signs out of camptocamp.org (its logout_redirect). The other devices of the user keep theirs. Errors
  // are ignored: the camptocamp.org session ends anyway.
  function signOutOfForum(username: string | null) {
    forum.logout(username ?? 'current').catch(() => undefined);
  }

  // forget the session here, and in the other tabs through the storage
  function forget() {
    token.value = null;
    roles.value = [];
    id.value = null;
    userName.value = null;
    name.value = null;
    forumUsername.value = null;
    expire.value = null;

    commitToLocalStorage();
  }

  function updateAccount(
    currentpassword: string,
    newName: string | null,
    forum_username: string | null,
    email: string | null,
    is_profile_public: boolean | null,
    newpassword: string | null
  ) {
    return c2c.userProfile.account
      .post(currentpassword, newName, forum_username, email, is_profile_public, newpassword)
      .then(() => {
        forumUsername.value = forum_username === null ? forumUsername.value : forum_username;
        name.value = newName === null ? name.value : newName;
        commitToLocalStorage();
      });
  }

  function saveLangPreference(newLang: string) {
    // keep in last, because it will fail in read only mode
    if (isLogged.value && newLang !== lang.value) {
      lang.value = newLang;
      commitToLocalStorage();
      c2c.userProfile.update_preferred_language(lang.value);
    }
  }

  // the API refused the token, or the account is blocked: the session is over, no logout to send to the API
  c2c.onSessionRefused((reason) => {
    if (!isLogged.value) {
      return;
    }
    // another tab may have renewed the session (which revoked this token) before this tab was told: take its session
    const refused = token.value;
    followStored();
    if (token.value !== refused) {
      return;
    }
    signOutOfForum(forumUsername.value);
    forget();
    sessionEnded.value = reason;
  });

  watch(
    token,
    (value) => {
      c2c.setAuthorizationToken(value);
      trackingService.setAuthorizationToken(value);
    },
    { immediate: true }
  );

  commitToLocalStorage();

  return {
    userName,
    id,
    lang,
    roles,
    name,
    forumUsername,
    token,
    expire,
    isModerator,
    isLogged,
    remember,
    sessionEnded,
    beforeSignOut,
    onAccountPreferences,
    renewIfNeeded,
    signIn,
    validateRegisterEmail,
    signout,
    updateAccount,
    saveLangPreference,
  };
});

export type User = ReturnType<typeof useUserStore>;
