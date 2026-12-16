// The page every test gets:
// - the UI's API requests (to http://localhost:6543, set at build time) go to E2E_API, and its answers carry the CORS
//   headers for the UI's origin (the local API allows only http://localhost:6553)
// - the UI uses the local API (BUILD_ENV=local builds default to production's); production's and the preprod's APIs are
//   blocked, so that no test reaches them
// - ads, analytics and the forum are blocked; the forum SSO after a login goes straight back to the UI
// - the other external requests (map tiles, Yeti layers) go through: blocking them hid the blank maps of #4728
// - page errors, console errors, Vue warnings, and failed requests to the UI or the API fail the test
// all of it for every tab of the test's browser context: the tabs it opens (Ctrl/Cmd+click) too
import { type Page, test as base, expect } from '@playwright/test';

import { API, type E2eData, readData } from './api.ts';

const BLOCKED =
  /^https?:\/\/([^/]*\.)?(googletagmanager|google-analytics|doubleclick|admysports|forum\.camptocamp|forum\.preprod\.camptocamp|api\.camptocamp|api\.preprod\.camptocamp)\./;

// the API of BUILD_ENV=local builds (vite.config.ts)
export const UI_API = 'http://localhost:6543';

// errors from what is blocked above, and from reCAPTCHA (login page), which has no key in local builds. A failed
// request to the UI or the API is reported by the response listener below, with its URL
const IGNORED = [
  /Failed to load resource/,
  /Error retrieving (site|board) announcement/,
  /Missing required parameters: sitekey/,
];

// what only production has (404 here, any other error is reported): documents the UI asks for by id, the edit forms' banners (EditionContainer.vue); the
// files of the images of the demo database, whose thumbnails the API proxy can't serve (a demo document opened in a tab)
const PRODUCTION_ONLY = /\/articles\/1110927\b|\/images\/proxy\//;

export const test = base.extend<{ loggedIn: boolean; gdprChosen: boolean }, { data: E2eData }>({
  // the documents created by global-setup.ts, and the logged in e2e user

  data: [async ({}, use) => use(readData()), { scope: 'worker' }],

  // a test logged in from the start: the session as the UI stores it after a login (one API login for all)
  loggedIn: [false, { option: true }],
  // the GDPR choice already made: until then, its banner covers the page top
  gdprChosen: [true, { option: true }],

  page: async ({ page, context, baseURL, data, loggedIn, gdprChosen }, use) => {
    const origin = new URL(baseURL!).origin;

    // a browser of a person to the UI, which shows no base layer to automated ones (src/js/automated-browser.ts)
    await context.addInitScript(() => {
      const userAgent = navigator.userAgent.replace('HeadlessChrome', 'Chrome');
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
      Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => userAgent });
    });
    await context.route(BLOCKED, (route) => route.abort());
    await context.route(/\/session\/sso\?/, (route) =>
      route.fulfill({
        status: 302,
        headers: { location: new URL(route.request().url()).searchParams.get('return_path')! },
      })
    );
    await context.route(`${UI_API}/**`, async (route) => {
      const request = route.request();
      const cors = {
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      };
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors });
        return;
      }
      // a request still running when the test ends (e.g. the logout's) is dropped
      // without the origin of the UI, which the local API rejects on another port than 6553 (the answer gets its CORS
      // headers here)
      const headers = { ...request.headers() };
      delete headers.origin;
      const response = await route.fetch({ url: request.url().replace(UI_API, API), headers }).catch(() => null);
      await (response ? route.fulfill({ response, headers: { ...response.headers(), ...cors } }) : route.abort()).catch(
        () => {}
      );
    });

    await context.addInitScript(
      ({ api, user, loggedIn, gdprChosen }) => {
        // not in a document without storage: the blank one a tab opened by the test starts with, a sandboxed frame
        try {
          window.sessionStorage.getItem('e2e-initialized');
        } catch {
          return;
        }
        // this tab on the local API, whatever the default of the server (E2E_REUSE_SERVER: npm run serve is on prod)
        window.sessionStorage.setItem('SiteConfiguration.backend', 'localhost');
        if (window.sessionStorage.getItem('e2e-initialized')) {
          return; // set once: a reload keeps what the test changed
        }
        window.sessionStorage.setItem('e2e-initialized', '1');
        if (gdprChosen) {
          window.localStorage.setItem(
            'Gdpr.preferences',
            JSON.stringify({ choice: { statistics: false, date: Date.now() } })
          );
        }
        if (loggedIn) {
          const session = {
            userName: user.username,
            id: user.id,
            lang: user.lang,
            roles: user.roles,
            name: user.name,
            forumUsername: user.forum_username,
            token: user.token,
            expire: user.expire,
          };
          window.localStorage.setItem('User.preferences', JSON.stringify({ [api]: session }));
        }
      },
      { api: UI_API, user: data.user, loggedIn, gdprChosen }
    );

    const problems: string[] = [];
    const isOwn = (url: string) => url.startsWith(origin) || url.startsWith(UI_API);
    const watch = (tab: Page) => {
      tab.on('pageerror', (error) => {
        if (!IGNORED.some((re) => re.test(error.message))) {
          problems.push(`page error: ${error.message}`);
        }
      });
      tab.on('console', (message) => {
        const text = message.text();
        if ((message.type() === 'error' || text.includes('[Vue warn]')) && !IGNORED.some((re) => re.test(text))) {
          problems.push(`console ${message.type()}: ${text.slice(0, 300)}`);
        }
      });
    };
    watch(page);
    context.on('page', watch);
    // on the context, which also sees the first response of a tab it opens (before its 'page' event)
    context.on('response', (response) => {
      const missing = response.status() === 404 && PRODUCTION_ONLY.test(response.url());
      if (isOwn(response.url()) && response.status() >= 400 && !missing) {
        problems.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });
    context.on('requestfailed', (request) => {
      // a request of a closed tab is dropped
      let closed = false;
      try {
        closed = request.frame().page().isClosed();
      } catch {
        // a service worker's request: no frame
      }
      if (isOwn(request.url()) && !closed) {
        problems.push(`failed ${request.method()} ${request.url()}: ${request.failure()?.errorText}`);
      }
    });

    await use(page);

    expect(problems, 'page errors, console errors and Vue warnings').toEqual([]);
  },
});

export { expect };

// logs in through the login page, as a user does
export const logIn = async (page: Page, { username, password }: { username: string; password: string }) => {
  await page.getByPlaceholder('Identifiant (ou email)').fill(username);
  await page.getByPlaceholder('Mot de passe', { exact: true }).first().fill(password);
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/users/login') && response.ok()),
    page.getByRole('button', { name: 'Se connecter' }).first().click(),
  ]);
  return response;
};

// expands the collapsed sections of an edit form, as a user does before editing them
export const expandSections = async (page: Page) => {
  const expand = page.getByRole('button', { name: 'Déplier' });
  while (await expand.count()) {
    await expand.first().click();
  }
};
