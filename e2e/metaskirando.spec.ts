import type { Page } from '@playwright/test';

import { call } from './api.ts';
import { UI_API, expect, test } from './fixtures.ts';

// The outings of the partner sites come from the local API in fixture mode (see README.md: partners_transport=fixtures
// and `make harvest-partners` run once). The fixtures are synthetic, dated so that the newest ones are those of the
// harvest day, and hold broken items on purpose: some sources may be `degraded`, which is fine.

const VANOISE = 14409;

// the query of the outings the page lists first: the last 7 days in the time zone of the browser, as the store asks
// (weekRange in src/stores/partner-outings.ts), with its rows per request
const localDay = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const today = new Date();
const FIRST_WEEK = `/partner-outings?date=${localDay(
  new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6, 12)
)},${localDay(today)}&limit=200`;

type Row = { source: string; activities: string[]; areas: { document_id: number }[] };

test.beforeAll(async () => {
  const { total } = await call('/partner-outings');
  expect(total, 'partner outings in the API: has `make harvest-partners` run?').toBeGreaterThan(0);
});

test('the menu entry opens the list, grouped by date, with a badge and an external link per partner row', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('a[href="/metaskirando"]').first().click();
  await expect(page).toHaveURL(/\/metaskirando$/);

  const days = page.locator('[data-test=day]');
  await expect(days.first()).toBeVisible();
  const rows = page.locator('.partner-outing-row');
  expect(await days.count()).toBeGreaterThan(1);
  expect(await rows.count()).toBeGreaterThan(await days.count());
  await expect(page.locator('[data-test=date]').first()).toBeVisible();

  for (const [source, label] of [
    ['skitour', 'Skitour'],
    ['gulliver', 'Gulliver'],
  ]) {
    const row = rows.filter({ has: page.locator(`.source-badge--${source}`) }).first();
    await expect(row.locator('.source-badge')).toHaveText(label);
    const link = row.locator('[data-test=outing-link]');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('href', new RegExp(`^https://(www\\.)?${source}\\.`));
    await expect(link).toHaveAttribute('rel', /noopener/);
  }
});

test('the area filter keeps the outings of the area, and the URL follows', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Row[] };
  const inArea = all.items.filter((item) => item.areas.some((area) => area.document_id === VANOISE));
  expect(inArea.length, `rows in the area ${VANOISE} of the demo data`).toBeGreaterThan(0);
  expect(inArea.length).toBeLessThan(all.items.length);

  await page.goto('/metaskirando');
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  await page.locator('.filters').getByRole('textbox').fill('Vanoise');
  await page.locator('.dropdown-item-option').filter({ hasText: 'Vanoise' }).first().click();

  await expect(page).toHaveURL(new RegExp(`[?&]a=${VANOISE}\\b`));
  await expect(rows).toHaveCount(inArea.length);
  await expect(rows.first().locator('.outing-area')).toHaveText('Vanoise');
  // the selection stays visible next to the input
  await expect(page.locator('[data-test=areas] .tag')).toContainText('Vanoise');

  // the query is a shareable link
  await page.goto(`/metaskirando?a=${VANOISE}`);
  await expect(rows).toHaveCount(inArea.length);
});

test('the activity filter keeps the outings of the activity', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Row[] };
  const snowshoeing = all.items.filter((item) => item.activities.includes('snowshoeing'));
  expect(snowshoeing.length).toBeGreaterThan(0);
  expect(snowshoeing.length).toBeLessThan(all.items.length);

  await page.goto('/metaskirando');
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  await page.locator('[data-test=picker-trigger]').click();
  await page.locator('.picker-panel [data-activity="snowshoeing"]').click();

  await expect(page).toHaveURL(/[?&]act=snowshoeing\b/);
  await expect(rows).toHaveCount(snowshoeing.length);
});

test('the sources footer shows the health of each source', async ({ page }) => {
  const { sources } = (await call('/partner-outings/sources')) as {
    sources: { source: string; site_name: string; site_url: string }[];
  };
  // the demo data has at least these two; other sources may be added without breaking the test
  expect(sources.map((s) => s.source)).toEqual(expect.arrayContaining(['gulliver', 'skitour']));

  await page.goto('/metaskirando');
  const footer = page.locator('[data-test=sources] li');
  await expect(footer).toHaveCount(sources.length);
  // the footer names the sources with `site_name`, linked to `site_url` (the list answer has the ids only)
  for (const { source, site_name, site_url } of sources) {
    const line = footer.filter({ hasText: site_name });
    // `degraded` is still shown as updated: the source answered, only some items did not parse
    await expect(line).toContainText(/mis à jour|updated/i);
    await expect(line.locator('a')).toHaveAttribute('href', site_url);
    expect(source).toBeTruthy();
  }
  await expect(page.locator('[data-test=sources] .has-text-danger')).toHaveCount(0);
});

