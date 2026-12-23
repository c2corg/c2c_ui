// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fromLonLat } from '@/js/geo/projection';
import { dayAfter, dayIn, formatTimeOfDay, ownWallClock, timeZoneOf, trackTimeZone } from '@/js/time-zone';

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

describe('days of a place', () => {
  // 03:00 in Nepal, 22:15 the day before in UTC
  const start = new Date('2026-04-09T21:15:00Z');

  it('gives the day in the time zone', () => {
    expect(dayIn(start, 'Asia/Kathmandu')).toBe('2026-04-10');
    expect(dayIn(start, 'UTC')).toBe('2026-04-09');
    expect(dayIn(start, 'Not/A_Zone')).toBe(dayIn(start));
  });

  it('gives the day of a tracker activity in the offset of its date, else in the time zone', () => {
    expect(dayAfter('2026-01-01T23:30:00-05:00', 0, 'Europe/Paris')).toBe('2026-01-01');
    expect(dayAfter('2026-01-01T23:30:00-05:00', 7200, 'Europe/Paris')).toBe('2026-01-02');
    expect(dayAfter('2026-04-10T03:00:00+0545', 0)).toBe('2026-04-10');
    // a date in UTC (Decathlon): the time zone of the track
    expect(dayAfter('2026-04-09T21:15:00Z', 0, 'Asia/Kathmandu')).toBe('2026-04-10');
  });

  it('keeps the time a tracker activity was written with', () => {
    expect(ownWallClock('2026-10-31T13:47:32+01:00')).toBe('2026-10-31T13:47:32');
    expect(ownWallClock('2026-10-31T12:47:32Z')).toBe('2026-10-31T12:47:32Z');
  });

  it('reads the time zone of the start of a track', async () => {
    const [x, y] = fromLonLat([86.92, 27.99]);
    const track = (type: string, coordinates: unknown) => JSON.stringify({ type, coordinates });
    expect(await trackTimeZone(track('LineString', [[x, y, 5000, 1]]))).toBe('Asia/Kathmandu');
    expect(await trackTimeZone(track('MultiLineString', [[[x, y, 5000, 1]]]))).toBe('Asia/Kathmandu');
    expect(await trackTimeZone(null)).toBeNull();
  });
});
