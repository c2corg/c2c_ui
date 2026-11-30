import { describe, expect, it } from 'vitest';

import { apparentAltitude, dayPath, moonPosition, startOfDay, sunPosition } from './sun-position';

const DEG = 180 / Math.PI;
// Chamonix
const [LON, LAT] = [6.87, 45.83];

// the highest position of the sun in the UTC day of `iso`, every minute
function noon(iso: string, lon: number, lat: number) {
  const start = new Date(`${iso}T00:00:00Z`).getTime();
  let best = { date: new Date(start), azimuth: 0, altitude: -Infinity };
  for (let minute = 0; minute < 24 * 60; minute++) {
    const date = new Date(start + minute * 60_000);
    const position = sunPosition(date, lon, lat);
    if (position.altitude > best.altitude) best = { date, ...position };
  }
  return best;
}

describe('sun position', () => {
  it('is at 90 - latitude + declination at noon, in the south', () => {
    // the declination at the solstices: ±23.44°
    const summer = noon('2026-06-21', LON, LAT);
    expect(summer.altitude * DEG).toBeCloseTo(90 - LAT + 23.44, 1);
    expect(summer.azimuth * DEG).toBeCloseTo(180, 0);
    const winter = noon('2026-12-21', LON, LAT);
    expect(winter.altitude * DEG).toBeCloseTo(90 - LAT - 23.44, 1);
  });

  it('is at the zenith of the equator at noon on the equinox', () => {
    expect(noon('2026-03-20', 0, 0).altitude * DEG).toBeGreaterThan(89.5);
  });

  it('crosses the meridian at the solar noon: 12:00 UTC minus the longitude, plus the equation of time', () => {
    // 21 June: the equation of time is about -1.7 min, 6.87° east is 27.5 min earlier
    const expected = Date.UTC(2026, 5, 21, 12, 0) + (1.7 - 27.5) * 60_000;
    expect(Math.abs(noon('2026-06-21', LON, LAT).date.getTime() - expected)).toBeLessThan(90_000);
  });

  it('rises in the east on the equinox', () => {
    const start = Date.UTC(2026, 2, 20, 4);
    let previous = sunPosition(new Date(start), LON, LAT);
    for (let minute = 1; minute < 6 * 60; minute++) {
      const position = sunPosition(new Date(start + minute * 60_000), LON, LAT);
      if (previous.altitude <= 0 && position.altitude > 0) {
        expect(position.azimuth * DEG).toBeGreaterThan(88);
        expect(position.azimuth * DEG).toBeLessThan(92);
        return;
      }
      previous = position;
    }
    throw new Error('no sunrise');
  });
});

describe('refraction', () => {
  it('raises the sun on the horizon by about half a degree, barely when high', () => {
    expect(apparentAltitude(0) * DEG).toBeCloseTo(0.575, 2);
    expect((apparentAltitude(45 / DEG) - 45 / DEG) * DEG).toBeLessThan(0.02);
  });
});

describe('moon position', () => {
  it('is opposite the sun at the full moon', () => {
    // the full moon of 25 January 2024, 17:54 UTC
    const date = new Date(Date.UTC(2024, 0, 25, 17, 54));
    const [sun, moon] = [sunPosition(date, LON, LAT), moonPosition(date, LON, LAT)];
    const cosine =
      Math.sin(sun.altitude) * Math.sin(moon.altitude) +
      Math.cos(sun.altitude) * Math.cos(moon.altitude) * Math.cos(sun.azimuth - moon.azimuth);
    expect(Math.acos(cosine) * DEG).toBeGreaterThan(172);
  });
});

describe('day path', () => {
  it('goes from the local midnight to the next one', () => {
    const path = dayPath('sun', new Date(2026, 5, 21, 15, 30), LON, LAT, 10);
    expect(path[0].date).toEqual(startOfDay(new Date(2026, 5, 21)));
    expect(path[path.length - 1].date).toEqual(new Date(2026, 5, 22));
    expect(path).toHaveLength(24 * 6 + 1);
  });
});
