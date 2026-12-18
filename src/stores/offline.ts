// The favourites kept on this device (src/pwa/offline-store.ts): the offline copies, and the favourites of a user logged
// out; the downloads for offline, and whether the network is there. The favourites as the pages show them, on the
// account or here, are src/stores/favourites.ts
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import config from '@/js/config';
import { timeoutSignal } from '@/js/timeout-signal';
import { preloadView } from '@/js/view-translations';
import { forgetSyncedUsers, syncedUsers } from '@/pwa/favourites-cache';
import * as idb from '@/pwa/offline-store';
import {
  attentionOf,
  isOfflineEntry,
  OFFLINE_MODE,
  ONLINE_MODE,
  redirectionOf,
  titleOf,
  type Attention,
  type Folder,
  type SavedEntry,
  type SavedMode,
} from '@/pwa/offline-store';
import { tileCacheKey } from '@/pwa/tile-key';

// The code that downloads the files of the documents saved offline, and checks them (with the layers of the map whose
// tiles it keeps): loaded by the first download or check, after the first render, not with the start of the app
const offlineAssets = () => import('@/pwa/offline-assets');
const savedAssets = () => import('@/pwa/saved-assets');

// the images of a document saved before the tiles of each layer (MI only: before the BI ones too), and its OpenTopoMap tiles, as they were downloaded
async function legacyAssetUrlsOf(data: SavedEntry['data']) {
  const { imageUrlsOf, tileUrlsOf } = await offlineAssets();
  return [...imageUrlsOf(data), ...tileUrlsOf(data?.geometry)];
}
// what the copy of the document itself weighs
const sizeOf = (data: unknown) => new Blob([JSON.stringify(data)]).size;

// The code of the pages that show a document without a network: its view, the favourites and the map load on first use,
// and may never have been opened. Loaded now, the service worker keeps them. The router is imported here and not at
// the top: it imports the views, which use this store
async function loadPagesOf(type: string) {
  const { default: router } = await import('@/js/vue-plugins/router');
  const views = router
    .getRoutes()
    // and the outing form: the outing of a topo is written in the mountains
    .filter((route) => [type, 'offline', 'outing-add'].includes(String(route.name)))
    // their loaders, or the views themselves once loaded
    .map((route) => route.components?.default)
    .filter((view) => view !== undefined);
  // the map of the pages and of the outing form (MapLibre), and the viewer the images open in
  await Promise.all([
    import('@/components/map/C2cMap.vue'),
    import('@/components/image-viewer/ImageViewer.vue'),
    // with their dictionaries
    ...views.map(preloadView),
  ]);
}

// A deploy gives the files of the pages new names: the ones kept for the documents saved offline are no longer the
// ones the app asks for, and their pages opened blank without a network. Loaded again once per build, online
const PAGES_BUILD_KEY = 'c2c.offlinePagesBuild';
export async function reloadPagesAfterDeploy(types: string[]) {
  try {
    if (!types.length || localStorage.getItem(PAGES_BUILD_KEY) === C2C_BUILD_ID) {
      return;
    }
    await Promise.all([...new Set(types)].map(loadPagesOf));
    localStorage.setItem(PAGES_BUILD_KEY, C2C_BUILD_ID);
  } catch {
    // offline, or no local storage: next start
  }
}

// The browser says it is offline on some phones that still have a network: a request to the API decides
async function apiReachable() {
  try {
    await fetch(`${config.urls.api}/health`, { mode: 'no-cors', cache: 'no-store', signal: timeoutSignal(4000) });
    return true;
  } catch {
    return false;
  }
}

