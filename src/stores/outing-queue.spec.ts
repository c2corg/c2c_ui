import 'fake-indexeddb/auto';
import { clear } from 'idb-keyval';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import { useOutingQueueStore } from './outing-queue';

import { listPending, writePending } from '@/pwa/outing-queue';

const create = vi.hoisted(() => vi.fn());
vi.mock('@/js/apis/c2c', () => ({ default: { outing: { create } } }));
const user = vi.hoisted(() => ({ isLogged: true, id: 42 as number | null }));
vi.mock('@/stores/user', () => ({ useUserStore: () => user }));
vi.mock('@/stores/language', async () => {
  const { fakeGettext, fakeNgettext } = await import('@/js/gettext-test-utils');
  return { useLanguageStore: () => ({ gettext: fakeGettext, ngettext: fakeNgettext }) };
});
vi.mock('@/stores/offline', () => ({ useOfflineStore: () => ({ online: true }) }));
vi.mock('@/js/toast', () => ({ notify: vi.fn() }));

// an outing as the form gives it: a reactive proxy, which IndexedDB cannot store as it is
const outing = (title: string, routes = [{ document_id: 1 }]) =>
  reactive({ type: 'o', locales: [{ lang: 'fr', title }], associations: { routes, users: [] } });

// a store as another tab of the app has it: its own, on the same IndexedDB
const otherTab = async () => {
  setActivePinia(createPinia());
  const queue = useOutingQueueStore();
  await queue.refresh();
  return queue;
};

