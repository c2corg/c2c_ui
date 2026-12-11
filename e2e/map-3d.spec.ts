import { expect, test } from './fixtures.ts';

// the real MapLibre and deck.gl, which the unit tests mock: a MapLibre release that changes what deck.gl reads of the
// map leaves the flights draped (MapLibre 6.19, forum: "c'est redevenu tout plat"), with no error anywhere
test('the 3D view of a hike & fly draws its flight in the air', async ({ page, data }) => {
  await page.goto(`/outings/${data.flightOuting}`);
  const map = page.locator('.c2c-map').first();
  // from the keyboard: the side menu, open at this width, covers the map controls
  const button = map.getByRole('button', { name: '3D', exact: true });
  await button.focus();
  await button.press('Enter');
  // the terrain under the track is read from the network, deck.gl downloaded: slower than the default
  await expect(map).toHaveAttribute('data-flights', 'air', { timeout: 30_000 });
});

// the flyover fetches the tiles ahead of its camera, computed with the camera of MapLibre, which MapLibre does not
// export: 6.19 changed it, and the prefetch stopped without a word
test('the flyover fetches the tiles ahead of its camera', async ({ page, data }) => {
  // the fetches of the prefetch, told apart by their priority, which only fetchTile (map-3d-prefetch.ts) gives
  await page.addInitScript(() => {
    const page = window as unknown as { prefetched: string[] };
    page.prefetched = [];
    const fetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (init && 'priority' in init) page.prefetched.push(String(input));
      return fetch(input, init);
    };
  });
  await page.goto(`/outings/${data.flightOuting}`);
  const map = page.locator('.c2c-map').first();
  // from the keyboard: the side menu, open at this width, covers the map controls
  const play = map.getByRole('button', { name: 'Jouer la trace', exact: true });
  await play.focus();
  await play.press('Enter');
  await expect(page.locator('.map-flyover')).toHaveAttribute('data-prefetch', 'on', { timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { prefetched: string[] }).prefetched.length), {
      message: 'tiles fetched ahead',
    })
    .toBeGreaterThan(0);
});
