// The images and map tiles of the documents saved offline (offline-store.ts), in a cache of their own that never
// expires: a file goes when the last document that uses it goes. The pages download them (src/stores/offline.ts), the
// service worker answers the <img> and the tiles of the maps from it (service-worker.ts).
// Imports nothing that needs a window: the service worker loads it
import { formerTileKeys, tileCacheKey } from '@/pwa/tile-key';

export const SAVED_ASSETS_CACHE = 'c2c-saved-assets';

// Where the service worker kept them before (17/11/2026 to the release of this file): caches that expired after 90 days
// or when full, oldest first, whatever document needed them. Copied once to the cache above (migrateLegacyAssets), then
// removed
// ponytail: remove LEGACY_* and migrateLegacyAssets after 2027-02-20, when nothing in them can have been kept
export const LEGACY_IMAGES_CACHE = 'c2c-images';
export const LEGACY_TILES_CACHE = 'c2c-map-tiles';

// one key per file: the tiles under one server letter (tile-key.ts), the images at their url
export const assetKey = tileCacheKey;

// a file of the cache above, else of the former caches; undefined without one or without the Cache API
export async function keptAsset(url: string): Promise<Response | undefined> {
  const key = assetKey(url);
  try {
    return (
      (await caches.match(key, { cacheName: SAVED_ASSETS_CACHE })) ??
      (await caches.match(key, { cacheName: LEGACY_IMAGES_CACHE })) ??
      (await caches.match(key, { cacheName: LEGACY_TILES_CACHE })) ??
      // an OpenTopoMap tile not moved to its key yet (moveToTileKeys): the first start of the new version may be
      // offline, its map asking tiles while the move runs, or the move may have failed
      // ponytail: remove after 2027-06-15, with moveToTileKeys
      (await firstMatch(formerTileKeys(key), SAVED_ASSETS_CACHE)) ??
      (await firstMatch(formerTileKeys(key), LEGACY_TILES_CACHE))
    );
  } catch {
    return undefined;
  }
}

async function firstMatch(keys: string[], cacheName: string) {
  for (const key of keys) {
    const response = await caches.match(key, { cacheName });
    if (response) {
      return response;
    }
  }
  return undefined;
}

export interface KeptAssets {
  // the keys of the files kept, and what they weigh
  keys: string[];
  bytes: number;
  failed: number;
}

// what a phone downloads at once without waiting on each file in turn
const PARALLEL_REQUESTS = 6;
// A file that has not come in this time counts as failed: on a weak network, a request may never end, and kept the
// download going until the browser gave up, minutes later. The copy says it is incomplete, and can be downloaded again
export const ASSET_TIMEOUT_MS = 20_000;

/**
 * Downloads the urls into the cache, PARALLEL_REQUESTS at a time. onProgress is told how many files are done (kept or
 * failed) out of how many, after each one.
 */
export async function keepAssets(
  urls: string[],
  onProgress?: (done: number, total: number) => void
): Promise<KeptAssets> {
  const cache = await caches.open(SAVED_ASSETS_CACHE);
  const result: KeptAssets = { keys: [], bytes: 0, failed: 0 };
  const queue = [...new Set(urls.map(assetKey))];
  const total = queue.length;
  let done = 0;
  onProgress?.(done, total);
  const worker = async () => {
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      // A timer and not AbortSignal.timeout, which iOS 15 lacks (.browserslistrc). Running until the file is in the
      // cache: a response whose body stalls fails as well
      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(), ASSET_TIMEOUT_MS);
      try {
        // With CORS, a copy the page can read and that the browser counts at its size (an opaque one counts several MB).
        // From the network: the copy of the HTTP cache of an image the page showed came without CORS headers.
        // cache: 'reload' also tells the service worker to leave the request alone (service-worker.ts)
        const response = await fetch(key, { credentials: 'omit', cache: 'reload', signal: timeout.signal });
        if (!response.ok) {
          throw new Error(String(response.status));
        }
        const bytes = (await response.clone().blob()).size;
        await cache.put(key, response);
        result.keys.push(key);
        result.bytes += bytes;
      } catch {
        result.failed++;
      } finally {
        clearTimeout(timer);
      }
      onProgress?.(++done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL_REQUESTS, queue.length) }, worker));
  return result;
}

/** Removes the files of the keys that no saved document uses any more. */
export async function releaseAssets(keys: string[], stillUsed: Set<string>) {
  const unused = keys.filter((key) => !stillUsed.has(key));
  if (!unused.length) {
    return;
  }
  const cache = await caches.open(SAVED_ASSETS_CACHE);
  await Promise.all(unused.map((key) => cache.delete(key)));
}

/**
 * Copies the files of the urls from the former caches to the cache above, for a document saved before it existed. The
 * files they no longer hold count as failed: the document says it is incomplete, and can be downloaded again.
 */
export async function migrateLegacyAssets(urls: string[]): Promise<KeptAssets> {
  const cache = await caches.open(SAVED_ASSETS_CACHE);
  const result: KeptAssets = { keys: [], bytes: 0, failed: 0 };
  for (const key of new Set(urls.map(assetKey))) {
    const response = await keptAsset(key);
    if (!response?.ok) {
      result.failed++;
      continue;
    }
    result.bytes += (await response.clone().blob()).size;
    await cache.put(key, response);
    result.keys.push(key);
  }
  return result;
}

// ponytail: remove after 2027-06-15, with migrateTileKeys (src/stores/offline.ts)
/**
 * Moves the files of the keys kept under a former key of their tile to its key now (tile-key.ts): the OpenTopoMap tiles
 * of the copies saved before our cache, under the server a. Returns the keys of the files as they are now.
 */
export async function moveToTileKeys(keys: string[]): Promise<string[]> {
  const cache = await caches.open(SAVED_ASSETS_CACHE);
  for (const key of keys) {
    const now = assetKey(key);
    // not there: moved already for another copy with this tile, or cleared by the browser (checkAssets tells)
    const response = now === key ? undefined : await cache.match(key);
    if (response) {
      await cache.put(now, response);
      await cache.delete(key);
    }
  }
  return [...new Set(keys.map(assetKey))];
}

/** How many of the keys the cache no longer holds. */
export async function missingAssets(keys: string[]) {
  const cache = await caches.open(SAVED_ASSETS_CACHE);
  let missing = 0;
  for (const key of keys) {
    if (!(await cache.match(key))) {
      missing++;
    }
  }
  return missing;
}

export async function deleteLegacyCaches() {
  await Promise.all([caches.delete(LEGACY_IMAGES_CACHE), caches.delete(LEGACY_TILES_CACHE)]);
}
