import { expect, test } from './fixtures.ts';

test.beforeEach(async ({ page }) => {
  // disclaimer accepted: until then, the Yeti content is hidden
  await page.addInitScript(() =>
    localStorage.setItem('Yeti.preferences', JSON.stringify({ 'yeti-disclaimer': 'validated' }))
  );
});

test('Yeti shows its map, and the down arrow on a tab moves the focus to its panel', async ({ page }) => {
  await page.goto('/yeti');
  await expect(page.locator('.ol-viewport canvas').first()).toBeVisible();

  const tab = page.locator('[role=tab][aria-selected=true]');
  await tab.focus();
  await page.keyboard.press('ArrowDown');

  await expect(
    page
      .locator('[role=tabpanel]')
      .filter({ has: page.locator(':focus') })
      .or(page.locator('[role=tabpanel]:focus'))
  ).toHaveCount(1);
});

// The regions of the bulletins cover the map: with them shown, a click on the map while the Météo tab is open must still
// give the forecast of the place, not the popup of the region under it
test('Yeti: a click on the map gives the forecast, over the regions of the bulletins', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'Yeti.preferences',
      JSON.stringify({ 'yeti-disclaimer': 'validated', 'yeti-map-layers-overlays': { avalanche: true } })
    )
  );
  // the widget of Meteoblue: its address is what tells the place that was clicked
  await page.route(/meteoblue\.com/, (route) => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  // one region over the whole Alps, whatever the regions of the API
  const regions = page.waitForResponse(/:6543\/avalanche-regions/);
  await page.route(/:6543\/avalanche-regions/, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { id: 'FR-E2E', name: 'E2E', country: 'FR' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-5, 40],
                  [15, 40],
                  [15, 50],
                  [-5, 50],
                  [-5, 40],
                ],
              ],
            },
          },
        ],
      }),
    })
  );
  await page.goto('/yeti');
  await page.getByRole('tab', { name: 'Météo' }).click();

  const canvas = page.locator('canvas.maplibregl-canvas').first();
  await expect(canvas).toBeVisible();
  await regions;
  // the region is drawn on the next frames
  await page.waitForTimeout(1000);
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(page.locator('iframe[src*="meteoblue.com"]')).toBeVisible();
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
});