export const useOfflineStore = defineStore('offline', () => {
  const online = ref(navigator.onLine !== false);
  const savedDocs = ref<SavedEntry[]>([]);
  const folders = ref<Folder[]>([]);
  // type/id of the documents being saved
  const downloading = ref(new Set<string>());
  // how far the files of each of them are: done (kept or failed) out of total
  const progress = ref(new Map<string, { done: number; total: number }>());

  let recheck: number | undefined;
  async function checkConnection() {
    window.clearTimeout(recheck);
    online.value = await apiReachable();
    if (!online.value) {
      recheck = window.setTimeout(checkConnection, 15000);
    }
  }
  window.addEventListener('online', () => {
    window.clearTimeout(recheck);
    online.value = true;
  });
  window.addEventListener('offline', checkConnection);
  if (!online.value) {
    void checkConnection();
  }

  async function refresh() {
    [savedDocs.value, folders.value] = await Promise.all([idb.listDocuments(), idb.listFolders()]);
  }
  // The files of the downloads in progress: a document removed meanwhile must not take the ones they share
  const downloadingKeys = new Set<Set<string>>();
  function keysInUse() {
    const used = new Set<string>();
    for (const entry of savedDocs.value) {
      if (entry.mode === OFFLINE_MODE) {
        entry.assets?.keys?.forEach((key) => {
          used.add(key);
          // a tile another copy moved already, for this one still to move (migrateTileKeys)
          used.add(tileCacheKey(key));
        });
      }
    }
    downloadingKeys.forEach((keys) => keys.forEach((key) => used.add(key)));
    return used;
  }

  // after a change of the saved documents: the files of keys that none of them uses any more go
  async function release(keys?: string[]) {
    await refresh();
    if (keys?.length) {
      // its code not loaded (offline, after a deploy): the files stay until the next change
      await savedAssets()
        .then(({ releaseAssets }) => releaseAssets(keys, keysInUse()))
        .catch(() => {});
    }
  }

  // The documents saved offline before the cache of saved-assets.ts: their files copied there from the former caches,
  // once, then those caches removed (with the files of the documents removed since, which nothing would remove)
  async function migrateLegacy() {
    const legacy = savedDocs.value.filter(
      (entry) =>
        isOfflineEntry(entry) &&
        !entry.assets?.keys &&
        // a download in progress, or one stopped halfway (the tab closed): its files are not in the former caches
        entry.assets?.done !== false &&
        !isDownloading(entry.type, entry.id)
    );
    const { deleteLegacyCaches, migrateLegacyAssets } = await savedAssets();
    for (const entry of legacy) {
      const kept = await migrateLegacyAssets(await legacyAssetUrlsOf(entry.data));
      await idb.setAssets(entry.type, entry.id, {
        done: true,
        // what failed before may be the code of the pages, which this does not check
        failed: Math.max(kept.failed, entry.assets?.failed ?? 0),
        keys: kept.keys,
        bytes: kept.bytes + sizeOf(entry.data),
      });
    }
    await deleteLegacyCaches();
    if (legacy.length) {
      await refresh();
    }
  }

  // The OpenTopoMap tiles of the copies saved before our cache of them (15/12/2026), under the key of the server a: moved
  // to their key now, once, so the map finds them
  // ponytail: remove after 2027-06-15, with moveToTileKeys: a copy not opened since keeps its document, not its map
  async function migrateTileKeys() {
    const former = savedDocs.value.filter(
      (entry) => !isDownloading(entry.type, entry.id) && entry.assets?.keys?.some((key) => tileCacheKey(key) !== key)
    );
    if (!former.length) {
      return;
    }
    const { moveToTileKeys } = await savedAssets();
    for (const entry of former) {
      await moveToTileKeys([...entry.assets!.keys!]);
      await idb.moveAssetKeys(entry.type, entry.id, tileCacheKey);
    }
    await refresh();
  }

  // The files of the offline copies still in the cache: the browser may have cleared them (short of space, data of the
  // site cleared). A copy that lost some says it is incomplete, and can be downloaded again
  async function checkAssets() {
    let changed = false;
    for (const entry of savedDocs.value) {
      const keys = entry.assets?.keys;
      if (!isOfflineEntry(entry) || !keys || !entry.assets?.done || isDownloading(entry.type, entry.id)) {
        continue;
      }
      const { missingAssets } = await savedAssets();
      const missing = await missingAssets(keys);
      if (missing !== (entry.assets.missing ?? 0)) {
        await idb.setMissing(entry.type, entry.id, missing);
        changed = true;
      }
    }
    if (changed) {
      await refresh();
    }
  }

  // The entries saved before they had owners. A device where one account only had its favourites sent: the copies are
  // that user's. Otherwise nobody's: the favourites of the device, which the next user signing in is asked about
  // the incident reports saved with the personal information of their author, before it was left out
  async function removePersonalData() {
    if (await idb.removePersonalData()) {
      await refresh();
    }
  }

  async function migrateOwners() {
    const legacy = savedDocs.value.filter((entry) => !entry.owners);
    const users = await syncedUsers();
    for (const entry of legacy) {
      await idb.setOwners(entry.type, entry.id, users.length === 1 && isOfflineEntry(entry) ? users : []);
    }
    await forgetSyncedUsers();
    if (legacy.length) {
      await refresh();
    }
  }

  // the offline copies that need something, the most urgent first
  const ATTENTION_ORDER: Attention[] = ['incomplete', 'expired', 'update'];
  const needingAttention = computed(() =>
    savedDocs.value
      .map((entry) => ({ entry, attention: attentionOf(entry) }))
      .filter((item): item is { entry: SavedEntry; attention: Attention } => !!item.attention)
      .sort((a, b) => ATTENTION_ORDER.indexOf(a.attention) - ATTENTION_ORDER.indexOf(b.attention))
  );

  // what the app reminds of once a day (App.vue): a copy of 7 to 30 days old is shown in Favourites only
  const toRemind = computed(() => needingAttention.value.filter((item) => item.attention !== 'update'));

  // no IndexedDB (a private window of an old browser): no saved documents. No Cache API: nothing to migrate or check
  const ready = refresh()
    .then(removePersonalData)
    .then(migrateOwners)
    .then(migrateLegacy)
    .then(migrateTileKeys)
    .then(checkAssets)
    .catch(() => {});
  // after the checks: not in the way of the start of the page
  void ready.then(() => {
    if (online.value) {
      void followRedirections();
      void reloadPagesAfterDeploy(savedDocs.value.filter(isOfflineEntry).map((entry) => entry.type));
    }
  });

  const find = (type: string, id: number) => savedDocs.value.find((entry) => entry.type === type && entry.id === id);
  const isDownloading = (type: string, id: number) => downloading.value.has(`${type}/${id}`);

  async function saveDocument(args: {
    type: string;
    id: number;
    lang: string;
    title: string;
    folderId?: string | null;
    mode?: SavedMode;
    // those of the copy it replaces when not given
    owners?: number[];
  }) {
    const { type, id, title, folderId = null, mode = ONLINE_MODE, owners } = args;
    const key = `${type}/${id}`;
    // a bookmark of a saved document would drop its offline copy
    if (downloading.value.has(key) || (mode === ONLINE_MODE && find(type, id))) {
      return;
    }
    downloading.value.add(key);
    try {
      // the language of the requests of the page, which the service worker answers from the saved copy
      const lang = c2c.getApiLang(args.lang);
      // whatever its type: kept as the API answered it
      const data: SavedEntry['data'] = (await (c2c[type] as DocumentService).getCooked(id, lang)).data;
      // merged into another document since it was saved: the copy goes there
      const redirectsTo = redirectionOf(data);
      if (redirectsTo !== null) {
        // nothing saved to move: not saved, the caller tells it failed
        if (!find(type, id)) {
          throw new Error(`${type}/${id} merged into ${redirectsTo}, with no saved copy`);
        }
        await idb.setRedirectsTo(type, id, redirectsTo);
        await refresh();
        await follow(find(type, id)!);
        return;
      }
      // the files of the copy it replaces, which the new one may not use
      const formerKeys = find(type, id)?.assets?.keys;
      await idb.saveDocument({ type, id, lang, data, title, folderId, mode, owners });
      if (mode === OFFLINE_MODE) {
        // without it, the browser may clear the data of the site when the phone is short of space
        navigator.storage?.persist?.().catch(() => {});
        // the code of its pages too, before the copy is said complete: a phone put offline right after it would not
        // open them (the outing form, in a hut); not loaded, it counts as a failed file
        const pages = loadPagesOf(type).then(
          () => 0,
          () => 1
        );
        await idb.setAssets(type, id, { done: false, failed: 0 });
        await refresh();
        // and the page of the app, to start it offline (src/pwa/shell.ts): the service worker keeps it when it
        // installs, unless there was no network then. Not kept, it counts as a failed file too
        const shell = import('@/pwa/shell')
          .then(({ keepShell }) => keepShell(new URL(import.meta.env.BASE_URL, location.origin).href))
          .then(
            (kept) => (kept ? 0 : 1),
            () => 1
          );
        // the images, and the tiles of each layer it takes offline
        const [{ offlineImageUrlsOf, offlineTilesOf }, { assetKey, keepAssets }] = await Promise.all([
          offlineAssets(),
          savedAssets(),
        ]);
        const tiles = offlineTilesOf(data);
        const urls = [...offlineImageUrlsOf(data), ...tiles.urls];
        const keys = new Set(urls.map(assetKey));
        downloadingKeys.add(keys);
        try {
          const onProgress = (done: number, total: number) => progress.value.set(key, { done, total });
          const kept = await keepAssets(urls, onProgress).catch(() => ({ keys: [], bytes: 0, failed: keys.size }));
          await idb.setAssets(type, id, {
            done: true,
            failed: kept.failed + (await pages) + (await shell),
            keys: kept.keys,
            bytes: kept.bytes + sizeOf(data),
            layers: tiles.layers,
          });
        } finally {
          downloadingKeys.delete(keys);
        }
      }
      await release(formerKeys);
    } finally {
      downloading.value.delete(key);
      progress.value.delete(key);
    }
  }

  // A copy of a document merged into another one: the other one downloaded instead, for the same owners, in the same
  // folder, then the copy removed. Their favourite moved on the API with the merge. A copy of the target already there
  // keeps its own folder, and takes the owners of this one too
  async function follow(entry: SavedEntry) {
    const { type, redirectsTo } = entry;
    if (redirectsTo === undefined) {
      return;
    }
    const target = find(type, redirectsTo);
    const owners = [...new Set([...(target?.owners ?? []), ...(entry.owners ?? [])])];
    // the users who kept the favourite of nobody out of their account: not offered the target either
    const declined = [...new Set([...(target?.declined ?? []), ...(entry.declined ?? [])])];
    // isOfflineEntry, a type guard, would leave nothing of target in the other branch
    const offlineTarget = target && isOfflineEntry(target) ? target : undefined;
    // a favourite of the target without its content
    const bookmark = offlineTarget ? undefined : target;
    if (offlineTarget) {
      await idb.setOwners(type, redirectsTo, owners);
    } else {
      // a network error: the copy stays, moved at the next try. A favourite of the target keeps its folder
      await saveDocument({
        type,
        id: redirectsTo,
        lang: entry.lang,
        title: entry.title,
        folderId: bookmark ? bookmark.folderId : entry.folderId,
        mode: OFFLINE_MODE,
        owners,
      });
      const saved = find(type, redirectsTo);
      // being downloaded already (another try): the copy stays until the target is there
      if (!saved || !isOfflineEntry(saved)) {
        return;
      }
      // the copy removed during the download: the target goes back to what it was
      if (!find(type, entry.id)) {
        if (bookmark) {
          await idb.setOwners(type, redirectsTo, bookmark.owners ?? []);
          await makeOnline(type, redirectsTo);
        } else {
          await removeDocument(type, redirectsTo);
        }
        return;
      }
      const title = titleOf(saved.data);
      if (title) {
        await idb.setTitle(type, redirectsTo, title);
      }
    }
    await idb.setDeclined(type, redirectsTo, declined);
    await removeDocument(type, entry.id);
  }

  // the copies the service worker, or a page, found merged: moved to the document they were merged into.
  // One pass at a time: two would download the same target. Each copy read again before it moves: an earlier move of
  // the pass may have changed it (a chain of merges, 40 into 41 into 42)
  let following: Promise<void> | null = null;
  async function followAll() {
    const ids = savedDocs.value
      .filter((item) => item.redirectsTo !== undefined)
      .map((item) => [item.type, item.id] as const);
    for (const [type, id] of ids) {
      const entry = find(type, id);
      if (entry && !isDownloading(type, id)) {
        await follow(entry).catch(() => {});
      }
    }
  }
  function followRedirections() {
    // cleared once assigned: a pass with nothing to move ends before the assignment
    following ??= followAll().finally(() => {
      following = null;
    });
    return following;
  }

  // a page found this document merged into another one (the API answered a redirection): its copy moves there
  async function redirected(type: string, id: number, redirectsTo: number) {
    const entry = find(type, id);
    if (!entry || !isOfflineEntry(entry) || isDownloading(type, id)) {
      return;
    }
    await idb.setRedirectsTo(type, id, redirectsTo);
    await refresh();
    await follow(find(type, id)!).catch(() => {});
  }

  async function makeOnline(type: string, id: number) {
    const keys = find(type, id)?.assets?.keys;
    await idb.makeOnline(type, id);
    await release(keys);
  }

  async function removeDocument(type: string, id: number) {
    const keys = find(type, id)?.assets?.keys;
    await idb.deleteDocument(type, id);
    await release(keys);
  }

  // the share of the files of a download in progress, 0 to 100; null before its files are known
  function progressOf(type: string, id: number) {
    const current = progress.value.get(`${type}/${id}`);
    return current ? Math.floor((100 * current.done) / Math.max(current.total, 1)) : null;
  }

  async function changed(change: Promise<unknown>) {
    await change;
    await refresh();
  }

  async function createFolder(name: string, section: SavedMode = ONLINE_MODE) {
    const id = `f_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await changed(idb.saveFolder({ id, name, section }));
    return id;
  }

  // A favourite of a user logged out, without its content: no network needed
  async function bookmark(args: { type: string; id: number; lang: string; title: string; folderId?: string | null }) {
    if (find(args.type, args.id)) {
      return;
    }
    await changed(
      idb.saveDocument({
        ...args,
        lang: c2c.getApiLang(args.lang),
        data: null,
        folderId: args.folderId ?? null,
        mode: ONLINE_MODE,
        owners: [],
      })
    );
  }

  // The folders of the two former sections (online, offline) are one set now: those of the same name become one
  async function mergeFoldersByName() {
    const kept = new Map<string, Folder>();
    let merged = false;
    // the online folder is the one kept: the ids, of the creation time, do not order folders created in the same ms
    const onlineFirst = [...folders.value].sort(
      (a, b) => Number(b.section === 'online') - Number(a.section === 'online')
    );
    for (const folder of onlineFirst) {
      const name = folder.name.trim().toLowerCase();
      const first = kept.get(name);
      if (!first) {
        kept.set(name, folder);
        continue;
      }
      for (const entry of savedDocs.value.filter((entry) => entry.folderId === folder.id)) {
        await idb.setFolder(entry.type, entry.id, first.id);
      }
      await idb.deleteFolder(folder.id);
      merged = true;
    }
    if (merged) {
      await refresh();
    }
  }

  return {
    online,
    savedDocs,
    // the start is done: the saved documents read, migrated and checked
    ready,
    checkAssets: () => checkAssets().catch(() => {}),
    needingAttention,
    toRemind,
    folders,
    refresh,
    isSaved: (type: string, id: number) => !!find(type, id),
    isOfflineReady: (type: string, id: number) => find(type, id)?.mode === OFFLINE_MODE,
    isDownloading,
    progressOf,
    find,
    saveDocument,
    // a saved document taken offline, or its copy downloaded again: in the same folder
    downloadForOffline: (entry: SavedEntry) => saveDocument({ ...entry, mode: OFFLINE_MODE }),
    // both free the space of its files
    makeOnline,
    removeDocument,
    followRedirections: () => followRedirections(),
    redirected,
    moveToFolder: (type: string, id: number, folderId: string | null) => changed(idb.setFolder(type, id, folderId)),
    setOwners: (type: string, id: number, owners: number[]) => changed(idb.setOwners(type, id, owners)),
    setDeclined: (type: string, id: number, declined: number[]) => changed(idb.setDeclined(type, id, declined)),
    createFolder,
    bookmark,
    mergeFoldersByName,
    renameFolder: (folder: Folder, name: string) => changed(idb.saveFolder({ ...folder, name })),
    removeFolder: (id: string) => changed(idb.deleteFolder(id)),
  };
});
