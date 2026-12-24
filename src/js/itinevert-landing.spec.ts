import { describe, expect, it } from 'vitest';

import { buildListingQuery, drawAtRandom, drawDiverse, outingDays } from './itinevert-landing';
import { toSearchQuery } from './itinevert-search';

describe('the query of the routes listing of the landing page', () => {
  const search = toSearchQuery({ origin: 'stop_area:1', date: '2026-12-19' }, { lon: 5.71464, lat: 45.19143 });

  it('has the search with its address rounded', () => {
    expect(search).toEqual({ itv: 'stop_area:1,2026-12-19', itvp: '5.715,45.191' });
  });

  it('has no address when there is none', () => {
    expect(toSearchQuery({ origin: 'stop_area:1', date: '2026-12-19' })).toEqual({ itv: 'stop_area:1,2026-12-19' });
  });

  it('adds the activity and the filters of the level to the search', () => {
    expect(buildListingQuery(search, 'regular', 'hiking')).toEqual({
      act: 'hiking',
      hrat: 'T1,T3',
      hdif: '0,1200',
      itv: 'stop_area:1,2026-12-19',
      itvp: '5.715,45.191',
    });
  });

  it('has the activity alone when the user chooses the filters', () => {
    expect(buildListingQuery(search, 'custom', 'snowshoeing')).toEqual({ act: 'snowshoeing', ...search });
  });
});

describe('the number of days of an outing', () => {
  it('counts the first and the last day', () => {
    expect(outingDays({ date_start: '2026-12-05', date_end: '2026-12-05' })).toBe(1);
    expect(outingDays({ date_start: '2026-10-28', date_end: '2026-11-01' })).toBe(5);
    // over the change of time
    expect(outingDays({ date_start: '2026-10-24', date_end: '2026-10-26' })).toBe(3);
  });

  it('is one day without its dates', () => {
    expect(outingDays({ date_start: '2026-12-05' })).toBe(1);
    expect(outingDays({})).toBe(1);
  });
});

describe('drawAtRandom', () => {
  it('draws a few different items', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const drawn = drawAtRandom(items, 3);

    expect(drawn).toHaveLength(3);
    expect(new Set(drawn).size).toBe(3);
    expect(drawn.every((item) => items.includes(item))).toBe(true);
  });

  it('draws all the items when there are few', () => {
    expect(drawAtRandom([1, 2], 6).sort()).toEqual([1, 2]);
  });

  it('leaves the list as it is', () => {
    const items = [1, 2, 3];
    drawAtRandom(items, 2, () => 0);

    expect(items).toEqual([1, 2, 3]);
  });
});

describe('drawDiverse', () => {
  it('draws every activity before a second of one', () => {
    const items = [
      ...Array.from({ length: 8 }, (_, i) => ({ id: i, activities: ['hiking'] })),
      { id: 10, activities: ['skitouring', 'hiking'] },
      { id: 11, activities: ['rock_climbing'] },
    ];
    const drawn = drawDiverse(items, 4);

    expect(drawn).toHaveLength(4);
    expect(drawn.map((item) => item.id)).toEqual(expect.arrayContaining([10, 11]));
  });

  it('draws all the items when there are fewer than asked', () => {
    expect(drawDiverse([{ activities: ['hiking'] }, { activities: null }], 5)).toHaveLength(2);
  });
});
