// The outing drafts of the device (src/stores/outing-queue.ts): saved whatever is filled in, listed on their page and
// in the user menu, continued from the form, proposed again by a new outing form, deleted. Nothing is published here:
// the publication from a draft is covered by the unit tests of the form and the store
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

const KEY = 'queue:pending-outings';

// the drafts as IndexedDB keeps them (idb-keyval's default store)
const storedDrafts = (page: Page) =>
  page.evaluate(
    (key) =>
      new Promise<
        { id: string; title: string; missing?: string[]; payload: { associations?: { routes?: unknown[] } } }[]
      >((resolve, reject) => {
        const request = indexedDB.open('keyval-store');
        request.onupgradeneeded = () => request.result.createObjectStore('keyval');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const get = request.result.transaction('keyval').objectStore('keyval').get(key);
          get.onsuccess = () => resolve(get.result ?? []);
        };
      }),
    KEY
  );

const writeDrafts = (page: Page, drafts: unknown[]) =>
  page.evaluate(
    ([key, value]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('keyval-store');
        request.onupgradeneeded = () => request.result.createObjectStore('keyval');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction('keyval', 'readwrite');
          transaction.objectStore('keyval').put(value, key);
          transaction.oncomplete = () => resolve();
        };
      }),
    [KEY, drafts] as const
  );

// a page whose requests are all answered: leaving one while its requests run fails the test (fixtures.ts)
async function openQuietly(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

test.describe('signed in', () => {
  test.use({ loggedIn: true });

  test('a partial outing is kept as a draft, continued, proposed again, then deleted', async ({ page, data }) => {
    await openQuietly(page, '/drafts');
    await writeDrafts(page, []);

    // only a date and an activity: the form keeps it without asking for the rest
    await openQuietly(page, '/outings/add/fr');
    const dates = page.locator('input[type=date]');
    await dates.first().fill('2026-11-28');
    await page.getByText('Randonnée / Trail').first().click();
    await page.locator('.keep-on-phone button').click();

    await expect(page).toHaveURL(/\/drafts$/);
    await expect(page.locator('.draft')).toHaveCount(1);
    let [draft] = await storedDrafts(page);
    expect(draft!.missing).toEqual(expect.arrayContaining(['title', 'routes']));

    // the user menu leads to it, with its number
    await page.locator('.user-menu-button').click();
    await expect(page.locator('a.dropdown-item[href="/drafts"]')).toContainText('1');
    await page.keyboard.press('Escape');

    // continued: the form opens with what was filled in, then keeps the title added
    await page.locator('.draft a.button.is-primary').click();
    await expect(page).toHaveURL(new RegExp(`draft=${draft!.id}`));
    await expect(dates.first()).toHaveValue('2026-11-28');
    await page
      .locator('.field', { has: page.locator('label', { hasText: /^\s*Titre\s*\*?\s*$/ }) })
      .locator('input')
      .fill('Brouillon e2e');
    await page.locator('.keep-on-phone button').click();
    await expect(page).toHaveURL(/\/drafts$/);
    [draft] = await storedDrafts(page);
    expect(draft!.title).toBe('Brouillon e2e');
    expect(draft!.missing).not.toContain('title');

    // a new outing from nowhere proposes it
    await openQuietly(page, '/outings/add/fr');
    await expect(page.locator('.drafts-proposal')).toContainText('Brouillon e2e');

    // from a route's page: the draft without a route is continued with that route
    await openQuietly(page, `/outings/add/fr?r=${data.route}`);
    await page.locator('.drafts-proposal a.button').click();
    await expect(page).toHaveURL(new RegExp(`draft=${draft!.id}.*r=${data.route}`));
    await page.locator('.keep-on-phone button').click();
    await expect(page).toHaveURL(/\/drafts$/);
    [draft] = await storedDrafts(page);
    expect(draft!.payload.associations?.routes).toHaveLength(1);
    expect(draft!.missing).not.toContain('routes');

    // deleted once confirmed
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('.draft button.is-text').click();
    await expect(page.locator('.draft')).toHaveCount(0);
    expect(await storedDrafts(page)).toEqual([]);

    // no drafts: no menu entry
    await page.locator('.user-menu-button').click();
    await expect(page.locator('a.dropdown-item[href="/drafts"]')).toHaveCount(0);
  });
});

test('signed out, the drafts page says drafts wait on the device for their author', async ({ page }) => {
  await openQuietly(page, '/drafts');
  await writeDrafts(page, [
    {
      id: 'pending_e2e',
      queuedAt: Date.now(),
      owner: 1,
      payload: { locales: [{ lang: 'fr', title: 'Autre compte' }] },
      title: 'Autre compte',
      attempts: 0,
      lastError: null,
      needsRouteAssoc: false,
      routeNote: '',
      missing: ['routes'],
      conflict: false,
      freezeReason: null,
      ambiguous: false,
    },
  ]);

  await openQuietly(page, '/drafts');
  await expect(page.locator('.drafts-view')).toContainText('1');
  await expect(page.locator('.draft')).toHaveCount(0);
  expect(await page.locator('.drafts-view').textContent()).not.toContain('Autre compte');

  await writeDrafts(page, []);
});
