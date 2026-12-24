// @vitest-environment node
import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { beforeEach, describe, expect, it } from 'vitest';

import * as store from './offline-store';

const DAY = 24 * 3600 * 1000;

const route = (mode: store.SavedMode) => ({
  type: 'route',
  id: 12,
  lang: 'fr',
  data: { document_id: 12 },
  title: 'Arête des Cosmiques',
  folderId: null,
  mode,
});

const only = async () => {
  const entries = await store.listDocuments();
  expect(entries).toHaveLength(1);
  return entries[0];
};

describe('offline store', () => {
  beforeEach(() => clear());

  it('keeps the content of an offline document only, one copy per document', async () => {
    await store.saveDocument(route('online'));
    expect(await only()).toMatchObject({ mode: 'online', data: null, downloadedAt: null });

    await store.saveDocument({ ...route('offline'), lang: 'en' });
    const offline = await only();
    expect(store.isOfflineEntry(offline)).toBe(true);
    expect(offline.lang).toBe('en');
    expect(offline.downloadedAt).toBeTypeOf('number');

    await store.setFolder('route', 12, 'f1');
    await store.makeOnline('route', 12);
    // one set of folders for favourites and offline copies: it stays in its folder
    expect(await only()).toMatchObject({ mode: 'online', data: null, downloadedAt: null, folderId: 'f1' });
  });

  // as the API answers its author or a moderator
  const xreport = (mode: store.SavedMode) => ({
    type: 'xreport',
    id: 7,
    lang: 'fr',
    data: { document_id: 7, event_type: 'stone_ice_fall', age: 34, gender: 'female', previous_injuries: 'no' },
    title: 'Chute de pierres',
    folderId: null,
    mode,
  });

  it('keeps an incident report offline without the personal information of its author', async () => {
    await store.saveDocument(xreport('offline'));

    expect((await only()).data).toEqual({ document_id: 7, event_type: 'stone_ice_fall' });
  });

  it('keeps an outing offline without its private views', async () => {
    // as the API answers one of its users
    const outing = (views: object) => ({
      ...route('offline'),
      type: 'outing',
      id: 8,
      data: { document_id: 8, ...views },
    });

    await store.saveDocument(outing({ view_count: 42, public_view_count: false }));
    expect((await only()).data).toEqual({ document_id: 8, view_count: null, public_view_count: false });

    await store.saveDocument(outing({ view_count: 42, public_view_count: true }));
    expect((await only()).data).toEqual({ document_id: 8, view_count: 42, public_view_count: true });
  });

  it('removes the personal information of the incident reports saved before', async () => {
    const { set } = await import('idb-keyval');
    await store.saveDocument(route('offline'));
    // as saved before: with it
    await set(store.docKey('xreport', 7), { ...xreport('offline'), owners: [3], savedAt: 1, downloadedAt: 1 });

    expect(await store.removePersonalData()).toBe(true);

    const entries = await store.listDocuments();
    expect(entries.find((entry) => entry.type === 'xreport')).toMatchObject({
      data: { document_id: 7, event_type: 'stone_ice_fall' },
      owners: [3],
    });
    expect(entries.find((entry) => entry.type === 'route')?.data).toEqual({ document_id: 12 });
    // once only
    expect(await store.removePersonalData()).toBe(false);
  });

  it('tells a merged document from its answer, and the title of a cooked one', () => {
    expect(store.redirectionOf({ redirects_to: 41, available_langs: ['fr'] })).toBe(41);
    expect(store.redirectionOf({ document_id: 40, cooked: { title: 'Refuge' } })).toBeNull();
    expect(store.redirectionOf(null)).toBeNull();
    expect(store.titleOf({ cooked: { title_prefix: 'Aiguille du Midi', title: 'Arête des Cosmiques' } })).toBe(
      'Aiguille du Midi : Arête des Cosmiques'
    );
    expect(store.titleOf({ cooked: { title: 'Refuge' } })).toBe('Refuge');
  });

  it('keeps the documents of a deleted folder, without folder', async () => {
    await store.saveFolder({ id: 'f1', name: 'Mont Blanc', section: 'online' });
    await store.saveDocument({ ...route('online'), folderId: 'f1' });
    await store.deleteFolder('f1');
    expect(await store.listFolders()).toEqual([]);
    expect((await only()).folderId).toBeNull();
  });

  it('says whether everything arrived, and how old the copy is', () => {
    const entry = { ...route('offline'), savedAt: 0, downloadedAt: 1000 } as store.SavedEntry;
    expect(store.isDownloadComplete(entry)).toBe(true);
    expect(store.isDownloadComplete({ ...entry, assets: { done: false, failed: 0 } })).toBe(false);
    expect(store.isDownloadComplete({ ...entry, assets: { done: true, failed: 2 } })).toBe(false);
    // files the browser cleared since
    expect(store.isDownloadComplete({ ...entry, assets: { done: true, failed: 0, missing: 3 } })).toBe(false);

    expect(store.freshnessOf(entry, 1000 + 6 * DAY)).toBe('fresh');
    expect(store.freshnessOf(entry, 1000 + 8 * DAY)).toBe('stale');
    expect(store.freshnessOf(entry, 1000 + 31 * DAY)).toBe('very-stale');
    expect(store.freshnessOf({ ...entry, downloadedAt: null })).toBe('unknown');
  });

  it('says what an offline copy needs, files missing first, then its age', () => {
    const entry = { ...route('offline'), savedAt: 0, downloadedAt: 1000 } as store.SavedEntry;
    const complete = { done: true, failed: 0 };
    expect(store.attentionOf({ ...entry, assets: complete }, 1000 + DAY)).toBeNull();
    expect(store.attentionOf({ ...entry, assets: complete }, 1000 + 8 * DAY)).toBe('update');
    expect(store.attentionOf({ ...entry, assets: complete }, 1000 + 31 * DAY)).toBe('expired');
    expect(store.attentionOf({ ...entry, assets: { ...complete, missing: 1 } }, 1000 + 31 * DAY)).toBe('incomplete');
    expect(store.attentionOf({ ...entry, assets: { done: true, failed: 1 } }, 1000 + DAY)).toBe('incomplete');
    // being downloaded, or a bookmark: nothing to say
    expect(store.attentionOf({ ...entry, assets: { done: false, failed: 0 } }, 1000 + 31 * DAY)).toBeNull();
    expect(store.attentionOf({ ...entry, mode: 'online', data: null }, 1000 + 31 * DAY)).toBeNull();
  });

  it('records the files an offline copy lost', async () => {
    await store.saveDocument(route('offline'));
    await store.setAssets('route', 12, { done: true, failed: 0, keys: ['a'] });
    await store.setMissing('route', 12, 1);
    expect((await only()).assets).toEqual({ done: true, failed: 0, keys: ['a'], missing: 1 });
  });

  it('moves the keys of an offline copy from the keys stored now', async () => {
    await store.saveDocument(route('offline'));
    // a download done since the move read the copy: its own keys, already the keys now
    await store.setAssets('route', 12, { done: true, failed: 0, keys: ['new/1', 'new/2'], bytes: 20 });
    await store.moveAssetKeys('route', 12, (key) => key.replace('old/', 'new/'));
    expect((await only()).assets).toEqual({ done: true, failed: 0, keys: ['new/1', 'new/2'], bytes: 20 });

    // a copy saved before: its keys moved, the same file once
    await store.setAssets('route', 12, { done: true, failed: 0, keys: ['old/1', 'new/1', 'old/2'] });
    await store.moveAssetKeys('route', 12, (key) => key.replace('old/', 'new/'));
    expect((await only()).assets?.keys).toEqual(['new/1', 'new/2']);
  });
});
