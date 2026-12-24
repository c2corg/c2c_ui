import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  forgetPlace,
  isFavourite,
  MAX_RECENT_PLACES,
  rememberPlace,
  toggleFavourite,
  updatePlace,
  useRecentPlaces,
} from './recent-places';

const grenoble = { label: 'Grenoble', lon: 5.72452, lat: 45.18756 };
const voiron = { label: 'Voiron', lon: 5.5916, lat: 45.3642 };

describe('recent places', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('keeps the places chosen, the last first, once each', () => {
    const { recent } = useRecentPlaces();
    rememberPlace(grenoble);
    rememberPlace(voiron);
    // the same address chosen again (a few meters away)
    rememberPlace({ ...grenoble, lon: 5.72454 });

    expect(recent.value.map((place) => place.label)).toEqual(['Grenoble', 'Voiron']);
    // rounded to about 10 m
    expect(recent.value[0]).toMatchObject({ lon: 5.7245, lat: 45.1876 });
  });

  it('keeps a few places only', () => {
    const { recent } = useRecentPlaces();
    for (let i = 0; i < MAX_RECENT_PLACES + 2; i++) {
      rememberPlace({ label: `place ${i}`, lon: i, lat: 45 });
    }

    expect(recent.value).toHaveLength(MAX_RECENT_PLACES);
    expect(recent.value[0].label).toBe(`place ${MAX_RECENT_PLACES + 1}`);
  });

  it('keeps what the search learnt of a place when it is chosen again', () => {
    const { recent } = useRecentPlaces();
    rememberPlace(grenoble);
    updatePlace(grenoble, { insee: '38185', hub: 'stop_area:1', hubName: 'Grenoble' });
    rememberPlace(voiron);
    rememberPlace(grenoble);

    expect(recent.value[0]).toMatchObject({ insee: '38185', hub: 'stop_area:1' });
  });

  it('changes nothing for a place not kept', () => {
    const { recent, favourites } = useRecentPlaces();
    updatePlace(grenoble, { insee: '38185' });

    expect(recent.value).toEqual([]);
    expect(favourites.value).toEqual([]);
  });

  it('adds a place to the favourites and removes it', () => {
    const { favourites } = useRecentPlaces();
    rememberPlace(grenoble);
    updatePlace(grenoble, { hub: 'stop_area:1' });

    expect(toggleFavourite(grenoble)).toBe(true);
    expect(isFavourite(grenoble)).toBe(true);
    // with what is known of it
    expect(favourites.value[0]).toMatchObject({ label: 'Grenoble', hub: 'stop_area:1' });

    expect(toggleFavourite(grenoble)).toBe(false);
    expect(isFavourite(grenoble)).toBe(false);
  });

  it('updates a favourite as the recent place', () => {
    const { favourites } = useRecentPlaces();
    toggleFavourite(grenoble);
    updatePlace(grenoble, { hub: 'stop_area:2' });

    expect(favourites.value[0].hub).toBe('stop_area:2');
  });

  it('forgets a recent place', () => {
    const { recent } = useRecentPlaces();
    rememberPlace(grenoble);
    rememberPlace(voiron);
    forgetPlace(grenoble);

    expect(recent.value.map((place) => place.label)).toEqual(['Voiron']);
  });

  it('ignores what is no list of places', () => {
    window.localStorage.setItem('places.preferences', JSON.stringify({ recent: 'x', favourites: [{ label: 1 }] }));
    const { recent, favourites } = useRecentPlaces();

    expect(recent.value).toEqual([]);
    expect(favourites.value).toEqual([]);
  });

  it('does not fail when the browser storage is full', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(() => rememberPlace(grenoble)).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
  });
});
