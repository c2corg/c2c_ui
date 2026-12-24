// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { formatDay } from './calendar-date';

describe('formatDay', () => {
  it('shows a day alone as that day, west of Greenwich too', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(formatDay('2026-11-28', 'en-US')).toBe('Nov 28, 2026');
      expect(formatDay('2026-11-28', 'en-US', { day: 'numeric', month: 'short' })).toBe('Nov 28');
    } finally {
      process.env.TZ = tz;
    }
  });

  it('shows a moment in the local time zone', () => {
    expect(formatDay(Date.UTC(2026, 10, 28, 12), 'en-US')).toBe('Nov 28, 2026');
  });
});
