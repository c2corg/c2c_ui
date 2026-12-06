// The GPS files dropped on the map of /map, kept on this device (IndexedDB) from one visit to the next: they never
// leave the browser. Without IndexedDB (storage blocked), they last as long as the page.
import { get, set } from 'idb-keyval';
import { defineStore } from 'pinia';
import { ref } from 'vue';

import { type GpsFile, type GpsTrack, mergeTracks } from '@/js/geo/gps-file';

export const GPS_FILES_KEY = 'c2c.map.gps-files';

export const useGpsFilesStore = defineStore('gps-files', () => {
  const files = ref<GpsFile[]>([]);
  let loading: Promise<void> | null = null;

  function load() {
    loading ??= get<GpsFile[]>(GPS_FILES_KEY)
      .then((stored) => {
        // a file dropped while they were read comes after them
        if (Array.isArray(stored)) files.value = [...stored, ...files.value];
      })
      .catch(() => undefined);
    return loading;
  }

  // a plain copy: IndexedDB does not take the proxies of Vue
  const save = () => set(GPS_FILES_KEY, JSON.parse(JSON.stringify(files.value))).catch(() => undefined);

  function add(file: GpsFile) {
    files.value.push(file);
    void save();
  }

  function remove(fileId: string) {
    files.value = files.value.filter((file) => file.id !== fileId);
    void save();
  }

  function removeTrack(trackId: string) {
    for (const file of files.value) file.tracks = file.tracks.filter((track) => track.id !== trackId);
    // a file left without anything is gone too
    files.value = files.value.filter((file) => file.tracks.length || file.waypoints.length);
    void save();
  }

  function update(change: () => void) {
    change();
    void save();
  }

  /** The tracks given, merged in one, in the file of the first one, in place of the first one */
  function merge(tracks: GpsTrack[]) {
    if (tracks.length < 2) return null;
    const merged = mergeTracks(tracks, tracks.map((track) => track.name).join(' + '));
    const ids = new Set(tracks.map((track) => track.id));
    const target = files.value.find((file) => file.tracks.some((track) => track.id === tracks[0].id))!;
    const index = target.tracks.findIndex((track) => track.id === tracks[0].id);
    target.tracks.splice(index, 0, merged);
    for (const file of files.value) file.tracks = file.tracks.filter((track) => !ids.has(track.id));
    files.value = files.value.filter((file) => file.tracks.length || file.waypoints.length);
    void save();
    return merged;
  }

  return { files, load, add, remove, removeTrack, update, merge };
});
