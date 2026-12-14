import { describe, expect, it } from 'vitest';

import { buildListingQuery } from './itinevert-landing';
import { findLevel } from './itinevert-levels';
import { toSearchQuery } from './itinevert-search';

describe('the query of the routes listing of the landing page', () => {
  const search = toSearchQuery({ origin: 'stop_area:1', date: '2026-12-19' }, { lon: 5.71464, lat: 45.19143 });

  it('has the search with its address rounded', () => {
    expect(search).toEqual({ itv: 'stop_area:1,2026-12-19', itvp: '5.715,45.191' });
  });

  it('has no address when there is none', () => {
    expect(toSearchQuery({ origin: 'stop_area:1', date: '2026-12-19' })).toEqual({ itv: 'stop_area:1,2026-12-19' });
  });

  it('adds the filters of the level to the search', () => {
    expect(buildListingQuery(search, findLevel('intermediate'))).toEqual({
      act: 'hiking',
      hrat: 'T1,T3',
      hdif: '0,1200',
      itv: 'stop_area:1,2026-12-19',
      itvp: '5.715,45.191',
    });
  });

  it('is the search alone without a level', () => {
    expect(buildListingQuery(search)).toEqual(search);
  });
});
