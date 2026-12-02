import { describe, expect, it } from 'vitest';

import {
  errorId,
  fitsDuration,
  formatDuration,
  formatMinutes,
  parseQueryValue,
  todayInFrance,
  toQueryValue,
  type RouteAccess,
} from './itinevert-search';

const access = (time_on_site: number, duration: number | null): RouteAccess => ({
  id: 1,
  arrival: 500,
  departure: 500 + time_on_site,
  arrival_waypoint_id: 2,
  departure_waypoint_id: 2,
  time_on_site,
  duration,
});

describe('itinevert search', () => {
  it('writes and reads the search of the url', () => {
    const search = { origin: 'stop_area:SNC:StopArea:OCE87747006', date: '2026-12-05' };
    expect(toQueryValue(search)).toBe('stop_area:SNC:StopArea:OCE87747006,2026-12-05');
    expect(parseQueryValue(toQueryValue(search))).toEqual(search);
  });

  it('ignores an invalid search', () => {
    expect(parseQueryValue(undefined)).toBeNull();
    expect(parseQueryValue(['stop_area:1,2026-12-05'])).toBeNull();
    expect(parseQueryValue('admin:fr:38185,2026-12-05')).toBeNull();
    expect(parseQueryValue('stop_area:1,05/12/2026')).toBeNull();
    expect(parseQueryValue('stop_area:1')).toBeNull();
  });

  it('formats the times and the durations', () => {
    expect(formatMinutes(8 * 60 + 5)).toBe('08:05');
    expect(formatMinutes(1440 + 30)).toBe('+1 00:30');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(7 * 60 + 8)).toBe('7 h 08');
  });

  it('compares the time on site with the duration of the route', () => {
    expect(fitsDuration(access(300, 240))).toBe(true);
    expect(fitsDuration(access(200, 240))).toBe(false);
    expect(fitsDuration(access(200, null))).toBeNull();
  });

  it('gives the day in France', () => {
    // 23:30 UTC is already the next day in Paris
    expect(todayInFrance(new Date('2026-12-04T23:30:00Z'))).toBe('2026-12-05');
  });

  it('reads the id of an error of the API', () => {
    const error = { response: { data: { errors: [{ description: 'date_out_of_range' }] } } };
    expect(errorId(error)).toBe('date_out_of_range');
    expect(errorId(new Error('network'))).toBeNull();
  });
});
