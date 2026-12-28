import { describe, expect, it } from 'vitest';

import { hasWideMap } from './wide-map-activities';

describe('hasWideMap', () => {
  it('widens the map of the activities other than climbing and alpinism', () => {
    for (const activity of ['skitouring', 'hiking', 'snowshoeing', 'mountain_biking', 'paragliding']) {
      expect(hasWideMap([activity])).toBe(true);
    }
  });

  it('keeps it when one of the activities is climbing or alpinism', () => {
    for (const activity of ['rock_climbing', 'ice_climbing', 'mountain_climbing', 'snow_ice_mixed']) {
      expect(hasWideMap([activity])).toBe(false);
      expect(hasWideMap(['skitouring', activity])).toBe(false);
    }
  });

  it('keeps it without an activity', () => {
    expect(hasWideMap(undefined)).toBe(false);
    expect(hasWideMap([])).toBe(false);
    expect(hasWideMap([null])).toBe(false);
  });
});
