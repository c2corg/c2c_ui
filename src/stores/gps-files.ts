// The GPS files dropped on the map of /map, kept on this device (IndexedDB) from one visit to the next: they never
// leave the browser. Without IndexedDB (storage blocked), they last as long as the page.
//
// One entry per file (GPS_FILE_KEY + its id): a change writes or deletes the entries of the files it changes, never
// the others. So a change made before the stored files are read, or when they could not be read, or in another tab of
// the map, does not replace files this page has not read: a file added in another tab shows here on the next visit.
import { del, getMany, keys, set } from 'idb-keyval';
import { defineStore } from 'pinia';
import { markRaw, ref, toRaw } from 'vue';

import { type GpsFile, type GpsTrack, mergeTracks } from '@/js/geo/gps-file';

export const GPS_FILE_KEY = 'c2c.map.gps-file:';

// the coordinates of a track are not reactive: a long track has tens of thousands of positions, which Vue would wrap and
// follow one by one; a change of a track gives it a new geometry
const rawGeometry = (track: GpsTrack) => {
  track.geometry = markRaw(toRaw(track.geometry));
  return track;
};
const withRawGeometries = (file: GpsFile) => {
  file.tracks.forEach(rawGeometry);
  return file;
};

// a plain copy: IndexedDB does not take the proxies of Vue (the geometries are plain already, not copied again)
const plain = (file: GpsFile): GpsFile => {
  const geometries = file.tracks.map((track) => toRaw(track.geometry));
  const copy: GpsFile = JSON.parse(
    JSON.stringify({ ...file, tracks: file.tracks.map((track) => ({ ...track, geometry: null })) })
  );
  copy.tracks.forEach((track, i) => (track.geometry = geometries[i]));
  return copy;
};

