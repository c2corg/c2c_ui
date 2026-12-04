// The copies of the edit forms, kept on the device while a document is edited (src/views/wiki/edition/utils/
// document-edition.ts): a form left by mistake (back, a closed tab, a phone that ran out of battery) offers them again
// when the same document is edited again. One per user, document and language, the latest only, for a day: a safety
// net, not the drafts (src/pwa/outing-queue.ts), which the user keeps on purpose
import { del, get, keys, set } from 'idb-keyval';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export const AUTOSAVE_HOURS = 24;
const PREFIX = 'autosave:';

export interface Autosave {
  savedAt: number;
  // the version of the document when its edition started: changed on the site since, restoring replaces the changes
  version: number | null;
  document: C2cDocument;
}

// id: the document's, 'new' for a document being created, draft-<id> for an outing draft
export const autosaveKey = (owner: number, type: string, id: string, lang: string) =>
  `${PREFIX}${owner}:${type}:${id}:${lang}`;

const expired = (autosave: Autosave, now: number) => now - autosave.savedAt > AUTOSAVE_HOURS * 3600 * 1000;

export async function readAutosave(key: string, now = Date.now()): Promise<Autosave | null> {
  const autosave = await get<Autosave>(key);
  if (!autosave) {
    return null;
  }
  if (expired(autosave, now)) {
    await del(key);
    return null;
  }
  return autosave;
}

// async: without IndexedDB (blocked storage), idb-keyval throws at once; a rejection is what the callers handle
export const writeAutosave = async (key: string, autosave: Autosave) => set(key, autosave);

export const clearAutosave = async (key: string) => del(key);

// the copies of a day ago and more, of any document: nobody comes back for them
export async function pruneAutosaves(now = Date.now()) {
  for (const key of await keys()) {
    if (typeof key === 'string' && key.startsWith(PREFIX)) {
      await readAutosave(key, now);
    }
  }
}
