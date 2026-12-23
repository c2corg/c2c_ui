import { describe, expect, it } from 'vitest';

import { nextSaturday } from './hub-search';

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
