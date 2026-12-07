// Registers the service worker (src/pwa/service-worker.ts) in production builds, looks for a new version often, and
// reloads the page when one takes over while the page runs the old code, whose chunks the new version no longer has.
// Not when the page already runs it: opened after a deploy, it loaded the new index.html, and the new version took
// over a moment later, a reload then only flashed the page. Not under the eyes either: at the next change of page, or
// at once when the page is hidden. Never on top of a form, whose author may be away fetching a trace from a watch
import type { RouteLocationNormalized, Router } from 'vue-router';

import { RUNS_BUILD_MESSAGE } from '@/pwa/runs-build';

// a new version is looked for when the page is shown again (a phone app stays open for days), and every hour
const UPDATE_CHECK_INTERVAL_MS = 3600 * 1000;
// an activation racing another must not reload in a loop, but a later version, days after, must reload
const RELOADED_KEY = 'c2c.serviceWorkerReloaded';
const RELOAD_LOOP_MS = 10 * 1000;
// a service worker that does not answer (an older one, busy...): the page is taken for old
const ANSWER_TIMEOUT_MS = 3000;

export const reloadedRecently = (now = Date.now()) =>
  now - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) < RELOAD_LOOP_MS;

const isForm = (route: RouteLocationNormalized) => /-(add|edit)$/.test(String(route.name ?? ''));

/**
 * Reloads the page out of sight: at once when it is hidden, else at the next change of page, which loads the new page
 * instead of drawing it (by route name: a document page rewrites its address with its title once loaded). Never from or
 * to a form, so after a form, after the page reached by leaving it too, which confirms the save
 */
export function reloadAtNextPage(router: Router, load: (href?: string) => void, doc: Document = document) {
  if (doc.visibilityState === 'hidden' && !isForm(router.currentRoute.value)) {
    load();
    return;
  }
  let done = false;
  router.beforeEach((to, from) => {
    if (done || to.name === from.name || isForm(to) || isForm(from)) {
      return true;
    }
    done = true;
    load(router.resolve(to.fullPath).href);
    return false;
  });
}

/**
 * Whether the service worker in control runs the version of the page: its precache holds the entry script of the page
 * (the file index.html loads). False without an answer
 */
export function runsPageBuild(controller: ServiceWorker | null, entry: string | undefined): Promise<boolean> {
  if (!controller || !entry) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => resolve(false), ANSWER_TIMEOUT_MS);
    channel.port1.onmessage = (event: MessageEvent) => {
      clearTimeout(timeout);
      resolve(event.data === true);
    };
    controller.postMessage({ type: RUNS_BUILD_MESSAGE, url: entry }, [channel.port2]);
  });
}

// the entry script of index.html: the last script of type module with a src, after the polyfills, whose content (and
// so name) may not change from a version to the next (config.js is a classic script)
const entryScript = () => [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].at(-1)?.src;

/**
 * Collects the files of the build the page loads before the first service worker takes control, which it does not see.
 * A module is loaded once, the page never asks for them again: a topo saved offline on that first visit opened a blank
 * page without a network, its view never kept (src/stores/offline.ts imports it, already loaded). The returned function
 * asks for them again, through the service worker that now controls the page, which keeps them (c2c-assets)
 */
export function watchLoadedAssets(base: string) {
  const assets = new URL('assets/', new URL(base, location.origin)).href;
  const urls = new Set<string>();
  const collect = (entries: PerformanceEntryList) =>
    entries.forEach((entry) => entry.name.startsWith(assets) && urls.add(entry.name));
  let observer: PerformanceObserver | undefined;
  try {
    // an observer, not performance.getEntries(): its buffer stops at 250 entries, the images of a page fill it
    observer = new PerformanceObserver((list) => collect(list.getEntries()));
    observer.observe({ type: 'resource', buffered: true });
  } catch {
    // an old browser: the files are kept when they are next loaded, on the next visit
  }
  return async () => {
    if (observer) {
      collect(observer.takeRecords());
      observer.disconnect();
    }
    await Promise.all([...urls].map((url) => fetch(url).catch(() => undefined)));
  };
}

export default function registerServiceWorker(router: Router) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }

  // the first installation takes control of the page without any new code to load: no reload then, the files the page
  // already loaded kept instead
  const hadController = !!navigator.serviceWorker.controller;
  const keepLoadedAssets = hadController ? undefined : watchLoadedAssets(import.meta.env.BASE_URL);
  let firstControl = !hadController;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (firstControl) {
      firstControl = false;
      void keepLoadedAssets?.();
      return;
    }
    if (!hadController || reloadedRecently()) {
      return;
    }
    void runsPageBuild(navigator.serviceWorker.controller, entryScript()).then((current) => {
      if (current) {
        return;
      }
      reloadAtNextPage(router, (href) => {
        sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
        if (href) {
          window.location.assign(href);
        } else {
          window.location.reload();
        }
      });
    });
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}service-worker.js`)
      .then((registration) => {
        const update = () => registration.update().catch(() => undefined); // offline, server down: next time
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void update();
          }
        });
        setInterval(() => void update(), UPDATE_CHECK_INTERVAL_MS);
      })
      .catch((error: unknown) => {
        console.error('Service worker registration failed', error);
      });
  });
}
