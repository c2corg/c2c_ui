import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reloadPagesAfterDeploy, useOfflineStore } from './offline';

import { tileUrlsOf } from '@/pwa/offline-assets';
import {
  listDocuments,
  OFFLINE_MODE,
  saveDocument as saveEntry,
  setAssets,
  setDeclined,
  setRedirectsTo,
} from '@/pwa/offline-store';
import { LEGACY_IMAGES_CACHE, LEGACY_TILES_CACHE, SAVED_ASSETS_CACHE } from '@/pwa/saved-assets';
import { fakeCacheStorage } from '@/pwa/test-utils';
import { tileCacheKey } from '@/pwa/tile-key';

// a route with one image in its text and a point: one image and the tiles around the point to download
const getCooked = vi.hoisted(() => async () => ({
  data: {
    document_id: 12,
    cooked: { lang: 'fr', description: '<img src="https://example.org/broken.png">' },
    geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [764280, 5751080] }) },
    // its hut and summit, for the pack of the day
    associations: {
      waypoints: [{ document_id: 30, locales: [{ title: 'Refuge' }] }],
      waypoint_children: [{ document_id: 31, locales: [{ title: 'Sommet' }] }],
    },
  },
}));
// waypoint 40 was merged into 41: the API answers a redirection
const getWaypoint = vi.hoisted(
  () => async (id: number) =>
    id === 40
      ? { data: { redirects_to: 41, available_langs: ['fr'] } }
      : { data: { document_id: id, cooked: { lang: 'fr', title: id === 41 ? 'Refuge du Goûter' : '' } } }
);
vi.mock('@/js/apis/c2c', () => ({
  default: { getApiLang: (lang: string) => lang, route: { getCooked }, waypoint: { getCooked: getWaypoint } },
}));

// the code of the pages, loaded for later
const routeView = vi.hoisted(() => vi.fn(async () => ({})));
const offlineView = vi.hoisted(() => vi.fn(async () => ({})));
const outingForm = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('@/js/vue-plugins/router', () => ({
  default: {
    getRoutes: () => [
      { name: 'route', components: { default: routeView } },
      { name: 'offline', components: { default: offlineView } },
      { name: 'waypoint', components: { default: vi.fn() } },
      { name: 'outing-add', components: { default: outingForm } },
    ],
  },
}));
vi.mock('@/components/map/C2cMap.vue', () => ({ default: {} }));

// the viewer the images of a page open in
const imageViewer = vi.hoisted(() => vi.fn());
vi.mock('@/components/image-viewer/ImageViewer.vue', () => {
  imageViewer();
  return { default: {} };
});
// the page of the app, kept for the offline starts
const keepShell = vi.hoisted(() => vi.fn(async () => true));
vi.mock('@/pwa/shell', () => ({ keepShell }));

const POINT = { geom: JSON.stringify({ type: 'Point', coordinates: [764280, 5751080] }) };

let storage: ReturnType<typeof fakeCacheStorage>;

