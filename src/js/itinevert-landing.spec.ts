import { describe, expect, it } from 'vitest';

import { buildListingQuery, ITINEVERT_PARTNERS } from './itinevert-landing';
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

describe('the partners of the landing page', () => {
  it('has the partners of the mockup, each with a logo', () => {
    expect(ITINEVERT_PARTNERS.map((partner) => partner.name)).toEqual([
      'Fondation Petzl',
      'FFCAM',
      'Mountain Wilderness France',
      'Protect Our Winters France',
      'Alpes-là',
    ]);
    expect(ITINEVERT_PARTNERS.every((partner) => partner.logo)).toBe(true);
  });
});
