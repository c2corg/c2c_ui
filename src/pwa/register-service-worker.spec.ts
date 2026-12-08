// A new version of the app reloads the page when it runs the old one, out of sight, and never under a form being filled
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RouteLocationNormalized, type Router } from 'vue-router';

import { reloadAtNextPage, reloadedRecently, runsPageBuild, watchLoadedAssets } from './register-service-worker';

const route = (name: string) => ({ name, fullPath: `/${name}` }) as unknown as RouteLocationNormalized;

// a router on a route, whose beforeEach guards the test can call: navigate returns false when a guard stopped it
const fakeRouter = (current: string) => {
  const guards: ((to: RouteLocationNormalized, from: RouteLocationNormalized) => boolean)[] = [];
  const router = {
    currentRoute: { value: route(current) },
    beforeEach: (guard: (typeof guards)[number]) => guards.push(guard),
    resolve: (path: string) => ({ href: `https://www.camptocamp.org${path}` }),
  } as unknown as Router;
  const navigate = (from: string, to: string) => guards.every((guard) => guard(route(to), route(from)));
  return { router, navigate };
};

const page = (visibilityState: DocumentVisibilityState) => ({ visibilityState }) as Document;

describe('reloadAtNextPage', () => {
  it('reloads at once a hidden page', () => {
    const load = vi.fn();
    reloadAtNextPage(fakeRouter('home').router, load, page('hidden'));
    expect(load).toHaveBeenCalledExactlyOnceWith();
  });

  it('loads the next page of a visible one instead of drawing it, once', () => {
    const load = vi.fn();
    const { router, navigate } = fakeRouter('home');
    reloadAtNextPage(router, load, page('visible'));
    expect(load).not.toHaveBeenCalled();

    expect(navigate('home', 'outings')).toBe(false);
    expect(load).toHaveBeenCalledExactlyOnceWith('https://www.camptocamp.org/outings');
    expect(navigate('outings', 'routes')).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits for the form, and for the page reached by leaving it, even hidden', () => {
    const load = vi.fn();
    const { router, navigate } = fakeRouter('outing-add');
    reloadAtNextPage(router, load, page('hidden'));
    expect(load).not.toHaveBeenCalled();

    expect(navigate('outing-add', 'outing')).toBe(true); // the saved outing, with its confirmation
    expect(navigate('outing', 'outing')).toBe(true); // the same page rewriting its address
    expect(navigate('outing', 'route-edit')).toBe(true);
    expect(navigate('route-edit', 'route')).toBe(true);
    expect(load).not.toHaveBeenCalled();

    expect(navigate('route', 'home')).toBe(false);
    expect(load).toHaveBeenCalledExactlyOnceWith('https://www.camptocamp.org/home');
  });
});

describe('runsPageBuild', () => {
  // a service worker answering through the port it is given, or never
  const worker = (answer?: (url: string) => unknown) =>
    ({
      postMessage: (message: { url: string }, [port]: MessagePort[]) =>
        answer && port!.postMessage(answer(message.url)),
    }) as unknown as ServiceWorker;

  it('asks the service worker whether it has the entry script of the page', async () => {
    const has = (url: string) => url.endsWith('index-new.js');
    await expect(runsPageBuild(worker(has), 'https://www.camptocamp.org/assets/index-new.js')).resolves.toBe(true);
    await expect(runsPageBuild(worker(has), 'https://www.camptocamp.org/assets/index-old.js')).resolves.toBe(false);
  });

  it('takes the page for old without a service worker, an entry script or an answer', async () => {
    await expect(runsPageBuild(null, 'https://www.camptocamp.org/assets/index-new.js')).resolves.toBe(false);
    await expect(
      runsPageBuild(
        worker(() => true),
        undefined
      )
    ).resolves.toBe(false);
    vi.useFakeTimers();
    try {
      const answer = runsPageBuild(worker(), 'https://www.camptocamp.org/assets/index-new.js');
      await vi.advanceTimersByTimeAsync(3000);
      await expect(answer).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('reloadedRecently', () => {
  // the guard against a reload loop holds a few seconds, not for the whole life of the tab
  it('blocks a second reload right after the first, not a later version', () => {
    sessionStorage.clear();
    expect(reloadedRecently()).toBe(false);
    sessionStorage.setItem('c2c.serviceWorkerReloaded', String(Date.now()));
    expect(reloadedRecently()).toBe(true);
    expect(reloadedRecently(Date.now() + 60 * 1000)).toBe(false);
    // the value of a former version
    sessionStorage.setItem('c2c.serviceWorkerReloaded', 'true');
    expect(reloadedRecently()).toBe(false);
  });
});

describe('watchLoadedAssets', () => {
  afterEach(() => vi.unstubAllGlobals());

  // a PerformanceObserver that saw entries before it was created (buffered), and sees one more later
  const stubObserver = (before: string[], later: string[]) => {
    let callback: (list: { getEntries: () => { name: string }[] }) => void = () => {};
    class Observer {
      constructor(cb: typeof callback) {
        callback = cb;
      }
      observe = vi.fn(() => callback({ getEntries: () => before.map((name) => ({ name })) }));
      takeRecords = () => later.map((name) => ({ name }));
      disconnect = vi.fn();
    }
    vi.stubGlobal('PerformanceObserver', Observer);
  };

  it('asks again, once, for the files of the build loaded before the service worker', async () => {
    const asset = (name: string) => `${location.origin}/assets/${name}`;
    stubObserver(
      [asset('index-a1.js'), asset('RouteView-b2.js'), 'https://media.camptocamp.org/x.jpg', asset('index-a1.js')],
      [asset('C2cMap-c3.js')]
    );
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => new Response(''));
    vi.stubGlobal('fetch', fetch);

    await watchLoadedAssets('/')();

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      asset('index-a1.js'),
      asset('RouteView-b2.js'),
      asset('C2cMap-c3.js'),
    ]);
  });

  it('does nothing without PerformanceObserver, and a file the network refuses stops nothing', async () => {
    vi.stubGlobal('PerformanceObserver', undefined);
    const fetch = vi.fn(async () => {
      throw new TypeError('offline');
    });
    vi.stubGlobal('fetch', fetch);
    await expect(watchLoadedAssets('/')()).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
