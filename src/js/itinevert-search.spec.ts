import { describe, expect, it, vi } from 'vitest';

import {
  errorId,
  fitsDuration,
  formatDuration,
  formatKilometers,
  formatMinutes,
  getCheck,
  getReachable,
  maxSearchDate,
  parsePositionValue,
  parseQueryValue,
  todayInFrance,
  toPositionValue,
  toQueryValue,
  type RouteAccess,
} from './itinevert-search';

import { HttpClient } from '@/js/apis/http';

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
  it('writes a distance in kilometers', () => {
    expect(formatKilometers(2130)).toBe('2.1 km');
    expect(formatKilometers(420)).toBe('0.4 km');
    expect(formatKilometers(15400)).toBe('15 km');
  });

  it('writes and reads the search of the url', () => {
    const search = { origin: 'stop_area:SNC:StopArea:OCE87747006', date: '2026-12-05' };
    expect(toQueryValue(search)).toBe('stop_area:SNC:StopArea:OCE87747006,2026-12-05');
    expect(parseQueryValue(toQueryValue(search))).toEqual(search);
  });

  it('writes and reads a one-way search', () => {
    const search = { origin: 'stop_area:1', date: '2026-12-05', oneWay: true };
    expect(toQueryValue(search)).toBe('stop_area:1,2026-12-05,oneway');
    expect(parseQueryValue(toQueryValue(search))).toEqual(search);
    expect(parseQueryValue('stop_area:1,2026-12-05,return')).toBeNull();
    expect(parseQueryValue('stop_area:1,2026-12-05,oneway,oneway')).toBeNull();
  });

  it('ignores an invalid search', () => {
    expect(parseQueryValue(undefined)).toBeNull();
    expect(parseQueryValue(['stop_area:1,2026-12-05'])).toBeNull();
    expect(parseQueryValue('admin:fr:38185,2026-12-05')).toBeNull();
    expect(parseQueryValue('stop_area:1,05/12/2026')).toBeNull();
    expect(parseQueryValue('stop_area:1')).toBeNull();
  });

  it('rounds the address of the search to 3 decimals (about 100 m) in the url', () => {
    expect(toPositionValue({ lon: 5.714639, lat: 45.191412 })).toBe('5.715,45.191');
    expect(toPositionValue({ lon: -0.0004, lat: 45.5 })).toBe('-0.000,45.500');
    expect(parsePositionValue('5.715,45.191')).toEqual({ lon: 5.715, lat: 45.191 });
  });

  it('ignores an invalid position', () => {
    expect(parsePositionValue(undefined)).toBeNull();
    expect(parsePositionValue(['5.7,45.1'])).toBeNull();
    expect(parsePositionValue('5.7')).toBeNull();
    expect(parsePositionValue('a,b')).toBeNull();
    expect(parsePositionValue('181,45')).toBeNull();
    expect(parsePositionValue('5,91')).toBeNull();
  });

  it('sends the address, the date and the waypoints to the check', async () => {
    const get = vi.spyOn(HttpClient.prototype, 'get').mockResolvedValue({ data: {} } as never);
    await getCheck('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, 3);
    expect(get).toHaveBeenCalledWith('/itinevert/check', {
      params: { lon: 5.715, lat: 45.191, date: '2026-12-05', waypoint: 2, return_waypoint: 3 },
    });
    get.mockRestore();
  });

  it('asks the outbound alone for a one-way trip', async () => {
    const get = vi.spyOn(HttpClient.prototype, 'get').mockResolvedValue({ data: {} } as never);
    await getCheck('2026-12-05', { lon: 5.715, lat: 45.191 }, 2, null);
    expect(get).toHaveBeenCalledWith('/itinevert/check', {
      params: { lon: 5.715, lat: 45.191, date: '2026-12-05', waypoint: 2, one_way: true },
    });
    await getReachable({ origin: 'stop_area:1', date: '2026-12-05', oneWay: true });
    expect(get).toHaveBeenLastCalledWith('/itinevert/reachable', {
      params: { origin: 'stop_area:1', date: '2026-12-05', one_way: true },
    });
    await getReachable({ origin: 'stop_area:1', date: '2026-12-05' });
    expect(get).toHaveBeenLastCalledWith('/itinevert/reachable', {
      params: { origin: 'stop_area:1', date: '2026-12-05' },
    });
    get.mockRestore();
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
    // a one-way trip: no time on site
    expect(fitsDuration({ ...access(0, 240), departure: null, time_on_site: null })).toBeNull();
  });

  it('gives the day in France', () => {
    // 23:30 UTC is already the next day in Paris
    expect(todayInFrance(new Date('2026-12-04T23:30:00Z'))).toBe('2026-12-05');
  });

  it('gives the last day of a search', () => {
    expect(maxSearchDate('2026-12-02', 90)).toBe('2027-03-02');
    // across a year end and a leap day
    expect(maxSearchDate('2027-12-31', 1)).toBe('2028-01-01');
    expect(maxSearchDate('2028-02-28', 1)).toBe('2028-02-29');
    // the default is the setting of the build
    expect(maxSearchDate('2026-12-02')).toBe(maxSearchDate('2026-12-02', 90));
  });

  it('reads the id of an error of the API', () => {
    const error = { response: { data: { errors: [{ description: 'date_out_of_range' }] } } };
    expect(errorId(error)).toBe('date_out_of_range');
    expect(errorId(new Error('network'))).toBeNull();
    // a server without Itinévert (not deployed yet)
    expect(errorId({ response: { status: 404, data: 'Not Found' } })).toBe('itinevert_unavailable');
  });
});
