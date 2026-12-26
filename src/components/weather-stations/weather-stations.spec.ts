// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  compassPoint,
  formatDay,
  formatSnowDepth,
  formatTemperature,
  formatTime,
  formatWindSpeed,
  isStale,
} from './weather-stations';

const now = Date.parse('2026-12-24T06:00:00Z');

describe('the values of a weather station', () => {
  it('shows times as in France, winter and summer, with the year of another year', () => {
    expect(formatTime('2026-12-21T20:00:00Z', 'en-GB', now)).toBe('21 Dec, 21:00');
    expect(formatTime('2026-07-21T20:00:00Z', 'en-GB', now)).toBe('21 Jul, 22:00');
    expect(formatTime('2025-03-02T08:00:00Z', 'en-GB', now)).toBe('2 Mar 2025, 09:00');
    expect(formatDay(Date.parse('2026-12-21T23:00:00Z'), 'en-GB', true)).toBe('22');
  });

  it('takes the codes of the languages of the UI', () => {
    expect(() => formatTime('2026-12-21T20:00:00Z', 'zh_CN', now)).not.toThrow();
    expect(() => formatTime('2026-12-21T20:00:00Z', null, now)).not.toThrow();
  });

  it('rounds the values, without "-0", and gives the wind in km/h', () => {
    expect(formatSnowDepth(52.4, 'en')).toBe('52\u00a0cm');
    expect(formatTemperature(-8.84, 'en')).toBe('-8.8\u00a0°C');
    expect(formatTemperature(-0.04, 'en')).toBe('0\u00a0°C');
    expect(formatTemperature(-1.25, 'fr')).toBe('-1,2\u00a0°C');
    expect(formatWindSpeed(5, 'en')).toBe('18\u00a0km/h');
  });

  it('names the direction of the wind by the eight points of the compass', () => {
    expect([0, 22, 23, 90, 225, 337, 338, 360].map(compassPoint)).toEqual([0, 0, 1, 2, 5, 7, 0, 0]);
  });

  const automatic = (provider: string) => ({ provider, kind: 'automatic' });
  const manual = (provider: string) => ({ provider, kind: 'manual' });

  it('holds a value older than a day and a half for old', () => {
    for (const provider of ['arpa_piemonte', 'slf', 'meteoswiss', 'geosphere']) {
      expect(isStale('2026-12-22T18:00:00Z', automatic(provider), now)).toBe(false);
      expect(isStale('2026-12-22T17:00:00Z', automatic(provider), now)).toBe(true);
    }
  });

  it('waits 54 hours for the daily files of Météo-France and the stations read by an observer', () => {
    for (const station of [automatic('meteofrance'), manual('slf'), manual('meteoswiss'), manual('meteotrentino')]) {
      expect(isStale('2026-12-22T17:00:00Z', station, now)).toBe(false);
      expect(isStale('2026-12-22T00:00:00Z', station, now)).toBe(false);
      expect(isStale('2026-12-21T23:00:00Z', station, now)).toBe(true);
    }
  });
});