export const useGpsFilesStore = defineStore('gps-files', () => {
  const files = ref<GpsFile[]>([]);
  // the stored files could not be read: the page says so (they are still stored)
  const loadFailed = ref(false);
  // a change could not be stored: the page says so (the change lasts as long as the page)
  const saveFailed = ref(false);
  let loading: Promise<void> | null = null;

  function load() {
    loading ??= (async () => {
      loadFailed.value = false;
      try {
        const ids = (await keys()).filter((key): key is string => String(key).startsWith(GPS_FILE_KEY));
        const stored = (await getMany<GpsFile | undefined>(ids)).filter((file): file is GpsFile => !!file?.id);
        // a file dropped while they were read is already there
        const shown = new Set(files.value.map((file) => file.id));
        stored.forEach(withRawGeometries);
        files.value = [...stored.filter((file) => !shown.has(file.id)), ...files.value].sort(
          (a, b) => a.added - b.added
        );
      } catch {
        loadFailed.value = true;
        // the next call tries again
        loading = null;
      }
    })();
    return loading;
  }

  // the files a merge took tracks from, while its merged track is being stored: their writes and deletions wait for it,
  // and then store them as the merge left them (kept, or undone)
  // (a file can be part of several merges at once: each one holds it until its own merged track is stored)
  const held = new Map<string, Set<Promise<unknown>>>();
  const afterMerge = (fileId: string) => Promise.all(held.get(fileId) ?? []);
  // the files deleted by the user: an undone merge brings them back with the tracks it merged only
  const removed = new Set<string>();

  // the storage failing (blocked, full) leaves the files on the page
  const write = (file: GpsFile) =>
    afterMerge(file.id)
      .then(() => set(GPS_FILE_KEY + file.id, plain(file)))
      .then(
        () => true,
        () => {
          saveFailed.value = true;
          return false;
        }
      );
  const erase = (fileId: string) => del(GPS_FILE_KEY + fileId).catch(() => undefined);

  const isEmpty = (file: GpsFile) => !file.tracks.length && !file.waypoints.length;

  // a file left without anything is gone (from the storage once a merge it is part of is stored or undone, which can
  // give it its tracks back)
  function saveOrDrop(file: GpsFile) {
    if (!isEmpty(file)) {
      void write(file);
      return;
    }
    files.value = files.value.filter((other) => other.id !== file.id);
    void afterMerge(file.id).then(async () => {
      if (isEmpty(file)) await erase(file.id);
      else await write(file);
    });
  }

  const fileOf = (trackId: string) => files.value.find((file) => file.tracks.some((track) => track.id === trackId));

  function add(file: GpsFile) {
    files.value.push(withRawGeometries(file));
    void write(file);
  }

  function remove(fileId: string) {
    const file = files.value.find((other) => other.id === fileId);
    removed.add(fileId);
    files.value = files.value.filter((other) => other.id !== fileId);
    // deleted from the storage once a merge it is part of is stored, or stored again if the merge is undone
    void afterMerge(fileId).then(async () => {
      if (file && files.value.some((other) => other.id === fileId)) await write(file);
      else await erase(fileId);
    });
  }

  function removeTrack(trackId: string) {
    const file = fileOf(trackId);
    if (!file) return;
    file.tracks = file.tracks.filter((track) => track.id !== trackId);
    saveOrDrop(file);
  }

  /** A change of a file (its visibility, the colour of one of its tracks...), then saved */
  function update(file: GpsFile, change: () => void) {
    change();
    void write(file);
  }

  /**
   * The tracks given, merged in one, in the file of the first one, in place of the first one. `undone` is called if the
   * merged track cannot be stored, once the merge is undone.
   */
  function merge(tracks: GpsTrack[], undone?: () => void) {
    if (tracks.length < 2) return null;
    const target = fileOf(tracks[0].id);
    if (!target) return null;
    const merged = rawGeometry(mergeTracks(tracks, tracks.map((track) => track.name).join(' + ')));
    const ids = new Set(tracks.map((track) => track.id));
    const changed = new Set(tracks.map((track) => fileOf(track.id)).filter((file): file is GpsFile => !!file));
    // the tracks of the files before the merge, put back if the merged track cannot be stored: so a later write of one of
    // these files (its colour, its visibility) does not remove from the storage a track that was not stored merged
    const before = new Map([...changed].map((file) => [file, file.tracks]));
    // a file that took tracks from others no longer is the track of a document (put back if the merge is undone)
    const sources = new Map([...changed].map((file) => [file, file.source]));
    for (const file of changed) delete file.source;
    target.tracks = [...target.tracks];
    target.tracks.splice(
      target.tracks.findIndex((track) => track.id === tracks[0].id),
      0,
      merged
    );
    for (const file of changed) {
      file.tracks = file.tracks.filter((track) => !ids.has(track.id));
    }
    files.value = files.value.filter((file) => !isEmpty(file));
    // the other files change in the storage only once the merged track is stored: a failed write loses no track
    changed.delete(target);
    const done = write(target).then((stored) => {
      [target, ...changed].forEach((file) => {
        const holds = held.get(file.id);
        holds?.delete(done);
        if (!holds?.size) held.delete(file.id);
      });
      if (stored) {
        changed.forEach((file) => removed.has(file.id) || saveOrDrop(file));
        return;
      }
      // undone: each file gets back the tracks merged, not those removed since (nor the others of a file deleted)
      before.forEach((previous, file) => {
        file.source = sources.get(file);
        const kept = new Set(removed.has(file.id) ? [] : file.tracks.map((track) => track.id));
        file.tracks = previous.filter((track) => ids.has(track.id) || kept.has(track.id));
        // nor the waypoints of a file deleted
        if (removed.has(file.id)) file.waypoints = [];
      });
      const shown = new Set(files.value.map((file) => file.id));
      const back = [...before.keys()].filter((file) => !shown.has(file.id) && !isEmpty(file));
      back.forEach((file) => removed.delete(file.id));
      files.value = [...files.value, ...back].sort((a, b) => a.added - b.added);
      undone?.();
    });
    // the target too, once its write is asked: a change of it (removing the merged track) waits as well
    [target, ...changed].forEach((file) => {
      const holds = held.get(file.id) ?? new Set();
      holds.add(done);
      held.set(file.id, holds);
    });
    return merged;
  }

  /** The geometry of a track changed (edited on the map) */
  function setTrackGeometry(trackId: string, geometry: GpsTrack['geometry']) {
    const file = fileOf(trackId);
    const track = file?.tracks.find((other) => other.id === trackId);
    if (file && track) update(file, () => (track.geometry = markRaw(geometry)));
  }

  return { files, loadFailed, saveFailed, load, add, remove, removeTrack, update, merge, setTrackGeometry };
});
