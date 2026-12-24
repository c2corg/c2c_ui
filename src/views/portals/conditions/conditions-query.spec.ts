// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { queryFromState, sortedBy, stateFromQuery } from './conditions-query';

describe('the query of the conditions', () => {
  const defaults = {
    text: '',
    country: '',
    maxDanger: null,
    minSnow: null,
    maxKm: null,
    window: 3,
    altitude: 2000,
    sort: 'name',
    direction: 'asc',
    grouped: true,
  };

  it('is empty for the defaults', () => {
    expect(stateFromQuery({})).toEqual(defaults);
    expect(queryFromState(stateFromQuery({}))).toEqual({});
  });
  it('keeps the whole view', () => {
    const query = {
      q: 'vercors',
      c: 'FR',
      danger: '3',
      snow: '20',
      km: '100',
      days: '7',
      alt: '2500',
      sort: '-snow',
      group: '0',
    };
    const state = stateFromQuery(query);
    expect(state).toMatchObject({ sort: 'snow', direction: 'desc', grouped: false, window: 7, altitude: 2500 });
    expect(queryFromState(state)).toEqual(query);
  });
  it('ignores what is wrong', () => {
    const query = {
      c: 'france',
      danger: '6',
      snow: '-1',
      km: 'x',
      days: '8',
      alt: '1234',
      sort: 'score',
      q: ['a', 'b'],
    };
    expect(stateFromQuery(query)).toEqual(defaults);
  });
  it('sorts by ascending name for a wrong key, even a descending one', () => {
    expect(stateFromQuery({ sort: '-score' })).toEqual(defaults);
  });
  it('takes the altitude of the link over the remembered one', () => {
    expect(stateFromQuery({}, 2500).altitude).toBe(2500);
    expect(stateFromQuery({ alt: '1500' }, 2500).altitude).toBe(1500);
    // written once chosen, even the default one: the browser of someone else may remember another
    expect(queryFromState(stateFromQuery({}, 2500), true)).toEqual({ alt: '2500' });
    expect(queryFromState(stateFromQuery({ alt: '2000' }), true)).toEqual({ alt: '2000' });
  });
  it('sorts a column in its first direction, then the other one', () => {
    const state = stateFromQuery({});
    expect(sortedBy(state, 'snow')).toMatchObject({ sort: 'snow', direction: 'desc' });
    expect(sortedBy(sortedBy(state, 'snow'), 'snow').direction).toBe('asc');
    expect(sortedBy(state, 'name').direction).toBe('desc');
    expect(sortedBy(state, 'distance')).toMatchObject({ direction: 'asc' });
  });
});