test('the activity icon of a non-ski row follows its activity', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: (Row & { title: string; author: unknown })[] };
  await page.goto('/metaskirando');
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  // the activity icon of a non-ski row is the one of its activity, not the ski one
  for (const activity of ['snowshoeing', 'hiking', 'rock_climbing']) {
    const item = all.items.find((i) => i.source === 'gulliver' && i.activities.includes(activity));
    expect(item, `a gulliver row of ${activity} in the demo data`).toBeTruthy();
    const row = rows.filter({ hasText: item!.title }).first();
    await expect(row.locator('.activity-icons svg')).toHaveAttribute('data-icon', activity);
  }
});

// The page lists the last week first, while the demo database stops in July 2026: its c2c
// outings never fall in that window. One of July is given the date of the newest partner outings in the answers of the
// API, as the API merges them (when the request asks for c2c).
async function withRecentC2cOuting(page: Page, baseURL: string) {
  const july = (await call('/partner-outings?sources=c2c&date=2026-07-01,2026-07-31&limit=1')) as { items: Item[] };
  const outing = july.items[0];
  if (!outing) {
    return null;
  }
  await page.route(new RegExp(`^${UI_API}/partner-outings(\\?|$)`), async (route) => {
    const url = new URL(route.request().url());
    const answer = (await call(`/partner-outings${url.search}`)) as { total: number; items: Item[] };
    const sources = url.searchParams.get('sources')?.split(',');
    if (!sources || sources.includes('c2c')) {
      answer.items.unshift({ ...outing, date: answer.items[0]?.date ?? outing.date });
      answer.total += 1;
    }
    await route.fulfill({ json: answer, headers: { 'access-control-allow-origin': new URL(baseURL).origin } });
  });
  return outing;
}

test('an outing of c2c shows in the list, among the partner ones, and on the map', async ({ page, baseURL }) => {
  const outing = await withRecentC2cOuting(page, baseURL!);
  test.skip(!outing, 'no c2c outing in July 2026 in this database');

  await page.goto('/metaskirando');
  // in the first day, with the partner outings of that day
  const firstDay = page.locator('[data-test=day]').first();
  const row = firstDay.locator(`.partner-outing-row[data-outing-id="${outing!.id}"]`);
  await expect(row).toBeVisible();
  await expect(row.locator('.source-badge')).toHaveText('camptocamp');
  expect(await firstDay.locator('.partner-outing-row').count()).toBeGreaterThan(1);
  // its page in the site
  const link = row.locator('[data-test=outing-link]');
  await expect(link).toHaveAttribute('href', `/outings/${outing!.document_id}`);
  await expect(link).not.toHaveAttribute('target', '_blank');

  // the legend of the map names the site
  await expect(page.locator('[data-test=legend]').getByText('camptocamp', { exact: true })).toBeVisible();

  // the source chips filter it as the others
  await page.locator('.source-chip[data-source=c2c]').click();
  await expect(row).toHaveCount(0);
});

// the map beside the list: the map of the site (C2cMap), its layers, its filter on the extent. It draws the outings in
// WebGL: their colours, approximate style and highlight are checked by the unit tests (C2cMap.spec.ts,
// PartnerOutingsMap.spec.ts), here only what is in the page around it
type Located = Row & { id: string; title: string; geometry: { geom: string; quality: string } | null };
const APPROXIMATE = ['summit', 'summit_match', 'area_centroid'];

test('the map of the site, with its layers, and a legend of the colours of the sources', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Located[] };
  const located = all.items.filter((item) => item.geometry);
  expect(located.length, 'located outings in the demo data').toBeGreaterThan(0);

  await page.goto('/metaskirando');
  const map = page.locator('[data-test=map]');
  await expect(map.locator('.c2c-map-canvas canvas')).toBeVisible();
  // the layer switcher of the site, its layer in the link
  await map.locator('.ol-control-layer-switcher-button button').click();
  await expect(map.locator('.ol-control-layer-switcher')).toBeVisible();

  // an entry per source on the map, and one for the approximate locations when there are some
  const sources = new Set(located.map((item) => item.source));
  const approximate = located.some((item) => APPROXIMATE.includes(item.geometry!.quality));
  await expect(page.locator('[data-test=legend] li')).toHaveCount(sources.size + (approximate ? 1 : 0));
  await expect(page.locator('[data-test=legend-approximate]')).toHaveCount(approximate ? 1 : 0);

  // the rows without a location stay in the list, and are counted
  const without = all.items.length - located.length;
  await expect(page.locator('.partner-outing-row')).toHaveCount(all.items.length);
  if (without > 0) {
    await expect(page.locator('[data-test=without-location]')).toContainText(String(without));
  }
});

