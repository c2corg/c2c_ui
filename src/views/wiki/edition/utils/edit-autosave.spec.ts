// The autosave of the edit forms: when a copy is written, offered back, restored, discarded, dropped once saved
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';

import { AUTOSAVE_DELAY, useEditAutosave } from './edit-autosave';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import type { Autosave } from '@/pwa/edit-autosave';

// the copies of the device, in memory
const stored = vi.hoisted(() => new Map<string, Autosave>());
vi.mock('@/pwa/edit-autosave', () => ({
  readAutosave: async (key: string) => stored.get(key) ?? null,
  writeAutosave: async (key: string, value: Autosave) => void stored.set(key, structuredClone(value)),
  clearAutosave: async (key: string) => void stored.delete(key),
  pruneAutosaves: async () => {},
}));

const KEY = 'autosave:7:route:12:fr';

const route = (): C2cDocument => ({
  document_id: 12,
  type: 'r',
  version: 4,
  locales: [{ lang: 'fr', version: 9, title: 'Arête', description: 'Avant' }],
  associations: {},
});

let edition: ReturnType<typeof useEditAutosave>;
let mounted: { unmount: () => void } | null = null;
const data = ref<C2cDocument | null>(null);
const key = ref<string | null>(KEY);
// the views told of a copy restored: given its description, to check it is restored first
const restored = vi.fn();

async function mountForm() {
  const Form = {
    setup() {
      edition = useEditAutosave(
        computed(() => data.value),
        () => key.value,
        () => restored(data.value?.locales?.[0]?.description)
      );
      return () => h('textarea');
    },
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/form', component: Form },
      { path: '/elsewhere', component: { render: () => null } },
    ],
  });
  await router.push('/form');
  const wrapper = mount({ render: () => h(RouterView) }, { global: { plugins: [router] }, attachTo: document.body });
  mounted = wrapper;
  await flushPromises();
  return { wrapper, router };
}

// the document loaded, as the form gets it, once the view has set it up
async function load(doc: C2cDocument) {
  data.value = doc;
  await flushPromises();
}

const description = () => data.value!.locales![0]!.description;

describe('useEditAutosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stored.clear();
    data.value = null;
    key.value = KEY;
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = null;
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('keeps a copy a moment after the last change, and none of a form left unchanged', async () => {
    await mountForm();
    await load(route());
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 2);
    expect(stored.size).toBe(0);

    data.value!.locales![0]!.description = 'Après';
    await nextTick();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY - 100);
    expect(stored.size).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(stored.get(KEY)).toMatchObject({ version: 4, document: { locales: [{ description: 'Après' }] } });
  });

  it('forgets the copy of a change undone', async () => {
    await mountForm();
    await load(route());
    data.value!.locales![0]!.description = 'Après';
    await nextTick();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(stored.has(KEY)).toBe(true);

    data.value!.locales![0]!.description = 'Avant';
    await nextTick();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(stored.has(KEY)).toBe(false);
  });

  it('writes at once when the form is left, without waiting for the delay', async () => {
    const { router } = await mountForm();
    await load(route());
    data.value!.locales![0]!.description = 'Tapé juste avant de partir';
    await nextTick();

    await router.push('/elsewhere');
    await flushPromises();

    expect(stored.get(KEY)?.document.locales![0]!.description).toBe('Tapé juste avant de partir');
  });

  it('writes each document under its own key when the form goes from one to another', async () => {
    await mountForm();
    await load(route());
    data.value!.locales![0]!.description = 'Changement de A';
    await nextTick();

    // another route in the same form, before the write of the first one
    key.value = 'autosave:7:route:13:fr';
    await load({ ...route(), document_id: 13, locales: [{ lang: 'fr', version: 1, title: 'B', description: 'B' }] });
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 2);

    expect(stored.get(KEY)?.document.locales![0]!.description).toBe('Changement de A');
    expect(stored.has('autosave:7:route:13:fr')).toBe(false);
  });

  it('offers a copy kept, restores it on the versions of the document as loaded, or discards it', async () => {
    stored.set(KEY, {
      savedAt: 1000,
      version: 4,
      document: { ...route(), version: 4, locales: [{ lang: 'fr', version: 9, title: 'Arête', description: 'Gardé' }] },
    });
    await mountForm();
    await load({
      ...route(),
      version: 5,
      locales: [{ lang: 'fr', version: 10, title: 'Arête', description: 'Avant' }],
    });

    expect(edition.offer.value).toEqual({ savedAt: 1000, changedSince: true });
    expect(description()).toBe('Avant');

    expect(restored).not.toHaveBeenCalled();
    edition.restore();
    expect(edition.offer.value).toBeNull();
    expect(description()).toBe('Gardé');
    // told once the copy is put back
    expect(restored).toHaveBeenCalledExactlyOnceWith('Gardé');
    // saved on top of the document as it is now: the API takes these versions
    expect(data.value!.version).toBe(5);
    expect(data.value!.locales![0]!.version).toBe(10);

    await edition.discard();
    expect(stored.has(KEY)).toBe(false);
  });

  it('offers nothing when the copy is the document as loaded, and says nothing changed since when it did not', async () => {
    stored.set(KEY, { savedAt: 1000, version: 4, document: route() });
    await mountForm();
    await load(route());
    expect(edition.offer.value).toBeNull();

    stored.set(KEY, { savedAt: 1000, version: 4, document: { ...route(), title_prefix: 'x' } });
    await load(route());
    expect(edition.offer.value).toEqual({ savedAt: 1000, changedSince: false });
  });

  it('keeps a copy offered when the form is left untouched', async () => {
    stored.set(KEY, { savedAt: 1000, version: 4, document: { ...route(), title_prefix: 'x' } });
    const { router } = await mountForm();
    await load(route());

    await router.push('/elsewhere');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 2);

    expect(stored.has(KEY)).toBe(true);
  });

  it('drops the copy once saved, a change waiting included', async () => {
    const { router } = await mountForm();
    await load(route());
    data.value!.locales![0]!.description = 'Après';
    await nextTick();

    edition.done();
    await router.push('/elsewhere');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 2);

    expect(stored.size).toBe(0);
  });

  it('keeps nothing without a key (signed out)', async () => {
    key.value = null;
    await mountForm();
    await load(route());
    data.value!.locales![0]!.description = 'Après';
    await nextTick();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 2);

    expect(stored.size).toBe(0);
  });
});
