// The autosave of the edit forms (src/pwa/edit-autosave.ts): nothing kept when nothing changed, a change kept when the
// form is left, offered back on the next edit, restored or discarded. Nothing is saved to the API here
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

// a little more than the delay of the writes (AUTOSAVE_DELAY)
const AFTER_WRITE = 3000;

const autosaveKeys = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const request = indexedDB.open('keyval-store');
        request.onupgradeneeded = () => request.result.createObjectStore('keyval');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const all = request.result.transaction('keyval').objectStore('keyval').getAllKeys();
          all.onsuccess = () => resolve((all.result as string[]).filter((key) => String(key).startsWith('autosave:')));
        };
      })
  );

// a page whose requests are all answered: leaving one while its requests run fails the test (fixtures.ts)
async function openQuietly(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

test.use({ loggedIn: true });

test('an edit form opened and left unchanged keeps no copy', async ({ page, data }) => {
  for (const path of [
    `/routes/edit/${data.route}/fr`,
    `/waypoints/edit/${data.waypoint}/fr`,
    `/outings/edit/${data.editedOuting}/fr`,
    '/routes/add/fr',
    '/outings/add/fr',
  ]) {
    await openQuietly(page, path);
    await expect(page.getByRole('button', { name: 'Enregistrer' }).first()).toBeVisible();
    await page.waitForTimeout(AFTER_WRITE);
    expect(await autosaveKeys(page), path).toEqual([]);
    await expect(page.locator('.autosave-offer')).toHaveCount(0);
  }
});

// the path and query of the page: compared as they are, no pattern to escape
const at = (page: Page) => {
  const url = new URL(page.url());
  return url.pathname + url.search;
};

// to another page within the app, as a link does: back is then the app's own navigation, as on a phone
async function goInApp(page: Page, path: string) {
  await page.evaluate((target) => {
    window.history.pushState(window.history.state, '', target);
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  }, path);
  await expect.poll(() => at(page)).toBe(path);
  await page.waitForLoadState('networkidle');
}

// a page of the app that asks nothing of the API: leaving it never cuts a request
const QUIET = '/app-guide';

test('a change left unsaved is offered back, restored, then discarded', async ({ page, data }) => {
  const path = `/routes/edit/${data.route}/fr`;
  const description = page.locator('textarea').first();
  const save = page.getByRole('button', { name: 'Enregistrer' }).first();
  await openQuietly(page, QUIET);
  await goInApp(page, path);
  await expect(save).toBeVisible();
  const original = await description.inputValue();

  // still typing when the phone's back button is pressed: the field has not given its text to the form yet
  await description.fill('Changed, then left by mistake');
  page.once('dialog', (dialog) => dialog.accept());
  await page.goBack();
  await expect.poll(() => at(page)).toBe(QUIET);
  await expect.poll(() => autosaveKeys(page)).toHaveLength(1);

  // back in the form: the copy is offered, the form shows the document as on the site until restored
  await goInApp(page, path);
  await expect(page.locator('.autosave-offer')).toBeVisible();
  await expect(description).toHaveValue(original);
  await page.locator('.autosave-offer .button.is-warning').click();
  await expect(page.locator('.autosave-offer')).toHaveCount(0);
  await expect(description).toHaveValue('Changed, then left by mistake');

  // left again, then discarded: no copy any more, the document as on the site
  page.once('dialog', (dialog) => dialog.accept());
  await page.goBack();
  await expect.poll(() => at(page)).toBe(QUIET);
  await goInApp(page, path);
  await page.locator('.autosave-offer .button.is-text').click();
  await expect(page.locator('.autosave-offer')).toHaveCount(0);
  await expect.poll(() => autosaveKeys(page)).toEqual([]);
  await expect(description).toHaveValue(original);
});
