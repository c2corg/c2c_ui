import { describe, expect, it } from 'vitest';

import { findLevel, ITINEVERT_LEVELS, levelToQuery } from './itinevert-levels';

describe('the levels of the landing page', () => {
  it('has the four levels, from the easiest to the most dangerous', () => {
    expect(ITINEVERT_LEVELS.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'confirmed', 'expert']);
  });

  it('turns a level into the filters of the routes listing', () => {
    expect(levelToQuery(findLevel('beginner')!)).toEqual({ act: 'hiking', hrat: 'T1,T2', hdif: '0,600' });
    expect(levelToQuery(findLevel('intermediate')!)).toEqual({ act: 'hiking', hrat: 'T1,T3', hdif: '0,1200' });
  });

  it('lifts the limit of height difference of the intermediate level for the confirmed one', () => {
    const query = levelToQuery(findLevel('confirmed')!);
    expect(query.hdif).toBeUndefined();
    expect(query.hrat).toBe('T1,T4');
  });

  it('puts no limit of difficulty on the expert level', () => {
    const query = levelToQuery(findLevel('expert')!);
    expect(Object.keys(query)).toEqual(['act']);
    expect(query.act.split(',')).toContain('mountain_climbing');
  });

  it('finds no level for an unknown id', () => {
    expect(findLevel('unknown')).toBeUndefined();
    expect(findLevel(null)).toBeUndefined();
  });
});
