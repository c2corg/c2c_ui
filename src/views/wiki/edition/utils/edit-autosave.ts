// The autosave of an edit form (src/pwa/edit-autosave.ts): a copy written a moment after each change, and offered back
// when the same document is edited again. Given to EditionContainer.vue, which shows the offer, through provide()
import {
  type ComputedRef,
  type InjectionKey,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  type Ref,
  ref,
  watch,
} from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import { markDemElevation } from '@/js/geo/elevation';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { clearAutosave, pruneAutosaves, readAutosave, writeAutosave } from '@/pwa/edit-autosave';

// after the last change: a typed word is not a write
export const AUTOSAVE_DELAY = 2000;

export interface AutosaveOffer {
  savedAt: number;
  // the document changed on the site since the copy was made: restoring replaces those changes
  changedSince: boolean;
}

export interface EditAutosave {
  offer: Ref<AutosaveOffer | null>;
  restore: () => void;
  discard: () => Promise<void>;
}

export const EDIT_AUTOSAVE: InjectionKey<EditAutosave> = Symbol('edit-autosave');

const snapshot = (doc: C2cDocument) => JSON.stringify(doc);

// the copy put in the form, with the versions of the document as loaded: the API takes them as the base of the save
function applyCopy(doc: C2cDocument, copy: C2cDocument) {
  const versions = new Map((doc.locales ?? []).map((locale) => [locale.lang, locale.version]));
  const version = doc.version;
  for (const key of Object.keys(doc)) {
    if (!(key in copy)) {
      delete doc[key];
    }
  }
  Object.assign(doc, structuredClone(copy));
  doc.version = version;
  for (const locale of doc.locales ?? []) {
    if (versions.has(locale.lang)) {
      locale.version = versions.get(locale.lang);
    }
  }
}

/**
 * Document: the document of the form, null while it loads. key: where its copy is kept, null when nothing is (signed
 * out). Returns done(), to call once the document is saved, published, or kept as a draft: its copy is no longer
 * needed.
 */
// restored: called once the copy is put back in the document, before its watchers run
export function useEditAutosave(
  document: ComputedRef<C2cDocument | null | undefined>,
  key: () => string | null,
  restored?: () => void
) {
  const offer = ref<AutosaveOffer | null>(null);
  // the edition under way: its key, the document as loaded, and the copy offered
  // doc: the document edited, written under its own key even once the form shows another one. dirty: changed since,
  // back to as loaded or not
  let current: {
    doc: C2cDocument;
    key: string;
    baseline: string;
    version: number | null;
    copy: C2cDocument | null;
    dirty: boolean;
  } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function write() {
    timer = null;
    if (!current) {
      return;
    }
    const text = snapshot(current.doc);
    const { key: target, baseline, version, dirty } = current;
    if (text !== baseline) {
      writeAutosave(target, { savedAt: Date.now(), version, document: JSON.parse(text) as C2cDocument }).catch(
        () => {}
      );
    } else if (dirty) {
      // changed, then back to the document as loaded: nothing to keep. Untouched, a copy offered stays offered
      clearAutosave(target).catch(() => {});
    }
  }

  // written now, the form being left or the tab hidden: a phone's back button or a closed app keeps what was typed
  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    write();
  }

  async function start(doc: C2cDocument) {
    // another document in the same form: the copy of the previous one written first
    if (current) {
      flush();
    }
    offer.value = null;
    current = null;
    const target = key();
    if (!target) {
      return;
    }
    // once the view has set the document up (afterLoad): its own changes are not the user's
    await nextTick();
    if (document.value !== doc) {
      return;
    }
    current = { doc, key: target, baseline: snapshot(doc), version: doc.version ?? null, copy: null, dirty: false };
    const kept = await readAutosave(target).catch(() => null);
    if (!kept || current?.key !== target || snapshot(kept.document) === current.baseline) {
      return;
    }
    current.copy = kept.document;
    offer.value = {
      savedAt: kept.savedAt,
      changedSince: kept.version !== null && doc.version !== undefined && kept.version !== doc.version,
    };
  }

  watch(
    () => document.value,
    (doc) => {
      if (doc) {
        void start(doc);
      }
    },
    { immediate: true }
  );

  watch(
    () => document.value,
    () => {
      if (!current) {
        return;
      }
      current.dirty = true;
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(write, AUTOSAVE_DELAY);
    },
    { deep: true }
  );

  function restore() {
    const doc = document.value;
    if (!doc || !current?.copy) {
      return;
    }
    applyCopy(doc, current.copy);
    // a copy of an earlier visit: its track is not the one corrected with the terrain model in this one, if any
    markDemElevation(doc, false);
    offer.value = null;
    restored?.();
  }

  async function discard() {
    offer.value = null;
    if (current) {
      current.copy = null;
      await clearAutosave(current.key).catch(() => {});
    }
  }

  // saved, published, or kept as a draft: no copy, and none written by a change waiting
  function done() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    offer.value = null;
    if (current) {
      void clearAutosave(current.key).catch(() => {});
      current = null;
    }
  }

  const onHidden = () => {
    if (window.document.visibilityState === 'hidden') {
      flush();
    }
  };
  onMounted(() => {
    window.document.addEventListener('visibilitychange', onHidden);
    // the page itself left (a reload, another site): written as it goes, as far as the browser lets it finish
    window.addEventListener('pagehide', flush);
    // the copies of yesterday, of any document
    pruneAutosaves().catch(() => {});
  });
  onBeforeUnmount(() => {
    window.document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', flush);
    flush();
  });
  onBeforeRouteLeave(() => {
    flush();
  });

  provide(EDIT_AUTOSAVE, { offer, restore, discard });

  return { offer, restore, discard, done };
}
