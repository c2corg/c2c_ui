// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { hasWinterActivity } from './winter-activities';

describe('hasWinterActivity', () => {
  it('is true with one activity of winter among others, false without', () => {
    for (const activity of ['skitouring', 'snowshoeing', 'snow_ice_mixed', 'ice_climbing']) {
      expect(hasWinterActivity(['hiking', activity])).toBe(true);
    }
    expect(hasWinterActivity(['hiking', 'rock_climbing'])).toBe(false);
    expect(hasWinterActivity(['', 'ski'])).toBe(false);
    expect(hasWinterActivity([])).toBe(false);
    expect(hasWinterActivity(undefined)).toBe(false);
    expect(hasWinterActivity(null)).toBe(false);
  });
});
