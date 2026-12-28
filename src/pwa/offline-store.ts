// The favourites kept on this device, in IndexedDB, which the service worker reads too (it answers the API from it
// without a network, see service-worker.ts). Two modes:
//   - 'online': a favourite of a user logged out, a title and nothing else, read with a network. A logged in user has
//     their favourites on their account (src/stores/favourites.ts): theirs are sent there, then removed from here;
//   - 'offline': the cooked document, its images and the map tiles around it (in the caches of the service worker),
//     taken to the mountain. A favourite too, logged in or not.
// One copy per document, in the language it was saved in.
//
// A computer may be shared by several people (a family): each copy says who took it offline (owners), and a favourite
// of a user logged out belongs to nobody. A user logged in sees their copies only; logged out, all the copies show (a
// session may end in the mountains), with the favourites of nobody.
import { del, get, keys, set } from 'idb-keyval';

// the documents it keeps
export const SAVABLE_TYPES = ['route', 'waypoint', 'outing', 'article', 'book', 'xreport'];

export const ONLINE_MODE = 'online';
export const OFFLINE_MODE = 'offline';
export type SavedMode = typeof ONLINE_MODE | typeof OFFLINE_MODE;

export interface SavedEntry {
  type: string;
  id: number;
  // the language of the API (?cook=), as saved
  lang: string;
  // the cooked document, offline only
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  title: string;
  folderId: string | null;
  mode: SavedMode;
  // the ids of the users who took this copy offline; nobody for a favourite of a user logged out. Absent from the
  // entries saved before, until they are migrated (src/stores/offline.ts)
  owners?: number[];
  // the users who chose to keep this favourite of nobody out of their account: it is not offered to them again
  declined?: number[];
  savedAt: number;
  // the document was merged into this one (the API answers a redirection to it): the copy moves there
  // (src/stores/offline.ts followRedirections), and is never overwritten by the redirection meanwhile
  redirectsTo?: number;
  // the last copy of the document received (offline only), what its age is counted from
  downloadedAt: number | null;
  // the images and tiles of an offline document: done when all were tried, failed is how many could not be downloaded
  assets?: {
    done: boolean;
    failed: number;
    // the files it uses in the cache of saved-assets.ts, and what the copy weighs with them (bytes). Absent from the
    // copies saved before, until they are migrated (src/stores/offline.ts)
    keys?: string[];
    bytes?: number;
    // how many of those files the cache no longer holds, at the last check: the browser may clear the data of the site
    // when the phone is short of space, or the user may clear it
    missing?: number;
    // the map layers downloaded, with their highest zoom (offline-assets.ts offlineTilesOf): the map offers them
    // without a network. OpenTopoMap only for the copies saved before
    layers?: Record<string, number>;
  };
}

export interface Folder {
  id: string;
  name: string;
  // the section it was created in, before favourites had one set of folders for both: no longer read
  section: SavedMode;
}

export const docKey = (type: string, id: number | string) => `doc:${type}/${id}`;

