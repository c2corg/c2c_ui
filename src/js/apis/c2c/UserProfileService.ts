import { account, loginResponse, uiPreferences } from './schemas';
import type { Api, DocumentId } from './types';

import type { RequestOptions } from '@/js/apis/http';
import { isStandalone } from '@/pwa/install';

// what the account form changes: the current password, and the fields not left null
type AccountChanges = {
  currentpassword: string;
  name?: string;
  forum_username?: string;
  email?: string;
  is_profile_public?: boolean;
  newpassword?: string;
};

type LoginPayload = {
  username: string;
  password: string;
  accept_tos: boolean;
  // "remember me": a token of 14 days, renewed by the UI; else of a day
  remember: boolean;
  // signed in from the installed app: the API keeps the session longer (a year, 90 days in a browser)
  installed: boolean;
  discourse?: boolean;
  sso?: string;
  sig?: string;
};

export default class UserProfileService {
  preferences;
  following;
  partners;
  account;

  constructor(private api: Api) {
    this.preferences = {
      get() {
        return api.get('/users/preferences');
      },

      post(preferences: object) {
        return api.post('/users/preferences', preferences);
      },
    };

    this.following = {
      get() {
        return api.get('/users/following');
      },

      add(user_id: DocumentId) {
        return api.post('/users/follow', { user_id });
      },

      remove(user_id: DocumentId) {
        return api.post('/users/unfollow', { user_id });
      },

      isFollowing(user_id: DocumentId) {
        return api.get('/users/following-user/' + user_id);
      },
    };

    // the users of the recent outings of the user, the latest first
    this.partners = {
      get() {
        return api.get('/users/partners');
      },
    };

    this.account = {
      get() {
        return api.getValidated('/users/account', account);
      },

      post(
        currentpassword: string,
        name: string | null,
        forum_username: string | null,
        email: string | null,
        is_profile_public: boolean | null,
        newpassword: string | null
      ) {
        const payload: AccountChanges = {
          currentpassword,
        };

        if (name !== null) {
          payload.name = name;
        }

        if (is_profile_public !== null) {
          payload.is_profile_public = is_profile_public;
        }

        if (email !== null) {
          payload.email = email;
        }

        if (forum_username !== null) {
          payload.forum_username = forum_username;
        }

        if (newpassword !== null) {
          payload.newpassword = newpassword;
        }

        return api.post('/users/account', payload);
      },
    };
  }

  login(username: string, password: string, acceptTos: boolean, sso?: string, sig?: string, remember = true) {
    const payload: LoginPayload = {
      username,
      password,
      accept_tos: acceptTos,
      remember,
      installed: isStandalone(),
    };

    // present when the login was reached via a Discourse-initiated SSO
    // handshake (see the auth-sso route) - forwarded as-is, the API
    // verifies the signature server-side. Without them, `discourse` would
    // make the API fetch a nonce for the forum server-side, which Discourse
    // no longer accepts from the browser: the UI opens the forum session
    // itself after login instead (see LoginView onSuccessSigin()).
    if (sso && sig) {
      payload.discourse = true;
      payload.sso = sso;
      payload.sig = sig;
    }

    return this.api.postValidated('/users/login', loginResponse, payload);
  }

  // answers a Discourse SSO handshake started by the browser (see the auth-sso
  // route) for an already logged-in user: returns the signed forum URL that
  // opens the forum session.
  discourseRedirect(sso: string, sig: string) {
    return this.api.post('/users/discourse-redirect', { sso, sig });
  }

  // a new token for the session, with its lifetime; the API revokes the token of the request
  renew() {
    return this.api.postValidated('/users/renew', loginResponse);
  }

  // the forum session of this browser is closed by the UI (see the user store): `discourse` would make the API close the
  // forum sessions of the user on all their devices
  logout() {
    return this.api.post('/users/logout', {});
  }

  // the UI preferences of the account (src/stores/synced-preferences.ts). The browser keeps the answer and asks again
  // with its ETag: a 304 when nothing changed, which it answers from what it kept
  uiPreferences() {
    return this.api.getValidated('/users/ui-preferences', uiPreferences);
  }

  // The new value of each key given, null to remove it; the other keys are kept. Answers the whole store. Not sent
  // again with the token of the next session (src/js/apis/c2c/index.ts): it may be another account's; refused, the
  // changes wait and are sent with it
  updateUiPreferences(changes: Record<string, unknown>) {
    const options = { retriedWithCurrentToken: true } as RequestOptions;
    return this.api.patchValidated('/users/ui-preferences', uiPreferences, changes, options);
  }

  update_preferred_language(lang: string) {
    return this.api.post('/users/update_preferred_language', { lang });
  }

  requestPasswordChange(email: string) {
    return this.api.post('/users/request_password_change', { email });
  }

  // the breached passwords (Have I Been Pwned) of a SHA-1 prefix: `SUFFIX:COUNT` lines
  pwnedRange(prefix: string) {
    return this.api.get<string>(`/users/pwned_range/${prefix}`, { responseType: 'text' });
  }

  validateNewPassword(nonce: string, password: string) {
    return this.api.post('/users/validate_new_password/' + nonce, { password });
  }

  register(data: object) {
    return this.api.post('/users/register', data);
  }

  validateChangeEmail(nonce: string) {
    return this.api.post('/users/validate_change_email/' + nonce);
  }

  // the account is validated, and its user signed in: the answer of a login
  validateRegisterEmail(nonce: string) {
    return this.api.postValidated('/users/validate_register_email/' + nonce, loginResponse);
  }

  getProfile(user_Id: DocumentId) {
    return this.api.get(`/profiles/${user_Id}`);
  }
}
