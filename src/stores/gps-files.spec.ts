import 'fake-indexeddb/auto';
import { clear, get } from 'idb-keyval';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { GPS_FILES_KEY, useGpsFilesStore } from './gps-files';

import type { GpsFile, GpsTrack } from '@/js/geo/gps-file';

const track = (id: string, start: number): GpsTrack => ({
  id,
  name: id,
  geometry: {
    type: 'LineString',
    coordinates: [
      [6, 45, 0, start],
      [6.01, 45.01, 0, start + 60],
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
    setActivePinia(createPinia());
  });

  it('keeps the files on the device, and reads them back', async () => {
    const store = useGpsFilesStore();
    await store.load();
    store.add(file('f', [track('a', 1000)]));
    await settled();

    expect(((await get(GPS_FILES_KEY)) as GpsFile[]).map((f) => f.id)).toEqual(['f']);

    setActivePinia(createPinia());
    const other = useGpsFilesStore();
    await other.load();
    expect(other.files.map((f) => f.id)).toEqual(['f']);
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
});