describe('the outing drafts of the device', () => {
  beforeEach(async () => {
    await clear();
    setActivePinia(createPinia());
    create.mockReset();
    user.isLogged = true;
    user.id = 42;
  });

  it('keeps the outings of a user to them, on a device shared with others', async () => {
    const queue = useOutingQueueStore();
    const mine = await queue.add(outing('La mienne'));

    // someone else signs in on the same device: neither listed, nor opened by its address, nor published
    user.id = 7;
    setActivePinia(createPinia());
    const theirs = useOutingQueueStore();
    await theirs.refresh();
    expect(theirs.pending).toEqual([]);
    expect(await theirs.get(mine.id)).toBeNull();
    await theirs.publish();
    expect(create).not.toHaveBeenCalled();

    // signed out: nobody's; back again: hers
    user.id = null;
    setActivePinia(createPinia());
    const nobody = useOutingQueueStore();
    await nobody.refresh();
    expect(nobody.pending).toEqual([]);
    user.id = 42;
    setActivePinia(createPinia());
    const back = useOutingQueueStore();
    await back.refresh();
    expect(back.pending.map((item) => item.title)).toEqual(['La mienne']);
  });

  it('keeps an outing to the author given, though the session went meanwhile', async () => {
    // the API refused the session while saving: the user is signed out when the outing is kept
    user.id = null;
    const item = await useOutingQueueStore().add(outing('Après le 401'), { owner: 42 });
    expect(item.owner).toBe(42);

    // signed in again: theirs
    user.id = 42;
    setActivePinia(createPinia());
    const back = useOutingQueueStore();
    await back.refresh();
    expect(back.pending.map((entry) => entry.title)).toEqual(['Après le 401']);
  });

  it('publishes the ready ones when asked, with their author', async () => {
    const queue = useOutingQueueStore();
    await queue.add(outing('Dent du Requin'));
    await queue.add(outing('Sans itinéraire', []), { routeNote: 'face sud' });
    expect(queue.pending).toHaveLength(2);
    expect(queue.ready).toHaveLength(1);

    create.mockResolvedValue({ data: { document_id: 99 } });
    await queue.publish();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].associations.users).toEqual([{ document_id: 42 }]);
    // the one without a route waits
    expect(queue.pending.map((item) => item.title)).toEqual(['Sans itinéraire']);

    await queue.attachRoute(queue.pending[0].id, { document_id: 5 });
    expect(queue.ready).toHaveLength(1);
    expect(queue.pending[0].payload.associations?.routes).toEqual([{ document_id: 5 }]);
  });

  it('freezes a refused outing with the reason, and one sent without an answer', async () => {
    const queue = useOutingQueueStore();
    await queue.add(outing('Refusée'));
    create.mockRejectedValueOnce({
      response: { status: 400, data: { errors: [{ name: 'date_start', description: 'Required' }] } },
    });
    await queue.publish();
    expect(queue.pending[0]).toMatchObject({
      conflict: true,
      freezeReason: 'invalid',
      lastError: '400 — date_start: Required',
    });

    await queue.retry(queue.pending[0].id);
    create.mockRejectedValueOnce({ code: 'ECONNABORTED', message: 'timeout' });
    await queue.publish();
    expect(queue.pending[0]).toMatchObject({ conflict: true, ambiguous: true });
  });

  it('freezes an outing sent without an answer from the first time, and does not send it again', async () => {
    const queue = useOutingQueueStore();
    await queue.add(outing('Sans réponse'));
    create.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    await queue.publish();
    expect(queue.pending[0]).toMatchObject({
      conflict: true,
      freezeReason: 'unanswered',
      ambiguous: true,
      attempts: 1,
    });
    expect(queue.ready).toEqual([]);

    await queue.publish();
    expect(create).toHaveBeenCalledOnce();
  });

  it('sends nothing without a network: the outings stay ready, not frozen for nothing', async () => {
    const queue = useOutingQueueStore();
    await queue.add(outing('Au refuge'));
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await queue.publish();
    offline.mockRestore();
    expect(create).not.toHaveBeenCalled();
    expect(queue.ready).toHaveLength(1);
  });

  it('keeps to be checked an outing the form sent without an answer', async () => {
    const queue = useOutingQueueStore();
    const sent = await queue.add(outing('Formulaire sans réponse'), { owner: 42, unanswered: true });
    expect(sent).toMatchObject({ conflict: true, freezeReason: 'unanswered', ambiguous: true });

    const draft = await queue.add(outing('Brouillon'));
    await queue.edit(draft.id, outing('Brouillon envoyé'), { unanswered: true });
    expect(queue.pending.find((item) => item.id === draft.id)).toMatchObject({ freezeReason: 'unanswered' });
    expect(queue.ready).toEqual([]);
  });

  it('publishes an outing once, though two tabs send it at the same time', async () => {
    const first = useOutingQueueStore();
    await first.add(outing('Deux onglets'));
    const second = await otherTab();
    let answer: (response: unknown) => void = () => {};
    create.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    const sending = [first.publish(), second.publish()];
    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    answer({ data: { document_id: 9 } });
    await Promise.all(sending);

    expect(create).toHaveBeenCalledOnce();
    expect(await listPending()).toEqual([]);
  });

  it('does not send again an outing another tab published meanwhile', async () => {
    const first = useOutingQueueStore();
    await first.add(outing('Déjà publiée'));
    // loaded before the first tab published it: its list still shows the outing
    const second = await otherTab();
    create.mockResolvedValue({ data: { document_id: 9 } });

    await first.publish();
    await second.publish();

    expect(create).toHaveBeenCalledOnce();
  });

  it('puts to be checked an outing whose tab went in the middle of its send', async () => {
    const item = (await useOutingQueueStore().add(outing('Onglet fermé'))) as object;
    // marked as sending, without its tab: closed before the answer came
    await writePending([{ ...item, sending: true } as never]);

    const queue = await otherTab();

    expect(queue.pending[0]).toMatchObject({
      sending: false,
      conflict: true,
      freezeReason: 'unanswered',
      ambiguous: true,
    });
    await queue.publish();
    expect(create).not.toHaveBeenCalled();
  });

  it('publishes nothing without a signed in user, and says when a draft is gone', async () => {
    const queue = useOutingQueueStore();
    const item = await queue.add(outing('Brouillon'));
    user.isLogged = false;
    await queue.publish();
    expect(create).not.toHaveBeenCalled();

    expect(await queue.edit(item.id, outing('Brouillon modifié'))).toBe(true);
    expect((await queue.get(item.id))?.title).toBe('Brouillon modifié');
    await queue.remove(item.id);
    expect(await queue.edit(item.id, outing('Trop tard'))).toBe(false);
  });

  it('keeps an incomplete draft out of the publication until it is completed', async () => {
    const queue = useOutingQueueStore();
    const partial = await queue.add(outing('', []), { missing: ['title', 'routes'] });
    expect(partial.title).toBe('Untitled outing');
    expect(queue.ready).toEqual([]);
    await queue.publish();
    expect(create).not.toHaveBeenCalled();

    // its route linked from the drafts page: only the title left
    await queue.attachRoute(partial.id, { document_id: 5 });
    expect(queue.pending[0]!.missing).toEqual(['title']);
    expect(queue.ready).toEqual([]);

    // completed in the form: ready
    await queue.edit(partial.id, outing('Pic de Pièle de Mil'), { missing: [] });
    expect(queue.ready.map((item) => item.title)).toEqual(['Pic de Pièle de Mil']);
  });

  it('publishes the drafts kept before they could be incomplete, which the form had checked', async () => {
    await writePending([
      {
        id: 'old',
        queuedAt: 1,
        owner: 42,
        payload: {
          type: 'o',
          locales: [{ lang: 'fr', title: 'Ancienne' }],
          associations: { routes: [{ document_id: 1 }] },
        },
        title: 'Ancienne',
        attempts: 0,
        lastError: null,
        needsRouteAssoc: false,
        routeNote: '',
        conflict: false,
        freezeReason: null,
        ambiguous: false,
      },
    ]);
    const queue = useOutingQueueStore();
    await queue.refresh();
    expect(queue.ready.map((item) => item.id)).toEqual(['old']);
  });

  it('counts the drafts of everyone on the device, for a signed out page to mention them', async () => {
    await useOutingQueueStore().add(outing('La mienne'));
    user.id = null;
    user.isLogged = false;
    setActivePinia(createPinia());
    const signedOut = useOutingQueueStore();
    await signedOut.refresh();
    expect(signedOut.pending).toEqual([]);
    expect(signedOut.onDevice).toBe(1);
  });

  describe('a draft published from its form', () => {
    it('is sent once, under its lock, then removed', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Depuis le formulaire'));
      const create = vi.fn(async () => 99);

      expect(await queue.publishFromForm(item.id, create)).toEqual({ documentId: 99, removed: true });
      expect(create).toHaveBeenCalledOnce();
      expect(queue.pending).toEqual([]);
    });

    it('sends nothing when another tab published or removed it meanwhile', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Déjà publiée'));
      const other = await otherTab();
      await other.remove(item.id);
      const create = vi.fn(async () => 99);

      expect(await queue.publishFromForm(item.id, create)).toBe('gone');
      expect(create).not.toHaveBeenCalled();
    });

    it('waits for the drafts page sending it in another tab, then sends nothing again', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Deux onglets'));
      const other = await otherTab();
      let answer!: (value: unknown) => void;
      create.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      const fromPage = other.publish();
      await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());

      const fromForm = vi.fn(async () => 100);
      const formResult = queue.publishFromForm(item.id, fromForm);
      answer({ data: { document_id: 99 } });
      await fromPage;

      expect(await formResult).toBe('gone');
      expect(fromForm).not.toHaveBeenCalled();
    });

    it("is the user's decision: a draft refused, or kept without a route, is sent", async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Sans itinéraire'), { routeNote: 'face nord' });
      create.mockRejectedValueOnce({ response: { status: 400 } });
      await queue.publish();
      expect(queue.pending[0]).toMatchObject({ freezeReason: null, needsRouteAssoc: true });

      expect(await queue.publishFromForm(item.id, async () => 99)).toEqual({ documentId: 99, removed: true });
    });

    it('is not sent again after a send without an answer: the user checks first', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Sans réponse'), { unanswered: true });
      const fromForm = vi.fn(async () => 99);

      expect(await queue.publishFromForm(item.id, fromForm)).toBe('unanswered');
      expect(fromForm).not.toHaveBeenCalled();
      expect(queue.pending).toHaveLength(1);
    });

    it('freezes a send without an answer before another send waiting for the lock can repeat it', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Réseau perdu'));
      const other = await otherTab();
      let fail!: (error: unknown) => void;
      const fromForm = queue.publishFromForm(item.id, () => new Promise<number>((_, reject) => (fail = reject)));
      await vi.waitFor(() => expect(fail).toBeDefined());

      // the drafts page of another tab publishes meanwhile: it waits for the lock
      const fromPage = other.publish();
      fail({ code: 'ERR_NETWORK', message: 'Network Error' });
      await expect(fromForm).rejects.toMatchObject({ code: 'ERR_NETWORK' });
      await fromPage;

      expect(create).not.toHaveBeenCalled();
      await queue.refresh();
      expect(queue.pending[0]).toMatchObject({ freezeReason: 'unanswered', ambiguous: true, sending: false });
    });

    it('is freed for another try when the creation fails', async () => {
      const queue = useOutingQueueStore();
      const item = await queue.add(outing('Refusée'));

      await expect(
        queue.publishFromForm(item.id, async () => {
          throw new Error('400');
        })
      ).rejects.toThrow('400');
      expect(queue.pending[0]).toMatchObject({ id: item.id, sending: false });
    });
  });

  it('does not send a draft another tab saved incomplete since the list was read', async () => {
    const queue = useOutingQueueStore();
    const item = await queue.add(outing('Complète'));
    expect(queue.ready).toHaveLength(1);
    const other = await otherTab();
    await other.edit(item.id, outing(''), { missing: ['title'] });

    await queue.publish();
    expect(create).not.toHaveBeenCalled();
  });
});