test('the filter of the map on its extent filters the outings, and the URL follows', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Located[] };
  const rows = page.locator('.partner-outing-row');

  // a small extent in the Alps (EPSG:3857): the map fits it, and writes the extent it shows
  await page.goto('/metaskirando?bbox=650000,5600000,800000,5700000');
  await expect(page.locator('#filter-documents-with-map')).toBeChecked();
  await expect(page).toHaveURL(/[?&]bbox=-?\d+,-?\d+,-?\d+,-?\d+/);
  await expect.poll(() => rows.count()).toBeLessThan(all.items.length);

  // off: all the outings, and no bbox in the URL
  await page.locator('label[for=filter-documents-with-map]').click();
  await expect(page).not.toHaveURL(/bbox=/);
  await expect(rows).toHaveCount(all.items.length);

  // on: the extent of the map as it is
  await page.locator('label[for=filter-documents-with-map]').click();
  await expect(page).toHaveURL(/[?&]bbox=-?\d+,-?\d+,-?\d+,-?\d+/);
});

// the filters of the page: steep, sources, text, default areas, new since last visit
type Item = Located & {
  steep: boolean | null;
  author: { name: string | null } | null;
  document_id?: number;
  date: string;
};

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

test('the steep toggle keeps the steep outings, and the URL follows', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Item[] };
  const { items: steep } = (await call(`${FIRST_WEEK}&steep=true`)) as { items: Item[] };
  expect(steep.length, 'steep outings in the demo data').toBeGreaterThan(0);
  expect(steep.length).toBeLessThan(all.items.length);

  await page.goto('/metaskirando');
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  await page.locator('label[for=partner-outings-steep]').click();
  await expect(page).toHaveURL(/[?&]steep=1\b/);
  await expect(rows).toHaveCount(steep.length);

  // a link keeps it, and the map follows
  await page.goto('/metaskirando?steep=1');
  await expect(page.locator('[data-test=steep]')).toBeChecked();
  await expect(rows).toHaveCount(steep.length);

  await page.locator('label[for=partner-outings-steep]').click();
  await expect(page).not.toHaveURL(/steep=/);
  await expect(rows).toHaveCount(all.items.length);
});

test('the source chips list the sources of the API, and filter on them', async ({ page }) => {
  const { sources } = (await call('/partner-outings/sources')) as { sources: { source: string }[] };
  const kept = ['c2c', ...sources.map((s) => s.source).filter((source) => source !== 'skitour')];
  expect(kept, 'the sources of the demo data include skitour').toHaveLength(sources.length);
  const gulliver = (await call(`${FIRST_WEEK}&sources=${kept.join(',')}`)) as { items: Item[] };
  const all = (await call(FIRST_WEEK)) as { items: Item[] };
  expect(gulliver.items.length).toBeLessThan(all.items.length);

  await page.goto('/metaskirando');
  const chips = page.locator('[data-test=source-chips] .source-chip');
  await expect(chips).toHaveCount(sources.length + 1);
  await expect(chips.first()).toHaveAttribute('data-source', 'c2c');
  await expect(chips.and(page.locator('[aria-pressed=true]'))).toHaveCount(sources.length + 1);
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  await page.locator('.source-chip[data-source=skitour]').click();
  // the URL lists every source but skitour (in the order of the API)
  await expect.poll(() => new URL(page.url()).searchParams.get('sources')?.split(',').sort()).toEqual([...kept].sort());
  await expect(rows).toHaveCount(gulliver.items.length);
  await expect(page.locator('.partner-outing-row .source-badge--skitour')).toHaveCount(0);
  await expect(page.locator('.source-chip[data-source=skitour]')).toHaveAttribute('aria-pressed', 'false');

  // all of them on again is no filter
  await page.locator('.source-chip[data-source=skitour]').click();
  await expect(page).not.toHaveURL(/sources=/);
  await expect(rows).toHaveCount(all.items.length);
});

