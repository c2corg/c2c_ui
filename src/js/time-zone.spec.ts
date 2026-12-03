import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fromLonLat } from '@/js/geo/projection';
import { formatTimeOfDay, timeZoneOf } from '@/js/time-zone';

const point = (longitude: number, latitude: number) =>
  JSON.stringify({ type: 'Point', coordinates: fromLonLat([longitude, latitude]) });

describe('timeZoneOf', () => {
  it('reads the time zone of the point', async () => {
    expect(await timeZoneOf(point(20.9, 69.6))).toBe('Europe/Oslo');
    expect(await timeZoneOf(point(-72, 46.5))).toBe('America/Toronto');
    expect(await timeZoneOf(point(86.92, 27.99))).toBe('Asia/Kathmandu');
  });

  it('is unknown without a point', async () => {
    expect(await timeZoneOf(null)).toBeNull();
    expect(await timeZoneOf('not json')).toBeNull();
    expect(await timeZoneOf(JSON.stringify({ type: 'Point', coordinates: [] }))).toBeNull();
  });

  it('is unknown when its data cannot be loaded (offline)', async () => {
    vi.resetModules();
    vi.doMock('@photostructure/tz-lookup', () => {
      throw new Error('Failed to fetch dynamically imported module');
    });
    const { timeZoneOf: offlineTimeZoneOf } = await import('@/js/time-zone');
    expect(await offlineTimeZoneOf(point(-72, 46.5))).toBeNull();
    vi.doUnmock('@photostructure/tz-lookup');
  });
});

describe('formatTimeOfDay', () => {
  // the reader is in France
  let timezone: string | undefined;
  beforeAll(() => {
    timezone = process.env.TZ;
    process.env.TZ = 'Europe/Paris';
  });
  afterAll(() => {
    if (timezone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = timezone;
    }
  });

  // 2026-03-11 13:00 UTC: winter time in Europe, already summer time in North America
  const date = new Date('2026-03-11T13:00:00Z');

  it('gives the time of the place with its offset, when it is not the local one', () => {
    expect(formatTimeOfDay(date, 'fr', 'America/Toronto')).toBe('09:00 UTC−4');
    expect(formatTimeOfDay(date, 'en', 'Asia/Kathmandu')).toBe('18:45 GMT+5:45');
  });

  it('gives the local time alone in a time zone with the local offset at that date', () => {
    expect(formatTimeOfDay(date, 'fr', 'Europe/Oslo')).toBe('14:00');
    // in summer too
    expect(formatTimeOfDay(new Date('2026-07-11T08:00:00Z'), 'fr', 'Europe/Zurich')).toBe('10:00');
  });

  it('gives the local time without a known time zone', () => {
    expect(formatTimeOfDay(date, 'fr')).toBe('14:00');
    expect(formatTimeOfDay(date, 'fr', 'Not/A_Zone')).toBe('14:00');
  });
});
