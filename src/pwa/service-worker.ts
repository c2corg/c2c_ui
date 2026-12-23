/// <reference lib="webworker" />
// The service worker of the app, built by vite-plugin-pwa (injectManifest, see vite.config.ts): the start of the app
// is cached at install, the other files of the build the first time they are used, and a page is the last index.html
// received. A page opened once opens again without a network, and so do the documents of Favourites saved offline,
// with their images and map tiles
import { get, set } from 'idb-keyval';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, getCacheKeyForURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

import { networkFirst } from '@/pwa/network-first';
import { docKey, isOfflineEntry, redirectionOf, type SavedEntry, withoutPersonal } from '@/pwa/offline-store';
import { RUNS_BUILD_MESSAGE } from '@/pwa/runs-build';
import { keptAsset } from '@/pwa/saved-assets';
import { keepShell, SHELL_CACHE, shellKey } from '@/pwa/shell';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// The other files of the build (pages, translations, images): their name carries a hash of their content, a file
// never changes, the copy is always right. The old versions go after a while
const ASSETS_PATH = new URL('assets/', self.registration.scope).pathname;
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith(ASSETS_PATH),
  new CacheFirst({
    cacheName: 'c2c-assets',
    plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 90 * 24 * 3600, purgeOnQuotaError: true })],
  })
);

// a new version takes over the open pages at once: register-service-worker.ts reloads them, out of the forms. The first
// one keeps the page of the app (shell.ts): the page of the visit loaded before it, the app would not start offline.
// Without a network, the install goes on: the next page loaded online is kept
self.addEventListener('install', (event) => {
  void self.skipWaiting();
  event.waitUntil(keepShell(self.registration.scope).catch(() => false));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// register-service-worker.ts asks whether a page runs this version: its entry script is in the precache, the files
// index.html loads. A page opened after a deploy already has the new index.html (the network first), no reload then
self.addEventListener('message', (event) => {
  const data = event.data as { type?: string; url?: string } | undefined;
  if (data?.type === RUNS_BUILD_MESSAGE && typeof data.url === 'string') {
    event.ports[0]?.postMessage(getCacheKeyForURL(data.url) !== undefined);
  }
});

// Pages: the network first, the last copy received without it. index.html isn't in the precache: the server writes
// in it, for each request, the nonce of its Content-Security-Policy and the backend urls (shell.ts)
const SHELL_KEY = shellKey(self.registration.scope);
// the cache opened when needed: one that cannot open (storage cleared, private browsing) is no copy, never an error
const shell = () => caches.open(SHELL_CACHE);

registerRoute(
  new NavigationRoute(
    ({ request }) =>
      networkFirst(
        request,
        async () => (await shell()).match(SHELL_KEY),
        async (response) => (await shell()).put(SHELL_KEY, response)
      ),
    {
      // files of the site that are not the app
      denylist: [/^\/google\w*\.html$/, /^\/health/],
    }
  )
);

// The documents of Favourites saved offline (src/pwa/offline-store.ts): the API answers ?cook= with the saved copy
// when the network fails, whatever the language asked (there is one copy, the best answer without a network). Online,
// the copy follows what the API answers in its language
const COOKED_DOCUMENT = /^\/(article|book|image|outing|route|waypoint|xreport)s\/(\d+)$/;

registerRoute(
  ({ url }) => COOKED_DOCUMENT.test(url.pathname) && url.searchParams.has('cook'),
  async ({ request, url }) => {
    const [, type, id] = COOKED_DOCUMENT.exec(url.pathname)!;
    const key = docKey(type, id);
    const saved = () => get<SavedEntry>(key).catch(() => undefined);
    return networkFirst(
      request,
      async () => {
        const entry = await saved();
        // filtered here too: a copy saved before the personal fields were left out is cleaned at startup only
        return isOfflineEntry(entry)
          ? new Response(JSON.stringify(withoutPersonal(type, entry.data)), {
              headers: { 'Content-Type': 'application/json' },
            })
          : undefined;
      },
      async (response) => {
        const entry = await saved();
        if (!isOfflineEntry(entry)) {
          return;
        }
        const answer = await response.json();
        // merged into another document: the copy stays as it was, the app moves it there (src/stores/offline.ts)
        const redirectsTo = redirectionOf(answer);
        if (redirectsTo !== null) {
          await set(key, { ...entry, redirectsTo } satisfies SavedEntry);
        } else if (url.searchParams.get('cook') === entry.lang) {
          // the API answers the personal fields to the author and the moderators: never kept offline
          const data = withoutPersonal(type, answer);
          await set(key, { ...entry, data, downloadedAt: Date.now() } satisfies SavedEntry);
        }
      }
    );
  }
);

// The images and map tiles of the documents saved offline, downloaded by src/stores/offline.ts into a cache of their
// own (saved-assets.ts): the <img> and the tiles of the maps from there, else from the network as before. Nothing else is
// kept: the <img> and tiles of the pages are opaque answers (status 0), the browser counts several MB of quota for each.
// The downloads themselves (cache: 'reload') go to the network untouched
const isAsset = (url: URL) =>
  // our images, and the map tiles we serve: OpenTopoMap through our cache (tile-key.ts)
  (url.origin !== self.location.origin &&
    /(^|\.)camptocamp\.org$/.test(url.hostname) &&
    (url.pathname.startsWith('/images/proxy/') || /\.(jpe?g|png|gif|svg|webp|avif)$/i.test(url.pathname))) ||
  // the SwissTopo maps and slopes, the IGN slopes, the maps of the IGN of Spain and of the ICGC (offline-assets.ts)
  /^wmts1[0-4]\.geo\.admin\.ch$/.test(url.hostname) ||
  (url.hostname === 'data.geopf.fr' && url.pathname === '/wmts') ||
  (url.hostname === 'www.ign.es' && url.pathname === '/wmts/mapa-raster') ||
  (url.hostname === 'geoserveis.icgc.cat' && url.pathname === '/icc_mapesmultibase/utm/wms/service');

registerRoute(
  ({ url, request }) => request.cache !== 'reload' && isAsset(url),
  async ({ request }) => (await keptAsset(request.url)) ?? fetch(request)
);
