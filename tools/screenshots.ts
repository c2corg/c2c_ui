/*
 * Screenshots of the UI at exact window sizes, to compare a layout before and after a change.
 *
 *   node tools/screenshots.ts shoot <shots.json> <out dir> [--filter <text>] [--base <url>] [--backend <name>] [--scrollbars]
 *       Takes each shot of the list in a fresh headless Chromium context (service workers blocked, ads and analytics
 *       aborted, the cookie banner, the onboarding tour and the disclaimer of Yeti already dismissed). --base: the served UI (default
 *       http://localhost:8080, npm run serve). --backend: the backend chosen as by the backend selector of the
 *       navigation (default localhost, the local API on :6543; prod goes through the proxy of the dev server and
 *       gets HTTP 429 after a few pages). The local API only allows the :8080 origin: on another port, web security
 *       is turned off. --filter: only the shots whose name holds the text. --scrollbars: scrollbars that take their
 *       width, as on a desktop with a mouse (headless Chromium hides them).
 *
 *   node tools/screenshots.ts compare <before dir> <after dir> <out dir> [--filter <text>]
 *       For each image of both dirs: SAME, or DIFF with the box of the changed pixels, and the two side by side in
 *       <out dir> (before on the left). A one-icon box at the top left is the animation of the side menu, not a change.
 *
 * A shot: { name, path, width, height, wait? (ms after load, default 2500), click? (selectors, in turn),
 *   run? (a script run in the page before the shot), log? (a script whose result is printed: measures),
 *   element? (a selector: shoot only that element), fullPage?, touch? (a phone: a finger, not a mouse),
 *   tapDocument? ({ type: 'r' | 'w' | 'o', index? }: a finger taps the point of the map of that type, the index-th
 *   one drawn (default 0): the document sheet opens, as on a phone),
 *   phone? (a real phone: touch, mobile viewport, device scale factor 2),
 *   map? ({ corner?, size?, click? }: a clean shot of the map, see below) }
 *
 * A map shot ("map": {}) waits for the canvas of the map, parks the pointer (else the side menu opens over the map),
 * and shoots the map alone: all of it, or a corner of it ("corner": "bottom-right", "top-left"...) of "size" pixels
 * (a number, or [width, height]; default 520x300 on a desktop, the width of the map on a phone). "click" is a list of
 * selectors clicked before (the credits button: ".ol-attribution button"). The path holds the state of the map:
 * /map?slopes=expert&bbox=645000,5702000,649000,5705000 (the expert slopes need a zoom of 11 or more).
 *
 * The cookie banner, the onboarding tour and the disclaimer of Yeti are dismissed for every shot, by the storage of the
 * page (the choices they keep), before the page loads: no click on them. --backend is the storage of the backend too.
 *
 * Needs the Chromium of Playwright: npx playwright install chromium-headless-shell. See
 * .github/skills/ui-screenshots for the before/after workflow.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { chromium } from '@playwright/test';

type Shot = {
  name: string;
  path: string;
  width: number;
  height: number;
  wait?: number;
  click?: string[];
  run?: string;
  log?: string;
  element?: string;
  fullPage?: boolean;
  touch?: boolean;
  phone?: boolean;
  map?: {
    corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    size?: number | [number, number];
    click?: string[];
  };
  tapDocument?: { type: 'r' | 'w' | 'o'; index?: number };
};

// in the page: the screen position of the index-th point of the map (of the documents of one type), or null. The
// map is C2cMap, read through the component of the page's .c2c-map: an internal of the component, to update with it.
function documentPoint(target: { type: string; index: number }) {
  // the Vue instance of the component, and the parents until the one of C2cMap (its setup state)
  type DocumentLike = { type: string; geometry?: { geom?: string } };
  type State = {
    featuresByKey: Map<string, { document: DocumentLike }>;
    map: { project(lngLat: [number, number]): { x: number; y: number } };
  };
  type Instance = { setupState?: Partial<State>; parent?: Instance };
  const element = document.querySelector('.c2c-map') as (Element & { __vueParentComponent?: Instance }) | null;
  let component = element?.__vueParentComponent;
  while (component && !component.setupState?.featuresByKey) component = component.parent;
  if (!component) return null;
  const state = component.setupState as State;
  const canvas = element!.querySelector('.c2c-map-canvas')!.getBoundingClientRect();
  const points: { x: number; y: number }[] = [];
  for (const feature of state.featuresByKey.values()) {
    const doc = feature.document;
    const geom = doc.geometry?.geom ? JSON.parse(doc.geometry.geom) : null;
    if (doc.type !== target.type || !geom || geom.type !== 'Point') continue;
    // EPSG:3857 metres back to longitude and latitude, then to the screen
    const [x, y] = geom.coordinates;
    const lng = (x / 6378137) * (180 / Math.PI);
    const lat = (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * (180 / Math.PI);
    const p = state.map.project([lng, lat]);
    // not under the controls at the edges of the map
    if (p.x > 30 && p.y > 30 && p.x < canvas.width - 30 && p.y < canvas.height - 30) {
      points.push({ x: canvas.left + p.x, y: canvas.top + p.y });
    }
  }
  return points[target.index] ?? null;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    filter: { type: 'string', default: '' },
    base: { type: 'string', default: 'http://localhost:8080' },
    backend: { type: 'string', default: 'localhost' },
    scrollbars: { type: 'boolean', default: false },
  },
});
const [command, ...args] = positionals;

// the results, on the standard output
// eslint-disable-next-line no-console
const print = (...items: unknown[]) => console.log(...items);

// a preinstalled Chrome (Claude Code cloud sessions set it), when Playwright's own can't be downloaded
const executablePath = process.env.CHROME_PATH || undefined;

async function shoot(shotsFile: string, outDir: string) {
  const shots = (JSON.parse(readFileSync(shotsFile, 'utf8')) as Shot[]).filter((shot) =>
    shot.name.includes(values.filter)
  );
  mkdirSync(outDir, { recursive: true });
  const crossOrigin = values.backend === 'localhost' && new URL(values.base).port !== '8080';
  const browser = await chromium.launch({
    executablePath,
    args: crossOrigin ? ['--disable-web-security'] : [],
    ...(values.scrollbars && { ignoreDefaultArgs: ['--hide-scrollbars'] }),
  });
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      serviceWorkers: 'block',
      hasTouch: Boolean(shot.touch || shot.tapDocument || shot.phone),
      ...(shot.phone && { isMobile: true, deviceScaleFactor: 2 }),
    });
    await context.addInitScript((backend) => {
      sessionStorage.setItem('SiteConfiguration.backend', backend);
      localStorage.setItem('Gdpr.preferences', JSON.stringify({ choice: { date: Date.now() } }));
      localStorage.setItem('Onboarding.preferences', JSON.stringify({ done: true }));
      // the disclaimer of Yeti, which covers its page
      localStorage.setItem('Yeti.preferences', JSON.stringify({ 'yeti-disclaimer': true }));
    }, values.backend);
    await context.route(/googletag|doubleclick|googlesyndication|google-analytics|googletagmanager|matomo/, (route) =>
      route.abort()
    );
    const page = await context.newPage();
    try {
      await page.goto(values.base + shot.path, { waitUntil: 'load', timeout: 30_000 });
      await page.waitForTimeout(shot.wait ?? 2500);
      for (const selector of shot.click ?? []) {
        await page.locator(selector).first().click({ timeout: 5000 });
        await page.waitForTimeout(1500);
      }
      if (shot.run) {
        await page.evaluate(shot.run);
        await page.waitForTimeout(1000);
      }
      if (shot.tapDocument) {
        const { type, index = 0 } = shot.tapDocument;
        // the map is drawn once it is in view (a page's map is lazy)
        const map = page.locator('.c2c-map').first();
        await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
        await page.waitForSelector('.c2c-map-canvas canvas', { state: 'attached', timeout: 15_000 });
        await page.waitForTimeout(2000);
        const point = await page.evaluate(documentPoint, { type, index });
        if (!point) throw new Error(`no point of type ${type} on the map (the map has no such document here)`);
        await page.touchscreen.tap(point.x, point.y);
        await page.waitForTimeout(1500);
      }
      if (shot.log) {
        print(shot.name, JSON.stringify(await page.evaluate(shot.log)));
      }
      const path = join(outDir, `${shot.name}.png`);
      if (shot.map) {
        const map = page.locator('.c2c-map').first();
        await map.evaluate((element) => element.scrollIntoView({ block: 'center' }));
        await page.waitForSelector('.c2c-map-canvas canvas', { state: 'attached', timeout: 15_000 });
        // the pointer away from the side menu (at the left) and from the controls
        await page.mouse.move(shot.width / 2, shot.height / 2);
        for (const selector of shot.map.click ?? []) {
          await page.locator(selector).first().click({ timeout: 5000 });
        }
        await page.waitForTimeout(1500);
        const box = (await map.boundingBox())!;
        const asked = shot.map.size ?? (shot.phone ? box.width : 520);
        const [width, height] = Array.isArray(asked) ? asked : [asked, 300];
        const size = { width: Math.min(width, box.width), height: Math.min(height, box.height) };
        const corner = shot.map.corner;
        const clip = corner
          ? {
              x: corner.endsWith('right') ? box.x + box.width - size.width : box.x,
              y: corner.startsWith('bottom') ? box.y + box.height - size.height : box.y,
              ...size,
            }
          : box;
        await page.screenshot({ path, clip });
      } else if (shot.element) {
        const element = page.locator(shot.element).first();
        await element.scrollIntoViewIfNeeded();
        await element.screenshot({ path });
      } else {
        await page.screenshot({ path, fullPage: Boolean(shot.fullPage) });
      }
      print('ok', shot.name);
    } catch (error) {
      print('FAIL', shot.name, (error as Error).message.split('\n')[0]);
      process.exitCode = 1;
    }
    await context.close();
  }
  await browser.close();
}

// the images are compared and put side by side in a canvas of the browser: no image library needed
async function compare(beforeDir: string, afterDir: string, outDir: string) {
  mkdirSync(outDir, { recursive: true });
  const before = new Set(readdirSync(beforeDir));
  const names = readdirSync(afterDir).filter(
    (name) => name.endsWith('.png') && before.has(name) && name.includes(values.filter)
  );
  const browser = await chromium.launch({ executablePath });
  const page = await browser.newPage();
  for (const name of names.sort()) {
    const [a, b] = [beforeDir, afterDir].map(
      (dir) => `data:image/png;base64,${readFileSync(join(dir, name)).toString('base64')}`
    );
    const result = await page.evaluate(
      async ([a, b]) => {
        const load = (src: string) =>
          new Promise<HTMLImageElement>((resolve) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.src = src;
          });
        const [before, after] = await Promise.all([load(a), load(b)]);
        const pixels = (image: HTMLImageElement) => {
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        };
        const sizes = `${before.width}x${before.height} ${after.width}x${after.height}`;
        let box: number[] | null = null;
        if (before.width === after.width && before.height === after.height) {
          const [p, q] = [pixels(before), pixels(after)];
          for (let i = 0; i < p.length; i += 4) {
            if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2]) {
              const x = (i / 4) % before.width;
              const y = Math.floor(i / 4 / before.width);
              box = box
                ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]
                : [x, y, x, y];
            }
          }
          if (!box) return { sizes, same: true };
        }
        const canvas = document.createElement('canvas');
        canvas.width = before.width + after.width + 10;
        canvas.height = Math.max(before.height, after.height);
        const context = canvas.getContext('2d')!;
        context.fillStyle = 'red';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(before, 0, 0);
        context.drawImage(after, before.width + 10, 0);
        return { sizes, same: false, box, png: canvas.toDataURL('image/png') };
      },
      [a, b]
    );
    print(result.same ? 'SAME' : 'DIFF', name, result.sizes, result.box ? `box ${result.box.join(',')}` : '');
    if (result.png) {
      writeFileSync(join(outDir, name), Buffer.from(result.png.split(',')[1], 'base64'));
    }
  }
  await browser.close();
}

if (command === 'shoot' && args.length === 2) {
  await shoot(args[0], args[1]);
} else if (command === 'compare' && args.length === 3) {
  await compare(args[0], args[1], args[2]);
} else {
  console.error('usage: see the header of tools/screenshots.ts');
  process.exitCode = 2;
}
