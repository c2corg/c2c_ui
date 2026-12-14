// The outing drafts of the device (src/pwa/outing-queue.ts) as the pages show them, and their publication: only when
// the user asks ("Publish now" on the drafts page, or the form), never by itself, so that nothing leaves unexpectedly
import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { notify } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import {
  classifyFailure,
  heldLocks,
  isServerUnavailable,
  listPending,
  newPending,
  sendingLock,
  whileSending,
  withQueue,
  writePending,
  type PendingOuting,
} from '@/pwa/outing-queue';
import { useLanguageStore } from '@/stores/language';
import { useOfflineStore } from '@/stores/offline';
import { useUserStore } from '@/stores/user';

// IndexedDB stores a copy (structured clone), which a reactive proxy of the form cannot give
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

// what the API said, as short as the user can read and show it
function readableError(error: unknown) {
  const { response, message } = (error ?? {}) as {
    response?: { status?: number; data?: { errors?: { name?: string; description?: string }[]; description?: string } };
    message?: string;
  };
  const errors = response?.data?.errors;
  const detail = errors?.length
    ? errors.map((e) => `${e.name ?? 'field'}: ${e.description ?? 'error'}`).join(', ')
    : (response?.data?.description ?? message ?? 'network');
  return response?.status ? `${response.status} — ${detail}` : detail;
}

interface DraftOptions {
  unanswered?: boolean;
  missing?: string[];
}

