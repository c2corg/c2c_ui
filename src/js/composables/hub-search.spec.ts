import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';

const getHubs = vi.fn();

vi.mock('@/js/itinevert-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/itinevert-search')>()),
  getHubs: (...args: unknown[]) => getHubs(...args),
}));

const { nextSaturday, useHubSearch } = await import('./hub-search');

describe('nextSaturday', () => {
  it('is the day itself on a saturday', () => {
    expect(nextSaturday('2026-12-19')).toBe('2026-12-19');
  });

  it('is the coming saturday on the other days', () => {
    expect(nextSaturday('2026-12-14')).toBe('2026-12-19');
    expect(nextSaturday('2026-12-20')).toBe('2026-12-26');
  });

  it('goes over the end of the year', () => {
    expect(nextSaturday('2026-12-28')).toBe('2027-01-02');
  });
});

describe('useHubSearch', () => {
  const grenoble = { id: 'stop_area:1', name: 'Grenoble', lon: 5.7, lat: 45.1, lines: 3, modes: {}, cached: true };
  const voiron = { id: 'stop_area:2', name: 'Voiron', lon: 5.6, lat: 45.3, lines: 2, modes: {}, cached: true };
  const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => (resolve = res));
    return { promise, resolve };
  };

  const setup = () => {
    let search!: ReturnType<typeof useHubSearch>;
    mount(
      defineComponent({
        setup() {
          search = useHubSearch('2026-12-19');
          return () => null;
        },
      }),
      { global: { config: { globalProperties: { $gettext: (text: string) => text } as never } } }
    );
    return search;
  };

  beforeEach(() => {
    window.localStorage.clear();
    getHubs.mockReset();
  });

  it('ignores the hubs of a town chosen before the last one', async () => {
    const first = deferred<{ data: object }>();
    getHubs.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ data: { insee: '38563', hubs: [voiron] } });
    const search = setup();
    search.selectTown({ geometry: { coordinates: [5.7, 45.1] } });
    search.selectTown({ geometry: { coordinates: [5.6, 45.3] } });
    await flushPromises();
    first.resolve({ data: { insee: '38185', hubs: [grenoble] } });
    await flushPromises();

    expect(search.insee.value).toBe('38563');
    expect(search.hubs.value).toEqual([voiron]);
    expect(search.origin.value).toBe('stop_area:2');
    expect(search.hubsLoading.value).toBe(false);
  });

  it('ignores the hubs answered once the town is cleared', async () => {
    const first = deferred<{ data: object }>();
    getHubs.mockReturnValueOnce(first.promise);
    const search = setup();
    search.selectTown({ geometry: { coordinates: [5.7, 45.1] } });
    search.selectTown('');
    first.resolve({ data: { insee: '38185', hubs: [grenoble] } });
    await flushPromises();

    expect(search.hubs.value).toEqual([]);
    expect(search.insee.value).toBeNull();
    expect(search.hubsLoading.value).toBe(false);
  });

  it('keeps the hubs when the place cannot be saved in the browser', async () => {
    getHubs.mockResolvedValue({ data: { insee: '38185', hubs: [grenoble] } });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const search = setup();
    search.selectTown({ geometry: { coordinates: [5.7, 45.1] } });
    await flushPromises();
    setItem.mockRestore();

    expect(search.hubs.value).toEqual([grenoble]);
    expect(search.errorMessage.value).toBeNull();
  });
});
