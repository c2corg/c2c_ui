import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isFavouriteHub, MAX_RECENT_HUBS, rememberHub, toggleFavouriteHub, useRecentHubs } from './recent-hubs';

import { getPreferences } from '@/js/vue-plugins/local-storage';

const grenoble = { id: 'stop_area:1', name: 'Grenoble', lon: 5.7146, lat: 45.1914, insee: '38185' };
const voiron = { id: 'stop_area:2', name: 'Voiron', lon: 5.5916, lat: 45.3642, insee: '38563' };

describe('recent hubs', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('keeps the hubs searched from, the last first, once each', () => {
    const { recent } = useRecentHubs();
    rememberHub(grenoble);
    rememberHub(voiron);
    rememberHub({ ...grenoble, lines: 12 } as typeof grenoble);

    expect(recent.value).toEqual([grenoble, voiron]);
  });

  it('keeps a few hubs only', () => {
    const { recent } = useRecentHubs();
    for (let i = 0; i < MAX_RECENT_HUBS + 2; i++) {
      rememberHub({ ...grenoble, id: `stop_area:${i}` });
    }

    expect(recent.value).toHaveLength(MAX_RECENT_HUBS);
    expect(recent.value[0].id).toBe(`stop_area:${MAX_RECENT_HUBS + 1}`);
  });

  it('adds a hub to the favourites and removes it', () => {
    const { favourites } = useRecentHubs();
    expect(toggleFavouriteHub(voiron)).toBe(true);
    expect(isFavouriteHub(voiron.id)).toBe(true);
    expect(favourites.value).toEqual([voiron]);

    expect(toggleFavouriteHub(voiron)).toBe(false);
    expect(favourites.value).toEqual([]);
  });

  it('ignores what is not a hub', () => {
    getPreferences('hubs').set('recent', [grenoble, { id: 'stop_area:3', name: 'no town' }, 'x']);

    expect(useRecentHubs().recent.value).toEqual([grenoble]);
  });

  it('does not fail when the browser storage is full', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(() => rememberHub(grenoble)).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
  });
});
