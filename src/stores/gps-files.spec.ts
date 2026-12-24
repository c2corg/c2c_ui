// @vitest-environment node
import 'fake-indexeddb/auto';
import { clear, get, set } from 'idb-keyval';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isReactive } from 'vue';

import { GPS_FILE_KEY, useGpsFilesStore } from './gps-files';

import type { GpsFile, GpsTrack } from '@/js/geo/gps-file';

// the real store of fake-indexeddb, whose listing of the keys, or the writes of one key, can fail, as with a blocked
// or full storage
// (`pass` writes of the key failing are let through before it fails)
const storage = vi.hoisted(() => ({ fail: false, failWrite: '', pass: 0 }));
vi.mock('idb-keyval', async (importOriginal) => {
  const actual = await importOriginal<typeof import('idb-keyval')>();
  return {
    ...actual,
    keys: () => (storage.fail ? Promise.reject(new Error('blocked')) : actual.keys()),
    set: (key: IDBValidKey, value: unknown) =>
      key === storage.failWrite && storage.pass-- <= 0
        ? new Promise((_, reject) => setTimeout(() => reject(new Error('full')), 5))
        : actual.set(key, value),
  };
});

// started `start` seconds after 2026-06-01, 07:00 UTC
const track = (id: string, start: number): GpsTrack => ({
  id,
  name: id,
  geometry: {
    type: 'LineString',
    coordinates: [
      [6, 45, 0, 1780297200 + start],
      [6.01, 45.01, 0, 1780297200 + start + 60],
    ],
  },
  color: '#e6194b',
  visible: true,
});

const file = (id: string, tracks: GpsTrack[]): GpsFile => ({
  id,
  name: `${id}.gpx`,
  tracks,
  waypoints: [],
  visible: true,
  added: 0,
});

