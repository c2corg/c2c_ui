// What leads to a document is a link (`<a href>`): Ctrl, Cmd and middle click open it in a new tab, a long press on a
// phone opens the menu of the system. The search dropdown of the top bar, and the cards of the lists
import { call } from './api.ts';
import { expect, test } from './fixtures.ts';

// the search comes from Elasticsearch, which the v6_api syncer fills
async function waitForIndexedRoutes() {
  await expect
    .poll(async () => (await call('/routes?limit=1')).total, {
      message: 'routes in the API search: is the v6_api syncer running?',
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
}

test('the results of the search of the top bar are links to the documents', async ({ page }) => {
  await waitForIndexedRoutes();
  await page.goto('/');

  await page.locator('.navigation .search-input input').fill('E2E');
  const options = page.locator('.navigation .search-input .dropdown-item-option');
  await expect(options.first()).toBeVisible();

  for (const option of await options.all()) {
    expect(await option.evaluate((element) => element.tagName)).toBe('A');
    await expect(option).toHaveAttribute('href', /^\/(waypoints|routes|articles|books)\/\d+/);
  }

  // a plain click goes to the page, as before
  const href = await options.first().getAttribute('href');
  await options.first().click();
  await expect(page).toHaveURL(new RegExp(`${href}`));
});

test('the cards of the lists are links to the documents', async ({ page }) => {
  await waitForIndexedRoutes();
  await page.goto('/routes');

  const cards = page.locator('.document-card, .card');
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) {
    await expect(card.locator('a[href^="/routes/"]').first()).toBeVisible();
  }
});

test('Ctrl+click on a result of the search opens a new tab', async ({ page, context }) => {
  await waitForIndexedRoutes();
  await page.goto('/');

  await page.locator('.navigation .search-input input').fill('E2E');
  const option = page.locator('.navigation .search-input .dropdown-item-option').first();
  await expect(option).toBeVisible();

  const [popup] = await Promise.all([context.waitForEvent('page'), option.click({ modifiers: ['Control'] })]);
  await expect(popup).toHaveURL(/\/(waypoints|routes|articles|books)\/\d+/);
  // this page stayed where it was
  expect(new URL(page.url()).pathname).toBe('/');
});
