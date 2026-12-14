// What leads to a document is a link (<a href>): Ctrl/Cmd+click, the middle button and a long press open it in a new
// tab, as anywhere on the web (issue #5426)
import { call } from './api.ts';
import { expect, test } from './fixtures.ts';

const DOCUMENT_PAGE = /^\/(waypoints|routes|outings|articles|books)\/\d+(\/|$)/;

// a summit of the demo database (the documents the e2e user creates may not be in the search yet)
const SEARCHED = 'Mont Blanc';

test('the search results of the top bar are links, opened in a new tab with Ctrl/Cmd+click', async ({
  page,
  context,
}) => {
  // the search comes from the API (Elasticsearch), which the v6_api syncer fills
  await expect
    .poll(async () => (await call(`/search?q=${encodeURIComponent(SEARCHED)}&t=w`)).waypoints?.total ?? 0, {
      message: `"${SEARCHED}" in the API search: is Elasticsearch filled?`,
      timeout: 30_000,
    })
    .toBeGreaterThan(0);

  await page.goto('/');
  await page.locator('.search-input input').fill(SEARCHED);
  const options = page.locator('.search-input .dropdown-item-option');
  await expect(options.first()).toBeVisible();

  // the results, not the links to create a document (also links) under "No match?"
  const results = page.locator('.search-input .dropdown-content > div:first-child .dropdown-item-option');
  const count = await results.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const result = results.nth(i);
    expect(await result.evaluate((element) => element.tagName)).toBe('A');
    expect(await result.getAttribute('href')).toMatch(DOCUMENT_PAGE);
  }
  const waypoint = results.and(page.locator('[href^="/waypoints/"]')).first();
  const href = (await waypoint.getAttribute('href'))!;

  // Ctrl (Cmd on a Mac) + click: a new tab, this one stays where it is, its dropdown open
  const home = page.url();
  const [opened] = await Promise.all([context.waitForEvent('page'), waypoint.click({ modifiers: ['ControlOrMeta'] })]);
  await expect(opened).toHaveURL(new RegExp(`${href}(/|$)`));
  await opened.close();
  expect(page.url()).toBe(home);
  await expect(waypoint).toBeVisible();

  // a plain click: the page of the document, here
  await waypoint.click();
  await expect(page).toHaveURL(new RegExp(`${href}(/|$)`));
});

// the table of the outings is not checked: on the demo database, an outing without author breaks its row (AuthorLink)
for (const [type, table] of [
  ['routes', true],
  ['outings', false],
  ['waypoints', true],
] as const) {
  test(`the ${type} of the list are links, as cards${table ? ' and in the table' : ''}`, async ({ page }) => {
    await page.goto(`/${type}`);
    const cards = page.locator('.document-card');
    await expect(cards.first()).toBeVisible();
    // polled: the list renders again when the search answers
    await expect
      .poll(() =>
        cards.evaluateAll(
          (elements, pattern) =>
            elements.length > 0 &&
            elements.every((card) =>
              new RegExp(pattern).test(card.querySelector('a[href]')?.getAttribute('href') ?? '')
            ),
          `^/${type}/\\d+`
        )
      )
      .toBe(true);

    if (!table) return;
    await page.locator('[data-icon="table-list"]').first().click();
    const rows = page
      .getByRole('grid')
      .getByRole('row')
      .filter({ has: page.getByRole('gridcell') });
    await expect(rows.first()).toBeVisible();
    // each row has a link to its document (and maybe others: its author, its areas)
    const rowLinks = await rows.evaluateAll(
      (elements, pattern) =>
        elements.map((row) =>
          [...row.querySelectorAll('a[href]')].some((link) => new RegExp(pattern).test(link.getAttribute('href')!))
        ),
      `^/${type}/\\d+`
    );
    // AG Grid renders the rows in view only: each of them, not as many as the cards
    expect(rowLinks.length).toBeGreaterThan(0);
    expect(rowLinks.every(Boolean)).toBe(true);
  });
}