test('the text filter works on the loaded outings, without a request, and the URL follows', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Item[] };
  const word = 'cima';
  const matching = all.items.filter((item) => normalize(item.title).includes(word));
  expect(matching.length, `titles with "${word}" in the demo data`).toBeGreaterThan(0);
  expect(matching.length).toBeLessThan(all.items.length);

  await page.goto('/metaskirando');
  const rows = page.locator('.partner-outing-row');
  await expect(rows).toHaveCount(all.items.length);

  const requests: string[] = [];
  page.on('request', (request) => request.url().includes('/partner-outings') && requests.push(request.url()));
  await page.locator('[data-test=text-filter]').fill(word.toUpperCase());
  await expect(rows).toHaveCount(matching.length);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${word}`, 'i'));
  expect(requests).toEqual([]);

  await page.locator('[data-test=text-filter]').fill('zzzz no such outing');
  await expect(page.locator('[data-test=empty]')).toBeVisible();

  // together with another filter, from a link
  await page.goto(`/metaskirando?q=${word}&steep=1`);
  await expect(page.locator('[data-test=text-filter]')).toHaveValue(word);
  const { items: steep } = (await call(`${FIRST_WEEK}&steep=true`)) as { items: Item[] };
  await expect(rows).toHaveCount(steep.filter((item) => normalize(item.title).includes(word)).length);
});

test('the default view covers every activity, not only skiing', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Row[] };
  const others = all.items.filter((item) => !item.activities.includes('skitouring'));
  expect(others.length, 'outings of another activity in the demo data').toBeGreaterThan(0);

  await page.goto('/metaskirando');
  await expect(page.locator('.partner-outing-row')).toHaveCount(all.items.length);
  await expect(page).not.toHaveURL(/act=/);
  await expect(page.locator('.partner-outing-row .activity-icons svg[data-icon=snowshoeing]').first()).toBeVisible();
});

test('an anonymous visitor remembers default areas in the browser', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: Row[] };
  const inArea = all.items.filter((item) => item.areas.some((area) => area.document_id === VANOISE));
  expect(inArea.length).toBeGreaterThan(0);
  expect(inArea.length).toBeLessThan(all.items.length);
  const rows = page.locator('.partner-outing-row');

  await page.goto(`/metaskirando?a=${VANOISE}`);
  await expect(rows).toHaveCount(inArea.length);
  await page.locator('[data-test=remember-areas]').click();
  expect(await page.evaluate(() => localStorage.getItem('metaskirando.areas'))).toBe(`[${VANOISE}]`);

  // a visit without areas opens on them, and the link says so
  await page.goto('/metaskirando');
  await expect(page).toHaveURL(new RegExp(`[?&]a=${VANOISE}\\b`));
  await expect(rows).toHaveCount(inArea.length);
  await expect(page.locator('[data-test=areas] .tag')).toContainText('Vanoise');

  // the defaults come with the other filters of the link, and can be forgotten
  await page.goto('/metaskirando?act=hiking');
  await expect(page).toHaveURL(new RegExp(`[?&]a=${VANOISE}\\b`));
  await page.locator('[data-test=remember-areas]').click();
  expect(await page.evaluate(() => localStorage.getItem('metaskirando.areas'))).toBeNull();
  await page.goto('/metaskirando');
  await expect(rows).toHaveCount(all.items.length);
  await expect(page).not.toHaveURL(/[?&]a=/);
});

test('a blocked local storage does not break the page', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = () => {
      throw new Error('blocked');
    };
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      const original = Storage.prototype[method];
      // the other keys (the session, GDPR) keep working: the e2e fixtures need them
      Storage.prototype[method] = function (this: Storage, key: string, ...rest: string[]) {
        if (String(key).startsWith('metaskirando.')) {
          return blocked();
        }
        return (original as (...args: string[]) => string | null).call(this, key, ...rest);
      } as never;
    }
  });
  const all = (await call(FIRST_WEEK)) as { items: Row[] };
  await page.goto('/metaskirando');
  await expect(page.locator('.partner-outing-row')).toHaveCount(all.items.length);
});

test.describe('logged in', () => {
  test.use({ loggedIn: true });

  test('opens on the preferred areas of the account', async ({ page, data }) => {
    const all = (await call(FIRST_WEEK)) as { items: Row[] };
    const inArea = all.items.filter((item) => item.areas.some((area) => area.document_id === VANOISE));
    expect(inArea.length).toBeGreaterThan(0);
    expect(inArea.length).toBeLessThan(all.items.length);

    const { token } = data.user;
    const before = await call('/users/preferences', { token });
    const area = await call(`/areas/${VANOISE}`);
    // the preferred activity is skiing: the list still covers every activity
    await call('/users/preferences', {
      token,
      method: 'POST',
      body: { ...before, activities: ['skitouring'], areas: [area] },
    });
    try {
      await page.goto('/metaskirando');
      await expect(page).toHaveURL(new RegExp(`[?&]a=${VANOISE}\\b`));
      await expect(page).not.toHaveURL(/act=/);
      await expect(page.locator('.partner-outing-row')).toHaveCount(inArea.length);
      await expect(page.locator('[data-test=areas] .tag')).toContainText('Vanoise');
      await expect(page.locator('[data-test=remember-areas]')).toHaveCount(0);
      await expect(page.locator('[data-test=preferred-areas] a')).toHaveAttribute('href', /\/settings#account/);

      // a link with areas wins over the preferences
      await page.goto('/metaskirando?a=14295');
      await expect(page).toHaveURL(/[?&]a=14295\b/);
    } finally {
      await call('/users/preferences', { token, method: 'POST', body: before });
    }
  });
});

test('"new since last visit": nothing at the first visit, then what the source did not show before', async ({
  page,
}) => {
  const all = (await call(FIRST_WEEK)) as { items: Item[] };
  const { sources } = (await call('/partner-outings/sources')) as { sources: { source: string }[] };
  const rows = page.locator('.partner-outing-row');

  // the first visit: nothing is new, and each source is remembered
  await page.goto('/metaskirando');
  await expect(rows).toHaveCount(all.items.length);
  await expect(page.locator('[data-test=new]')).toHaveCount(0);
  await expect(page.locator('[data-test=only-new]')).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('metaskirando.visits')!));
  expect(Object.keys(stored).sort()).toEqual(sources.map((s) => s.source).sort());

  // a visit long after one that saw all the skitour outings but the first
  const skitour = all.items.filter((item) => item.source === 'skitour').map((item) => item.id);
  const fresh = skitour[0];
  await page.evaluate(
    ({ seen }) =>
      localStorage.setItem(
        'metaskirando.visits',
        JSON.stringify({ skitour: { seen, baseline: null, at: Date.now() - 3600_000 } })
      ),
    { seen: skitour.slice(1) }
  );
  await page.reload();
  await expect(rows).toHaveCount(all.items.length);
  const tagged = page.locator('.partner-outing-row:has([data-test=new])');
  await expect(tagged).toHaveCount(1);
  await expect(tagged).toHaveAttribute('data-outing-id', fresh);

  await page.locator('[data-test=only-new]').click();
  await expect(rows).toHaveCount(1);
  await expect(page).not.toHaveURL(/new/);
});

test('a row with a GPX track links its file, in a new tab', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: { id: string; gpx_url?: string | null }[] };
  const withGpx = all.items.filter((item) => item.gpx_url?.startsWith('https://'));
  // gpx_url is in the answers of the API from the version that harvests the GPX tracks of gulliver.it
  test.skip(!withGpx.length, 'no outing with a GPX track in the demo data');

  await page.goto('/metaskirando');
  await expect(page.locator('.partner-outing-row').first()).toBeVisible();
  await expect(page.locator('.partner-outing-row [data-test=gpx]')).toHaveCount(withGpx.length);
  const link = page.locator(`.partner-outing-row[data-outing-id="${withGpx[0].id}"] [data-test=gpx]`);
  await expect(link).toHaveAttribute('href', withGpx[0].gpx_url!);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  // no link inside another one
  await expect(page.locator('a a')).toHaveCount(0);
});

test('hovering a row with a stored track draws it on the map, with its credit', async ({ page }) => {
  const all = (await call(FIRST_WEEK)) as { items: { id: string; has_track?: boolean }[] };
  const withTrack = all.items.filter((item) => item.has_track);
  // has_track is in the answers of the API from the version that stores the tracks of the sources
  test.skip(!withTrack.length, 'no outing with a stored track in the demo data');

  await page.goto('/metaskirando');
  const row = page.locator(`.partner-outing-row[data-outing-id="${withTrack[0].id}"]`);
  await expect(row.locator('[data-test=track]')).toBeVisible();
  await expect(page.locator('[data-test=track-credit]')).toHaveCount(0);
  await row.hover();
  await expect(page.locator('[data-test=track-credit]')).toBeVisible();
  await page.locator('.metaskirando .subtitle').hover();
  await expect(page.locator('[data-test=track-credit]')).toHaveCount(0);
});
