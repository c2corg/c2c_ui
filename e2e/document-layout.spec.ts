import { expect, test } from './fixtures.ts';

// the map of a document page is sized in its column (document-side), not on the window: a map positioned against the
// window covers the page (#5473)
const boxes = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const rect = (selector: string) => {
      const { top, bottom, left, right, width, height } = document.querySelector(selector)!.getBoundingClientRect();
      return { top, bottom, left, right, width, height };
    };
    return {
      side: rect('.document-side'),
      main: rect('.document-main'),
      map: rect('.map-container > .c2c-map'),
      window: { width: window.innerWidth, height: window.innerHeight },
    };
  });

test.describe('the layout of a route page', () => {
  test('on a wide screen, the map is in its column, half the window high at most', async ({ page, data }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/routes/${data.route}`);
    await expect(page.locator('.map-container canvas').first()).toBeVisible();

    const { side, main, map, window: win } = await boxes(page);
    // the column of the map takes a part of the row, at most half of it
    expect(side.width).toBeLessThanOrEqual((side.width + main.width) / 2 + 1);
    expect(side.width).toBeGreaterThan(0);
    // the map is inside its column, and not as high as the window
    expect(map.left).toBeGreaterThanOrEqual(side.left - 1);
    expect(map.right).toBeLessThanOrEqual(side.right + 1);
    expect(map.top).toBeGreaterThanOrEqual(side.top - 1);
    expect(map.height).toBeLessThanOrEqual(win.height / 2 + 1);
    expect(map.height).toBeGreaterThanOrEqual(270);
  });

  test('on a phone, the map is in the screen, not higher than 60% of it', async ({ page, data }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/routes/${data.route}`);
    await expect(page.locator('.map-container canvas').first()).toBeVisible();

    const { map, window: win } = await boxes(page);
    expect(map.width).toBeLessThanOrEqual(win.width + 1);
    expect(map.height).toBeLessThanOrEqual(win.height * 0.6 + 1);
  });
});