export const useOutingQueueStore = defineStore('outing-queue', () => {
  // named $gettext: the extraction of the messages to translate (tools/extract-messages.ts) looks for it
  const { gettext: $gettext, ngettext: $ngettext } = useLanguageStore();
  const user = useUserStore();
  const offline = useOfflineStore();

  // all the outings waiting on the device, and those of the user signed in: on a phone or a computer shared by several
  // people, the drafts of the others stay theirs, out of sight (signed out, nobody's are shown)
  const all = ref<PendingOuting[]>([]);
  const mine = (item: PendingOuting) => user.id !== null && item.owner === user.id;
  const pending = computed(() => all.value.filter(mine));
  // the drafts of everyone on the device: signed out, the page says some wait for their author to sign in
  const onDevice = computed(() => all.value.length);
  const syncing = ref(false);
  // ready to go: complete, not frozen, with a route, not being sent by a tab
  const ready = computed(() =>
    pending.value.filter((item) => !item.missing?.length && !item.conflict && !item.needsRouteAssoc && !item.sending)
  );
  // the outings this tab is sending now
  const sendingHere = new Set<string>();

  async function refresh() {
    all.value = await listPending();
    await settleCutSends();
  }

  // a send whose tab went before the answer (closed, or stopped by the phone): it may be published, to be checked. Its
  // lock went with its tab; without Web Locks, a send of another tab counts as cut: a check, never a duplicate
  async function settleCutSends() {
    if (!all.value.some((item) => item.sending && !sendingHere.has(item.id))) {
      return;
    }
    const held = await heldLocks();
    const cut = (item: PendingOuting) => item.sending && !sendingHere.has(item.id) && !held?.has(sendingLock(item.id));
    await change((queue) =>
      queue.map((item) => (cut(item) ? { ...item, sending: false, ...sentWithoutAnswer } : item))
    );
  }
  // no IndexedDB: nothing waiting
  refresh().catch(() => {});

  // the number of outings waiting, on the icon of the installed app
  watch(
    () => pending.value.length,
    (count) => {
      if ('setAppBadge' in navigator) {
        (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
      }
    }
  );

  // back online with outings ready: say where to publish them
  watch(
    () => offline.online,
    (online) => {
      if (online && ready.value.length) {
        notify($gettext('Outings are ready to be published: open My drafts to send them.'), 'is-info');
      }
    }
  );

  async function change(edit: (queue: PendingOuting[]) => PendingOuting[]) {
    all.value = await withQueue(async (queue) => {
      const next = edit(queue);
      await writePending(next);
      return next;
    });
  }

  const update = (id: string, patch: (item: PendingOuting) => Partial<PendingOuting>) =>
    change((queue) => queue.map((item) => (item.id === id ? { ...item, ...patch(item) } : item)));

  const titleOf = (payload: C2cDocument) => payload.locales?.[0]?.title || $gettext('Untitled outing');

  // tried again from the start, as the user asked
  const unfrozen = {
    conflict: false,
    freezeReason: null,
    ambiguous: false,
    attempts: 0,
    lastError: null,
    sending: false,
  };
  // sent by the form without an answer: as a publication from here without one (classifyFailure)
  const sentWithoutAnswer = { conflict: true, freezeReason: 'unanswered' as const, ambiguous: true };

  // Reserved for this tab, read again from the device: another tab may have published it, be sending it, or have
  // saved an incomplete edit of it. byUser: published from its form, which has its route and was checked: refused or
  // route-less on the device does not stop it. Sent without an answer does: it may be on the site already, the user
  // checks first (Try again on the drafts page)
  const blocked = (entry: PendingOuting, byUser: boolean) =>
    byUser
      ? entry.freezeReason === 'unanswered'
      : entry.conflict || entry.needsRouteAssoc || Boolean(entry.missing?.length);

  async function claim(id: string, byUser = false) {
    let claimed: PendingOuting | undefined;
    await change((queue) =>
      queue.map((entry) => {
        if (entry.id !== id || entry.sending || blocked(entry, byUser)) {
          return entry;
        }
        claimed = entry;
        return { ...entry, sending: true };
      })
    );
    return claimed as PendingOuting | undefined;
  }

  // under the lock of its send, taken before it is reserved: an outing marked as sending always has its lock held
  const publishOne = (listed: PendingOuting) =>
    whileSending(listed.id, async () => {
      const item = await claim(listed.id);
      if (!item) {
        return 'skipped';
      }
      sendingHere.add(item.id);
      try {
        return await send(item);
      } finally {
        sendingHere.delete(item.id);
      }
    });

  // A draft published from its form (src/views/wiki/edition/utils/document-edition.ts), under the same lock as the
  // drafts page: two tabs never send it together. 'gone' when another tab published or removed it meanwhile, and
  // 'unanswered' when a send of it got no answer: nothing sent. create gives the id of the new outing; a failure frees the draft and is thrown to the form. removed: false
  // when the device could not drop the draft, published all the same: the user must delete it, not publish it again
  const publishFromForm = (id: string, create: () => PromiseLike<number>) =>
    whileSending(id, async () => {
      if (!(await claim(id, true))) {
        const left = (await listPending()).find((entry) => entry.id === id);
        return left?.freezeReason === 'unanswered' ? ('unanswered' as const) : ('gone' as const);
      }
      sendingHere.add(id);
      let documentId: number;
      try {
        documentId = await create();
      } catch (error) {
        // no answer: it may have arrived. Frozen before the lock goes, so that a send waiting for it does not repeat it
        const { response } = (error ?? {}) as { response?: { status?: number } };
        const unanswered = response?.status === undefined;
        await update(id, () => ({ sending: false, ...(unanswered ? sentWithoutAnswer : {}) })).catch(() => {});
        throw error;
      } finally {
        sendingHere.delete(id);
      }
      const removed = await change((queue) => queue.filter((entry) => entry.id !== id)).then(
        () => true,
        () => false
      );
      return { documentId, removed };
    });

  async function send(item: PendingOuting) {
    const payload = { ...item.payload };
    // the author, if the form had not added them (an outing written without a network)
    if (!payload.associations?.users?.length && user.id) {
      payload.associations = {
        ...payload.associations,
        users: [{ document_id: user.id }],
      } as typeof payload.associations;
    }
    try {
      const response = await (c2c.outing as DocumentService).create(payload);
      if (!response?.data?.document_id) {
        throw new Error('no-id');
      }
      await change((queue) => queue.filter((entry) => entry.id !== item.id));
      return 'published';
    } catch (error) {
      const { response } = (error ?? {}) as { response?: { status?: number } };
      const verdict = classifyFailure(response?.status, item.attempts);
      await update(item.id, () => ({
        sending: false,
        attempts: verdict.attemptsAfter,
        lastError: readableError(error),
        ...(verdict.freeze ? { conflict: true, freezeReason: verdict.reason, ambiguous: verdict.ambiguous } : {}),
      }));
      return isServerUnavailable(response?.status) ? 'unavailable' : verdict.freeze ? 'frozen' : 'failed';
    }
  }

  async function publish() {
    if (syncing.value || !ready.value.length) {
      return;
    }
    if (!user.isLogged) {
      notify($gettext('Sign in to publish your outings. They stay saved on this device.'), 'is-warning');
      return;
    }
    // not sent at all: a failure would say it may have arrived, and freeze them for nothing
    if (navigator.onLine === false) {
      notify($gettext('No network: your outings stay waiting. Publish them once connected.'), 'is-warning');
      return;
    }
    syncing.value = true;
    const results: string[] = [];
    try {
      for (const item of ready.value) {
        const result = await publishOne(item);
        // sent by another tab: said there
        if (result !== 'skipped') {
          results.push(result);
        }
      }
    } finally {
      syncing.value = false;
    }
    // all sent by another tab, or gone meanwhile: nothing to say here
    if (!results.length) {
      return;
    }
    const count = (result: string) => results.filter((r) => r === result).length;
    if (count('published')) {
      notify($ngettext('%{n} outing published', '%{n} outings published', count('published')), 'is-success');
    }
    if (count('frozen')) {
      notify($gettext('Some outings need your decision: see My drafts.'), 'is-warning');
    } else if (!count('published') && count('unavailable') === results.length) {
      notify($gettext('Camptocamp is unavailable for now. Your outings stay waiting: try again later.'), 'is-warning');
    } else if (!count('published')) {
      notify($gettext('Publishing failed. Your outings stay waiting: try again from My drafts.'), 'is-warning');
    }
  }

  return {
    pending,
    onDevice,
    syncing,
    ready,
    refresh,
    publish,
    publishFromForm,
    // a draft opened by its address (?draft=): the user's own only
    get: async (id: string) => (await listPending()).find((item) => item.id === id && mine(item)) ?? null,

    // on the device, to complete or publish later. routeNote: its route could not be found, the note says which one.
    // owner: its author, as the form knew them when it opened (a session refused while saving has already signed the
    // user out). unanswered: the form sent it and got no answer: it may be published already, it waits for the user's
    // check. missing: the fields to complete before publishing it
    async add(payload: C2cDocument, options: DraftOptions & { routeNote?: string; owner?: number | null } = {}) {
      const { routeNote = '', owner = user.id, unanswered = false, missing = [] } = options;
      // the browser may otherwise clear the site's data when the device is short of space
      navigator.storage?.persist?.().catch(() => {});
      const item = {
        ...newPending(plain(payload), titleOf(payload), owner, routeNote.trim(), missing),
        ...(unanswered ? sentWithoutAnswer : {}),
      };
      await change((queue) => [...queue, item]);
      return item;
    },

    // the draft edited again in the form: null when it was published or removed meanwhile
    async edit(id: string, payload: C2cDocument, { unanswered = false, missing = [] }: DraftOptions = {}) {
      let found = false;
      await update(id, (item) => {
        found = true;
        return {
          payload: plain(payload),
          title: titleOf(payload),
          missing,
          needsRouteAssoc: item.needsRouteAssoc && !payload.associations?.routes?.length,
          ...(unanswered ? sentWithoutAnswer : {}),
        };
      });
      return found;
    },

    // the route found back for an outing saved without one: ready to publish
    attachRoute: (id: string, route: { document_id?: number }) =>
      update(id, (item) => {
        const routes = item.payload.associations?.routes ?? [];
        const known = routes.some((r) => r.document_id === route.document_id);
        return {
          ...unfrozen,
          needsRouteAssoc: false,
          missing: (item.missing ?? []).filter((field) => field !== 'routes'),
          payload: {
            ...item.payload,
            associations: {
              ...item.payload.associations,
              routes: known ? routes : [...routes, { document_id: route.document_id }],
            },
          } as C2cDocument,
        };
      }),

    retry: (id: string) => update(id, () => unfrozen),
    remove: (id: string) => change((queue) => queue.filter((item) => item.id !== id)),

    // the outing as a file, to keep it before giving it up
    download(item: PendingOuting) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(item.payload, null, 2)], { type: 'application/json' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `outing-${item.id}.json` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
});