describe('offline store', () => {
  beforeEach(async () => {
    await clear();
    localStorage.clear();
    setActivePinia(createPinia());
    storage = fakeCacheStorage();
    vi.stubGlobal('caches', storage.caches);
    // every download works but the image; a file weighs 10 bytes
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('broken') ? new Response('', { status: 404 }) : new Response('0123456789')
      )
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('bookmarks a document, then takes it offline with its images and tiles', async () => {
    const offline = useOfflineStore();
    const route = { type: 'route', id: 12, lang: 'fr', title: 'Arête des Cosmiques' };

    await offline.saveDocument(route);
    expect(offline.isSaved('route', 12)).toBe(true);
    expect(offline.isOfflineReady('route', 12)).toBe(false);

    const saving = offline.downloadForOffline(offline.find('route', 12)!);
    expect(offline.isDownloading('route', 12)).toBe(true);
    await saving;
    expect(offline.isDownloading('route', 12)).toBe(false);
    expect(offline.isOfflineReady('route', 12)).toBe(true);
    await vi.waitFor(() => expect(routeView).toHaveBeenCalled());
    expect(offlineView).toHaveBeenCalled();
    expect(outingForm).toHaveBeenCalled();
    expect(imageViewer).toHaveBeenCalled();

    const [entry] = await listDocuments();
    expect(entry.data.document_id).toBe(12);
    // the image did not arrive: the download is not complete
    expect(entry.assets).toMatchObject({ done: true, failed: 1 });
    // the tiles around the point are kept, with what they and the document weigh
    const tiles = tileUrlsOf(POINT).map(tileCacheKey);
    expect(entry.assets?.keys?.sort()).toEqual([...tiles].sort());
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual([...tiles].sort());
    expect(entry.assets?.bytes).toBe(tiles.length * 10 + new Blob([JSON.stringify(entry.data)]).size);

    // bookmarking it again keeps the offline copy
    await offline.saveDocument(route);
    expect(offline.isOfflineReady('route', 12)).toBe(true);
  });

  it('tells how far the files of a download are, and forgets it when done', async () => {
    const offline = useOfflineStore();
    const seen: (number | null)[] = [];
    // each file asked for: the share done before it
    vi.mocked(fetch).mockImplementation(async () => {
      seen.push(offline.progressOf('route', 12));
      return new Response('0123456789');
    });
    expect(offline.progressOf('route', 12)).toBeNull();

    await offline.saveDocument({ type: 'route', id: 12, lang: 'fr', title: 'Arête', mode: OFFLINE_MODE });

    expect(seen[0]).toBe(0);
    expect(seen.every((percent) => percent !== null && percent < 100)).toBe(true);
    expect(offline.progressOf('route', 12)).toBeNull();
  });

  it('says a copy complete only with the code of its pages, which may be wanted at once offline', async () => {
    const offline = useOfflineStore();
    let loaded = () => {};
    routeView.mockImplementationOnce(() => new Promise((resolve) => (loaded = () => resolve({}))));
    await offline.saveDocument({ type: 'route', id: 12, lang: 'fr', title: 'Arête' });

    const saving = offline.downloadForOffline(offline.find('route', 12)!);
    // the images and the tiles are there, the code of the route page is still loading: the copy is not complete
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(offline.isDownloading('route', 12)).toBe(true);
    expect((await listDocuments())[0].assets?.done).toBe(false);

    loaded();
    await saving;
    expect(offline.isDownloading('route', 12)).toBe(false);
    expect((await listDocuments())[0].assets?.done).toBe(true);
  });

  it('says a copy incomplete while the page of the app is not kept, which starts it offline', async () => {
    const offline = useOfflineStore();
    keepShell.mockResolvedValueOnce(false);
    await offline.saveDocument({ type: 'route', id: 12, lang: 'fr', title: 'Arête' });

    await offline.downloadForOffline(offline.find('route', 12)!);
    // the image does not arrive (see beforeEach), and the page of the app was not kept
    expect((await listDocuments())[0].assets).toMatchObject({ done: true, failed: 2 });
  });

  it('frees the files of a topo removed or back to online, but the ones another topo uses', async () => {
    const offline = useOfflineStore();
    // two routes around the same point: the same tiles
    for (const id of [12, 13]) {
      await offline.saveDocument({ type: 'route', id, lang: 'fr', title: 'Arête', mode: OFFLINE_MODE });
    }
    const tiles = tileUrlsOf(POINT).map(tileCacheKey).sort();

    await offline.removeDocument('route', 12);
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual(tiles);

    await offline.makeOnline('route', 13);
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual([]);
    expect(offline.find('route', 13)?.assets).toBeUndefined();
  });

  it('keeps the files of a topo downloaded again, and frees the ones its new copy does not use', async () => {
    const offline = useOfflineStore();
    await offline.saveDocument({ type: 'route', id: 12, lang: 'fr', title: 'Arête', mode: OFFLINE_MODE });
    // a file of a former copy, which the new one no longer has
    const former = 'https://a.tile.opentopomap.org/11/1/1.png';
    storage.put(SAVED_ASSETS_CACHE, former, 'old');
    await setAssets('route', 12, {
      done: true,
      failed: 0,
      keys: [...offline.find('route', 12)!.assets!.keys!, former],
    });
    await offline.refresh();

    await offline.downloadForOffline(offline.find('route', 12)!);
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual(tileUrlsOf(POINT).map(tileCacheKey).sort());
  });

  it('moves the OpenTopoMap tiles of the copies saved before our cache to their key now, once', async () => {
    // two copies saved between 17/11/2026 and our cache: one tile under the server a, which both use
    const data = { document_id: 12, cooked: {}, geometry: POINT };
    const former = 'https://a.tile.opentopomap.org/11/1062/729.png';
    const image = 'https://media.camptocamp.org/c2corg-active/1MI.jpg';
    storage.put(SAVED_ASSETS_CACHE, former, '0123456789');
    storage.put(SAVED_ASSETS_CACHE, image, 'image');
    for (const id of [12, 13]) {
      await saveEntry({ type: 'route', id, lang: 'fr', data, title: 'Arête', folderId: null, mode: OFFLINE_MODE });
      // a check before said the tile was missing, under the key the map asks now
      await setAssets('route', id, { done: true, failed: 0, keys: [former, image], bytes: 15, missing: 1 });
    }

    const offline = useOfflineStore();
    await offline.ready;
    const now = tileCacheKey(former);
    for (const id of [12, 13]) {
      // nothing lost: the check after the move finds every file
      expect(offline.find('route', id)?.assets).toMatchObject({ keys: [now, image], bytes: 15, missing: 0 });
    }
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual([image, now].sort());
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps a shared tile moved for a copy removed, while another copy still has it under its former key', async () => {
    const offline = useOfflineStore();
    await offline.ready;
    // the move went through the copy 12, not yet through 13: one file, under the key now
    const former = 'https://a.tile.opentopomap.org/11/1062/729.png';
    const now = tileCacheKey(former);
    const data = { document_id: 12, cooked: {}, geometry: POINT };
    storage.put(SAVED_ASSETS_CACHE, now, '0123456789');
    for (const [id, key] of [
      [12, now],
      [13, former],
    ] as const) {
      await saveEntry({ type: 'route', id, lang: 'fr', data, title: 'Arête', folderId: null, mode: OFFLINE_MODE });
      await setAssets('route', id, { done: true, failed: 0, keys: [key] });
    }
    await offline.refresh();

    await offline.removeDocument('route', 12);
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual([now]);
  });

  it('moves the files of the topos saved before to their cache, and removes the former caches', async () => {
    // a topo saved offline before: its document, no list of its files, one of its tiles in the former cache (under
    // the letter b), its image nowhere
    const data = {
      document_id: 12,
      cooked: { description: '<img src="https://example.org/lost.png">' },
      geometry: POINT,
    };
    await saveEntry({ type: 'route', id: 12, lang: 'fr', data, title: 'Arête', folderId: null, mode: OFFLINE_MODE });
    await setAssets('route', 12, { done: true, failed: 0 });
    const [tile, ...others] = tileUrlsOf(POINT);
    storage.put(LEGACY_TILES_CACHE, tile.replace('https://a.', 'https://b.'), '0123456789');
    // and a file of a topo removed since
    storage.put(LEGACY_IMAGES_CACHE, 'https://example.org/gone.png', 'gone');

    const offline = useOfflineStore();
    await vi.waitFor(() => expect(offline.find('route', 12)?.assets?.keys).toEqual([tileCacheKey(tile)]));

    expect(offline.find('route', 12)?.assets).toMatchObject({
      done: true,
      // the image and the other tiles were not there any more
      failed: others.length + 1,
      bytes: 10 + new Blob([JSON.stringify(data)]).size,
    });
    expect([...storage.stores.keys()]).toEqual([SAVED_ASSETS_CACHE]);
    // now under the key of our cache
    expect(storage.keysOf(SAVED_ASSETS_CACHE)).toEqual([tileCacheKey(tile)]);
    expect(fetch).not.toHaveBeenCalled();
  });

  describe('a copy of a document merged into another one', () => {
    const merged = { type: 'waypoint', id: 40, lang: 'fr', title: 'Refuge', folderId: 'f1', owners: [7] };
    const saveMerged = () =>
      saveEntry({ ...merged, data: { document_id: 40, cooked: { lang: 'fr' } }, mode: OFFLINE_MODE });

    const flagged = async (id: number, redirectsTo: number, owners: number[], declined: number[] = []) => {
      await saveEntry({
        type: 'waypoint',
        id,
        lang: 'fr',
        title: `#${id}`,
        folderId: null,
        owners,
        data: {},
        mode: OFFLINE_MODE,
      });
      await setRedirectsTo('waypoint', id, redirectsTo);
      if (declined.length) {
        await setDeclined('waypoint', id, declined);
      }
    };

    it('moves a copy found merged after a pass that had nothing to move', async () => {
      const offline = useOfflineStore();
      await offline.ready;
      await offline.followRedirections();

      await flagged(40, 41, [7]);
      await offline.refresh();
      await offline.followRedirections();

      expect(offline.isSaved('waypoint', 40)).toBe(false);
      expect(offline.isOfflineReady('waypoint', 41)).toBe(true);
    });

    it('keeps the owners of a chain of merges, each copy read again before it moves', async () => {
      await flagged(40, 41, [7]);
      await flagged(41, 42, [8]);
      await saveEntry({
        type: 'waypoint',
        id: 42,
        lang: 'fr',
        title: '#42',
        folderId: null,
        owners: [9],
        data: {},
        mode: OFFLINE_MODE,
      });
      const offline = useOfflineStore();
      await offline.ready;
      await offline.followRedirections();

      expect(offline.savedDocs.map((entry) => entry.id)).toEqual([42]);
      expect([...offline.find('waypoint', 42)!.owners!].sort()).toEqual([7, 8, 9]);
    });

    it('gives the target the users who declined the copy', async () => {
      await flagged(40, 41, [], [5]);
      const offline = useOfflineStore();
      await offline.ready;
      await offline.followRedirections();

      expect(offline.find('waypoint', 41)).toMatchObject({ declined: [5] });
    });

    it('keeps the folder of a favourite of the target saved without its content', async () => {
      await saveMerged();
      await setRedirectsTo('waypoint', 40, 41);
      await saveEntry({
        type: 'waypoint',
        id: 41,
        lang: 'fr',
        title: 'Goûter',
        folderId: 'f2',
        owners: [],
        data: null,
        mode: 'online',
      });
      const offline = useOfflineStore();
      await offline.ready;
      await offline.followRedirections();

      expect(offline.find('waypoint', 41)).toMatchObject({ mode: OFFLINE_MODE, folderId: 'f2', owners: [7] });
    });

    it('leaves the target as it was when the copy is removed during its download', async () => {
      await saveMerged();
      await setRedirectsTo('waypoint', 40, 41);
      const { default: c2c } = await import('@/js/apis/c2c');
      const waypoints = c2c.waypoint as unknown as { getCooked: () => Promise<unknown> };
      let answer: (value: unknown) => void = () => {};
      const spy = vi.spyOn(waypoints, 'getCooked').mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const offline = useOfflineStore();
      await offline.ready;

      const moving = offline.followRedirections();
      await vi.waitFor(() => expect(spy).toHaveBeenCalled());
      await offline.removeDocument('waypoint', 40);
      answer({ data: { document_id: 41, cooked: { lang: 'fr', title: 'Refuge du Goûter' } } });
      await moving;

      expect(offline.savedDocs).toEqual([]);
      spy.mockRestore();
    });

    it('fails to save a document merged since, with no copy to move', async () => {
      const offline = useOfflineStore();
      await offline.ready;

      await expect(
        offline.saveDocument({ type: 'waypoint', id: 40, lang: 'fr', title: 'Refuge', mode: OFFLINE_MODE })
      ).rejects.toThrow('merged into 41');
      expect(offline.savedDocs).toEqual([]);
    });

    it('moves to the target when downloaded again: same folder and owners, the title of the target', async () => {
      await saveMerged();
      const offline = useOfflineStore();
      await offline.ready;

      await offline.downloadForOffline(offline.find('waypoint', 40)!);

      expect(offline.isSaved('waypoint', 40)).toBe(false);
      expect(offline.find('waypoint', 41)).toMatchObject({
        mode: OFFLINE_MODE,
        folderId: 'f1',
        owners: [7],
        title: 'Refuge du Goûter',
        data: { document_id: 41 },
      });
    });

    it('moves to the target when a page finds it merged', async () => {
      await saveMerged();
      const offline = useOfflineStore();
      await offline.ready;

      await offline.redirected('waypoint', 40, 41);

      expect(offline.isSaved('waypoint', 40)).toBe(false);
      expect(offline.isOfflineReady('waypoint', 41)).toBe(true);
    });

    it('moves at the start when the service worker found it merged; a copy of the target keeps its folder', async () => {
      await saveMerged();
      await setRedirectsTo('waypoint', 40, 41);
      await saveEntry({
        type: 'waypoint',
        id: 41,
        lang: 'fr',
        title: 'Goûter',
        folderId: 'f2',
        owners: [8],
        data: {},
        mode: OFFLINE_MODE,
      });
      const offline = useOfflineStore();
      await offline.ready;

      await vi.waitFor(() => expect(offline.isSaved('waypoint', 40)).toBe(false));
      expect(offline.find('waypoint', 41)).toMatchObject({ folderId: 'f2', owners: [8, 7], title: 'Goûter' });
    });

    it('stays until the target can be downloaded', async () => {
      await saveMerged();
      await setRedirectsTo('waypoint', 40, 41);
      const { default: c2c } = await import('@/js/apis/c2c');
      const waypoints = c2c.waypoint as unknown as { getCooked: () => Promise<unknown> };
      const spy = vi.spyOn(waypoints, 'getCooked').mockRejectedValue(new TypeError('Failed to fetch'));
      const offline = useOfflineStore();
      await offline.ready;

      await offline.followRedirections();

      expect(offline.find('waypoint', 40)).toMatchObject({ redirectsTo: 41 });
      expect(offline.isSaved('waypoint', 41)).toBe(false);
      spy.mockRestore();
    });
  });

  it('keeps a favourite without its content, with no network, in its folder', async () => {
    const offline = useOfflineStore();
    const folder = await offline.createFolder('Écrins');
    await offline.bookmark({ type: 'route', id: 12, lang: 'fr', title: 'Arête', folderId: folder });
    expect(fetch).not.toHaveBeenCalled();
    expect(offline.find('route', 12)).toMatchObject({ mode: 'online', data: null, folderId: folder });

    // taken offline, then back to a favourite only: still in its folder
    await offline.downloadForOffline(offline.find('route', 12)!);
    expect(offline.find('route', 12)).toMatchObject({ mode: 'offline', folderId: folder });
    await offline.makeOnline('route', 12);
    expect(offline.find('route', 12)).toMatchObject({ mode: 'online', folderId: folder });
  });

  it('makes one folder of the folders of the same name of the former two sections', async () => {
    const offline = useOfflineStore();
    // both created in the same ms, the offline one listed first: its id has the smaller random part
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.9).mockReturnValueOnce(0.1);
    const online = await offline.createFolder('Écrins', 'online');
    const offlineFolder = await offline.createFolder('écrins ', 'offline');
    vi.restoreAllMocks();
    await offline.createFolder('Vanoise', 'offline');
    await saveEntry({
      type: 'route',
      id: 12,
      lang: 'fr',
      data: { document_id: 12 },
      title: 'Arête',
      folderId: offlineFolder,
      mode: OFFLINE_MODE,
    });
    await offline.refresh();

    await offline.mergeFoldersByName();
    expect(offline.folders.map((folder) => folder.name).sort()).toEqual(['Vanoise', 'Écrins']);
    expect(offline.find('route', 12)?.folderId).toBe(online);
  });

  it('finds the files the browser cleared, and lists the copies to download again, the most urgent first', async () => {
    const offline = useOfflineStore();
    await offline.ready;
    for (const id of [12, 13]) {
      await offline.saveDocument({ type: 'route', id, lang: 'fr', title: 'Arête', mode: OFFLINE_MODE });
    }
    // the image of the text does not arrive (see beforeEach): both copies are incomplete. Say the other files arrived
    for (const id of [12, 13]) {
      const { keys, bytes } = offline.find('route', id)!.assets!;
      await setAssets('route', id, { done: true, failed: 0, keys: [...keys!], bytes });
    }
    await offline.refresh();
    expect(offline.needingAttention).toEqual([]);

    // the browser cleared one tile, shared by both
    const [tile] = storage.keysOf(SAVED_ASSETS_CACHE);
    storage.stores.get(SAVED_ASSETS_CACHE)!.delete(tile);
    await offline.checkAssets();

    expect(offline.find('route', 12)?.assets?.missing).toBe(1);
    expect(offline.needingAttention.map(({ entry, attention }) => `${entry.id}:${attention}`)).toEqual([
      '12:incomplete',
      '13:incomplete',
    ]);
  });

  it('reminds of the incomplete copies and of those more than 30 days old, not of a copy of a week', async () => {
    const DAY = 24 * 3600 * 1000;
    const offline = useOfflineStore();
    await offline.ready;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // saved 10 days ago, 40 days ago, and today with a file missing
      for (const [id, days] of [
        [12, 10],
        [13, 40],
        [14, 0],
      ]) {
        vi.setSystemTime(Date.now() - days * DAY);
        await offline.saveDocument({ type: 'route', id, lang: 'fr', title: 'Arête', mode: OFFLINE_MODE });
        vi.setSystemTime(Date.now() + days * DAY);
        const { keys, bytes } = offline.find('route', id)!.assets!;
        await setAssets('route', id, { done: true, failed: id === 14 ? 1 : 0, keys: [...keys!], bytes });
      }
      await offline.refresh();

      expect(offline.needingAttention.map(({ entry, attention }) => `${entry.id}:${attention}`)).toEqual([
        '14:incomplete',
        '13:expired',
        '12:update',
      ]);
      expect(offline.toRemind.map(({ entry }) => entry.id)).toEqual([14, 13]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads the code of the pages of the saved documents again once per build, the files of a deploy being new', async () => {
    routeView.mockClear();
    offlineView.mockClear();

    await reloadPagesAfterDeploy(['route', 'route']);
    expect(routeView).toHaveBeenCalledTimes(1);
    expect(offlineView).toHaveBeenCalledTimes(1);

    // the same build: already kept
    await reloadPagesAfterDeploy(['route']);
    expect(routeView).toHaveBeenCalledTimes(1);

    // the next one
    localStorage.setItem('c2c.offlinePagesBuild', 'a former build');
    await reloadPagesAfterDeploy(['route']);
    expect(routeView).toHaveBeenCalledTimes(2);
  });

  it('loads them again only once loaded, the next start retrying', async () => {
    routeView.mockClear();
    routeView.mockRejectedValueOnce(new Error('offline'));

    await reloadPagesAfterDeploy(['route']);
    await reloadPagesAfterDeploy(['route']);
    expect(routeView).toHaveBeenCalledTimes(2);
  });

  it('loads them again when the app starts online with documents saved offline', async () => {
    await saveEntry({
      type: 'route',
      id: 12,
      lang: 'fr',
      title: 'Arête',
      data: {},
      folderId: null,
      mode: OFFLINE_MODE,
      owners: [],
    });
    routeView.mockClear();

    const offline = useOfflineStore();
    await offline.ready;
    await vi.waitFor(() => expect(routeView).toHaveBeenCalled());
  });
});