// the writes to IndexedDB are not awaited by the store
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('the GPS files store', () => {
  beforeEach(async () => {
    await clear();
    storage.pass = 0;
    setActivePinia(createPinia());
  });

  it('keeps the files on the device, and reads them back', async () => {
    const store = useGpsFilesStore();
    await store.load();
    store.add(file('f', [track('a', 1000)]));
    await settled();

    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).id).toBe('f');

    setActivePinia(createPinia());
    const other = useGpsFilesStore();
    await other.load();
    expect(other.files.map((f) => f.id)).toEqual(['f']);
  });

  it('does not make the coordinates of the tracks reactive, and still stores them', async () => {
    const store = useGpsFilesStore();
    await store.load();
    store.add(file('f', [track('a', 1000)]));
    await settled();

    expect(isReactive(store.files[0].tracks[0].geometry)).toBe(false);
    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks[0].geometry.coordinates).toHaveLength(2);

    const geometry = {
      type: 'LineString' as const,
      coordinates: [
        [6, 45, 100, 0],
        [6.1, 45.1, 100, 0],
        [6.2, 45.2, 100, 0],
      ],
    };
    store.setTrackGeometry('a', geometry);
    await settled();

    expect(isReactive(store.files[0].tracks[0].geometry)).toBe(false);
    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks[0].geometry.coordinates).toHaveLength(3);
  });

  it('keeps the stored files when one is added before they are read, or by another tab', async () => {
    await set(GPS_FILE_KEY + 'old', { ...file('old', [track('a', 1000)]), added: 1 });
    const store = useGpsFilesStore();
    // added before the stored files are read
    store.add({ ...file('new', [track('b', 2000)]), added: 2 });
    // and by another tab, which this one has not read
    await set(GPS_FILE_KEY + 'other', { ...file('other', [track('c', 3000)]), added: 3 });
    await store.load();
    store.remove('new');
    await settled();

    setActivePinia(createPinia());
    const next = useGpsFilesStore();
    await next.load();
    expect(next.files.map((f) => f.id)).toEqual(['old', 'other']);
  });

  it('says when the stored files cannot be read, and does not erase them', async () => {
    await set(GPS_FILE_KEY + 'old', file('old', [track('a', 1000)]));
    storage.fail = true;
    const store = useGpsFilesStore();
    await store.load();
    storage.fail = false;
    store.add(file('new', [track('b', 2000)]));
    await settled();

    expect(store.loadFailed).toBe(true);
    expect(((await get(GPS_FILE_KEY + 'old')) as GpsFile).id).toBe('old');
  });

  it('saves a change of a file', async () => {
    const store = useGpsFilesStore();
    store.add(file('f', [track('a', 1000)]));
    store.update(store.files[0], () => (store.files[0].tracks[0].color = '#000000'));
    await settled();

    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks[0].color).toBe('#000000');
  });

  it('removes a track, and its file once empty', async () => {
    const store = useGpsFilesStore();
    store.add(file('f', [track('a', 1000), track('b', 2000)]));
    store.add(file('g', [track('c', 3000)]));

    store.removeTrack('a');
    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([['b'], ['c']]);
    store.removeTrack('c');
    expect(store.files.map((f) => f.id)).toEqual(['f']);
  });

  it('merges tracks of several files into the file of the first one', () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 500)];
    store.add(file('f', [a, b]));
    store.add(file('g', [c]));

    const merged = store.merge([b, c])!;

    expect(store.files.map((f) => f.id)).toEqual(['f']);
    expect(store.files[0].tracks.map((t) => t.id)).toEqual(['a', merged.id]);
    // in the order of their times: c first
    expect(merged.geometry.coordinates).toEqual([c.geometry.coordinates, b.geometry.coordinates]);
  });

  it('forgets the document of a file that took tracks from another', () => {
    const store = useGpsFilesStore();
    const [a, b] = [track('a', 1000), track('b', 2000)];
    store.add({ ...file('f', [a]), source: 'r1' });
    store.add({ ...file('g', [b]), source: 'r2' });
    store.merge([a, b]);
    expect(store.files.map((f) => f.source)).toEqual([undefined]);
  });

  it('stores the merge: the file of the merged track, and none for the file left empty', async () => {
    const store = useGpsFilesStore();
    const [a, b] = [track('a', 1000), track('b', 2000)];
    store.add(file('f', [a]));
    store.add(file('g', [b]));
    store.merge([a, b]);
    await settled();

    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks).toHaveLength(1);
    expect(await get(GPS_FILE_KEY + 'g')).toBeUndefined();
  });

  it('loses no track when the merged track cannot be stored', async () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 3000)];
    store.add(file('f', [a]));
    store.add(file('g', [b, c]));
    store.add(file('h', [track('d', 4000)]));
    await settled();
    storage.failWrite = GPS_FILE_KEY + 'f';
    store.merge([a, b, store.files[2].tracks[0]]);
    // a change of a file the merge took a track from, while the merged track is being stored
    store.update(store.files[1], () => (store.files[1].tracks[0].color = '#3cb44b'));
    await settled();
    storage.failWrite = '';

    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks.map((t) => t.id)).toEqual(['a']);
    expect(((await get(GPS_FILE_KEY + 'g')) as GpsFile).tracks.map((t) => t.id)).toEqual(['b', 'c']);
    expect(((await get(GPS_FILE_KEY + 'h')) as GpsFile).tracks.map((t) => t.id)).toEqual(['d']);
    // the page says so, and shows the tracks as they were: a later change of a file stores all its tracks
    expect(store.saveFailed).toBe(true);
    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([['a'], ['b', 'c'], ['d']]);
    store.update(store.files[1], () => (store.files[1].visible = false));
    await settled();
    expect(((await get(GPS_FILE_KEY + 'g')) as GpsFile).tracks.map((t) => t.id)).toEqual(['b', 'c']);
  });

  it('loses no track when a file of a merge is emptied while the merged track fails to be stored', async () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 3000)];
    store.add(file('f', [a]));
    store.add(file('g', [b, c]));
    await settled();
    storage.failWrite = GPS_FILE_KEY + 'f';
    store.merge([a, b]);
    // the last track left in g, removed while the merged track is being stored: g is gone from the page
    store.removeTrack('c');
    expect(store.files.map((f) => f.id)).toEqual(['f']);
    await settled();
    storage.failWrite = '';

    // the merge undone: g is back, with the track merged but not the one removed
    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([['a'], ['b']]);
    expect(((await get(GPS_FILE_KEY + 'g')) as GpsFile).tracks.map((t) => t.id)).toEqual(['b']);
  });

  it('loses no track when the merged track is removed while it fails to be stored', async () => {
    const store = useGpsFilesStore();
    const [a, b] = [track('a', 1000), track('b', 2000)];
    store.add(file('f', [a]));
    store.add(file('g', [b]));
    await settled();
    storage.failWrite = GPS_FILE_KEY + 'f';
    const merged = store.merge([a, b])!;
    store.removeTrack(merged.id);
    await settled();
    storage.failWrite = '';

    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([['a'], ['b']]);
    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks.map((t) => t.id)).toEqual(['a']);
    expect(((await get(GPS_FILE_KEY + 'g')) as GpsFile).tracks.map((t) => t.id)).toEqual(['b']);
  });

  it('loses no track when a file of a merge is deleted while the merged track fails to be stored', async () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 3000)];
    store.add(file('f', [a]));
    store.add({ ...file('g', [b, c]), waypoints: [{ name: 'W', coordinates: [6, 45, 0, 0] }] });
    await settled();
    storage.failWrite = GPS_FILE_KEY + 'f';
    const undone = vi.fn();
    store.merge([a, b], undone);
    store.remove('g');
    await settled();
    storage.failWrite = '';

    // the merge undone: g is back with the track merged, not with the track and the waypoint deleted with it
    expect(undone).toHaveBeenCalledOnce();
    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([['a'], ['b']]);
    const stored = (await get(GPS_FILE_KEY + 'g')) as GpsFile;
    expect(stored.tracks.map((t) => t.id)).toEqual(['b']);
    expect(stored.waypoints).toEqual([]);
  });

  it('loses no track when a merge of the merged track of another fails to be stored', async () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 3000)];
    store.add(file('f', [a]));
    store.add(file('g', [b, c]));
    await settled();
    // the first merged track is stored, not the second
    storage.failWrite = GPS_FILE_KEY + 'f';
    storage.pass = 1;
    const first = store.merge([a, b])!;
    // the write of the first has taken the merged track, and is not done
    await Promise.resolve();
    await Promise.resolve();
    store.merge([first, c]);
    await settled();
    storage.failWrite = '';

    // the second merge undone: c is back in g, in the storage too
    expect(store.files.map((f) => f.tracks.map((t) => t.id))).toEqual([[first.id], ['c']]);
    expect(((await get(GPS_FILE_KEY + 'g')) as GpsFile).tracks.map((t) => t.id)).toEqual(['c']);
    expect(((await get(GPS_FILE_KEY + 'f')) as GpsFile).tracks.map((t) => t.id)).toEqual([first.id]);
  });

  it('deletes a file of a merge once the merged track is stored', async () => {
    const store = useGpsFilesStore();
    const [a, b, c] = [track('a', 1000), track('b', 2000), track('c', 3000)];
    store.add(file('f', [a]));
    store.add(file('g', [b, c]));
    await settled();
    const undone = vi.fn();
    store.merge([a, b], undone);
    store.remove('g');
    await settled();

    expect(undone).not.toHaveBeenCalled();
    expect(store.files.map((f) => f.id)).toEqual(['f']);
    expect(await get(GPS_FILE_KEY + 'g')).toBeUndefined();
  });
});
