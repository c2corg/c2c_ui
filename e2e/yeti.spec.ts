import { readFileSync } from 'node:fs';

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
// give the forecast of the place, not the bulletin of the region under it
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
  const regions = page.waitForResponse(/:6543\/avalanche\/regions\/polygons/);
  await page.route(/:6543\/avalanche\/regions\/polygons/, (route) =>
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
  await expect(page.getByRole('tab', { name: 'Bulletin' })).toHaveCount(0);
});

// The site is served with a Content-Security-Policy that the server of these tests does not send: with it, the image of
// the risk, a data: URL, was blocked, and only its orange frame was drawn. The policy is the one of docker/nginx.conf
test('Yeti draws the risk under the Content-Security-Policy of the site', async ({ page, baseURL }) => {
  const policy = /add_header Content-Security-Policy "([^"]+)"/
    .exec(readFileSync('docker/nginx.conf', 'utf8'))![1]
    // the nonce that Vite writes on the scripts, replaced by nginx
    .replace('$request_id', '__CSP_NONCE__')
    // the local API is not in https
    .replace('connect-src', 'connect-src http://localhost:6543');
  await page.route(`${baseURL}/yeti`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
  });
  await page.goto('/yeti');
  const canvas = page.locator('canvas.maplibregl-canvas').first();
  await expect(canvas).toBeVisible();

  // MapLibre fetches the images it is given as data: URLs
  expect(await page.evaluate(() => fetch('data:,ok').then((response) => response.text()))).toBe('ok');

  // the answer of the YETI service, given to the store: a blue image over the Alps
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'rgb(0, 0, 255)';
    context.fillRect(0, 0, 16, 16);
    const data = [
      canvas.toDataURL('image/png').split(',')[1],
      '-5,40,15,50',
      JSON.stringify({ items: [], comment: { fr: '', en: '' } }),
    ].map((text) => `<wps:ComplexData>${text}</wps:ComplexData>`);
    const root = [...document.querySelectorAll('*')].find((element) => '__vue_app__' in element) as unknown as {
      __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Record<string, unknown>> } } } };
    };
    const store = root.__vue_app__.config.globalProperties.$pinia._s.get('yetix')!;
    (store.setYetiData as (data: string) => void)(
      `<r xmlns:wps="http://www.opengis.net/wps/1.0.0">${data.join('')}</r>`
    );
  });

  // the middle of the map is blue: little red, whatever the base map under it
  const box = (await canvas.boundingBox())!;
  const blueOverRed = async () => {
    const clip = { x: box.x + box.width / 2, y: box.y + box.height / 2, width: 1, height: 1 };
    const png = (await page.screenshot({ clip })).toString('base64');
    return page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const context = document.createElement('canvas').getContext('2d')!;
      context.drawImage(image, 0, 0);
      const [red, , blue] = context.getImageData(0, 0, 1, 1).data;
      return blue - red;
    }, png);
  };
  await expect.poll(blueOverRed).toBeGreaterThan(80);
});