// The personal information of an incident report, which the API shows to its author and the moderators only (PERSONAL_FIELDS
// in v6_api, c2corg_api/schemas/xreport.py): never kept on the device, which shows its copies to whoever uses it once
// signed out (a session may end in the mountains)
export const XREPORT_PERSONAL_FIELDS = [
  'author_status',
  'activity_rate',
  'age',
  'gender',
  'previous_injuries',
  'autonomy',
  'supervision',
  'qualification',
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withoutPersonal(type: string, data: any): any {
  if (!data) {
    return data;
  }
  if (type === 'outing' && 'view_count' in data && !data.public_view_count) {
    // the views of an outing, which the API shows to its users only unless they are public (v6_api views/outing.py)
    return { ...data, view_count: null };
  }
  if (type !== 'xreport') {
    return data;
  }
  return Object.fromEntries(Object.entries(data).filter(([name]) => !XREPORT_PERSONAL_FIELDS.includes(name)));
}

// The answer of the API for a merged document: the id of the one it was merged into, and nothing else
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const redirectionOf = (data: any): number | null =>
  typeof data?.redirects_to === 'number' ? data.redirects_to : null;

// The title of a cooked document, as the favourites show it (title_prefix of a route: its main summit)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const titleOf = (data: any): string =>
  [data?.cooked?.title_prefix, data?.cooked?.title].filter(Boolean).join(' : ');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hasPersonal = (data: any) => !!data && XREPORT_PERSONAL_FIELDS.some((name) => name in data);
const folderKey = (id: string) => `folder:${id}`;
const isKeyOf = (prefix: string) => (key: IDBValidKey) => typeof key === 'string' && key.startsWith(prefix);

export const isOfflineEntry = (entry?: SavedEntry | null): entry is SavedEntry =>
  !!entry?.data && entry.mode === OFFLINE_MODE;

export function isDownloadComplete(entry: SavedEntry) {
  return !entry.assets || (entry.assets.done && entry.assets.failed === 0 && !entry.assets.missing);
}

async function update(key: string, change: (entry: SavedEntry) => Partial<SavedEntry>) {
  const entry = await get<SavedEntry>(key);
  if (entry) {
    await set(key, { ...entry, ...change(entry) });
  }
}

export async function saveDocument(
  entry: Pick<SavedEntry, 'type' | 'id' | 'lang' | 'data' | 'title' | 'folderId' | 'mode' | 'owners'>
) {
  const key = docKey(entry.type, entry.id);
  const previous = await get<SavedEntry>(key);
  const offline = entry.mode === OFFLINE_MODE;
  await set(key, {
    ...entry,
    data: offline ? withoutPersonal(entry.type, entry.data) : null,
    // the owners of the copy it replaces stay, unless given
    // a plain copy: IndexedDB cannot clone the reactive proxies
    owners: [...(entry.owners ?? previous?.owners ?? [])],
    declined: previous?.declined ?? [],
    savedAt: previous?.savedAt ?? Date.now(),
    downloadedAt: offline ? Date.now() : null,
  } satisfies SavedEntry);
}

// back to a favourite only: the content goes, the folder stays (one set of folders for both)
export const makeOnline = (type: string, id: number) =>
  update(docKey(type, id), () => ({
    mode: ONLINE_MODE,
    data: null,
    downloadedAt: null,
    assets: undefined,
  }));

export const setAssets = (type: string, id: number, assets: SavedEntry['assets']) =>
  update(docKey(type, id), () => ({ assets }));

export const setMissing = (type: string, id: number, missing: number) =>
  update(docKey(type, id), (entry) => (entry.assets ? { assets: { ...entry.assets, missing } } : {}));

// the keys of its files after they moved (saved-assets.ts moveToTileKeys), from the keys stored now: a download done
// meanwhile keeps the keys of its own files
export const moveAssetKeys = (type: string, id: number, keyNow: (key: string) => string) =>
  update(docKey(type, id), (entry) =>
    entry.assets?.keys ? { assets: { ...entry.assets, keys: [...new Set(entry.assets.keys.map(keyNow))] } } : {}
  );

export const setOwners = (type: string, id: number, owners: number[]) => update(docKey(type, id), () => ({ owners }));

export const setDeclined = (type: string, id: number, declined: number[]) =>
  update(docKey(type, id), () => ({ declined }));

export const setRedirectsTo = (type: string, id: number, redirectsTo: number) =>
  update(docKey(type, id), () => ({ redirectsTo }));

export const setTitle = (type: string, id: number, title: string) => update(docKey(type, id), () => ({ title }));

export const setFolder = (type: string, id: number, folderId: string | null) =>
  update(docKey(type, id), () => ({ folderId }));

export const deleteDocument = (type: string, id: number) => del(docKey(type, id));

// The incident reports saved with their personal information, before it was left out: without it now. Whether any changed
export async function removePersonalData() {
  const reports = (await listDocuments()).filter((entry) => entry.type === 'xreport' && hasPersonal(entry.data));
  for (const entry of reports) {
    await update(docKey(entry.type, entry.id), (stored) => ({ data: withoutPersonal(stored.type, stored.data) }));
  }
  return reports.length > 0;
}

async function list<T>(prefix: string) {
  const values = await Promise.all((await keys()).filter(isKeyOf(prefix)).map((key) => get<T>(key)));
  return values.filter((value) => value !== undefined) as T[];
}

export const listDocuments = () => list<SavedEntry>('doc:');
export const listFolders = () => list<Folder>('folder:');

export const saveFolder = (folder: Folder) => set(folderKey(folder.id), folder);

// its documents stay, without a folder
export async function deleteFolder(id: string) {
  for (const entry of await listDocuments()) {
    if (entry.folderId === id) {
      await setFolder(entry.type, entry.id, null);
    }
  }
  await del(folderKey(id));
}

const DAY_MS = 24 * 3600 * 1000;

// how old the copy of an offline document is: conditions change, a copy of last month may say otherwise
export function freshnessOf(entry: SavedEntry, now = Date.now()) {
  if (!entry.downloadedAt) {
    return 'unknown';
  }
  const age = now - entry.downloadedAt;
  return age < 7 * DAY_MS ? 'fresh' : age < 30 * DAY_MS ? 'stale' : 'very-stale';
}

// What an offline copy needs, the most urgent first: files missing (it may not open fully without a network), then its
// age. Never blocking: an old topo is better than none in a hut. Null for a bookmark, a copy being downloaded, or a
// fresh complete one
export type Attention = 'incomplete' | 'expired' | 'update';

export function attentionOf(entry: SavedEntry, now = Date.now()): Attention | null {
  if (!isOfflineEntry(entry) || entry.assets?.done === false) {
    return null;
  }
  if (!isDownloadComplete(entry)) {
    return 'incomplete';
  }
  const freshness = freshnessOf(entry, now);
  return freshness === 'very-stale' ? 'expired' : freshness === 'stale' ? 'update' : null;
}
