// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  availableFormats,
  boxesOf,
  fromLv95,
  fromUtm,
  nearSwitzerland,
  parseAngle,
  parseBox,
  readBoxes,
  splitAngle,
  toLv95,
  toUtm,
  utmZone,
} from './coordinate-formats';

const number = (value: number, decimals: number) => value.toFixed(decimals);

describe('angles', () => {
  it('splits an angle into degrees, minutes and seconds, or decimal minutes', () => {
    expect(splitAngle(45.182778, 'lat', true)).toEqual({ degrees: 45, minutes: 10, seconds: 58, hemisphere: 'N' });
    expect(splitAngle(45.182778, 'lat', false)).toEqual({ degrees: 45, minutes: 10.967, hemisphere: 'N' });
    expect(splitAngle(-70.010864, 'lon', true)).toEqual({ degrees: 70, minutes: 0, seconds: 39.1, hemisphere: 'W' });
  });

  it('carries 60" to the minutes and 60\' to the degrees', () => {
    expect(splitAngle(45.99999, 'lat', true)).toEqual({ degrees: 46, minutes: 0, seconds: 0, hemisphere: 'N' });
    expect(splitAngle(5.9999999, 'lon', false)).toEqual({ degrees: 6, minutes: 0, hemisphere: 'E' });
  });

  it.each([
    [`45°10'58"N`, 'lat', 45 + 10 / 60 + 58 / 3600],
    ['45 10 58 N', 'lat', 45 + 10 / 60 + 58 / 3600],
    [`N 45°10.967'`, 'lat', 45 + 10.967 / 60],
    [`45°10,967'S`, 'lat', -(45 + 10.967 / 60)],
    ['-45.18', 'lat', -45.18],
    [`70°00'39"W`, 'lon', -(70 + 39 / 3600)],
    [`7°44'56"E`, 'lon', 7 + 44 / 60 + 56 / 3600],
    ['.5°N', 'lat', 0.5],
    // a unit puts the number in its place: no minutes here
    [`45°30"N`, 'lat', 45 + 30 / 3600],
    [`45°10′58″N`, 'lat', 45 + 10 / 60 + 58 / 3600],
    [`45°10'58''N`, 'lat', 45 + 10 / 60 + 58 / 3600],
  ] as const)('reads %s pasted in one piece', (text, axis, value) => {
    expect(parseAngle(text, axis)).toBeCloseTo(value, 9);
  });

  it.each([
    [`70°00'39"O`, 'lon'], // ouest in French, Ost (east) in German
    [`45°10'N`, 'lon'], // a latitude
    [`45°61'N`, 'lat'],
    ['91', 'lat'],
    [`45.5°10'N`, 'lat'],
    ['N', 'lat'],
    [`45"10'N`, 'lat'], // seconds before minutes
    ['45 -10 N', 'lat'],
    ['4N5', 'lat'], // the hemisphere between the parts
    [`N 45°10' S`, 'lat'],
    ['45 10 58 12 N', 'lat'],
    [`45°10'58"N 6°E`, 'lat'],
  ] as const)('refuses %s as a %s', (text, axis) => {
    expect(parseAngle(text, axis)).toBeNull();
  });
});

describe('UTM', () => {
  it('takes the zone of the point, with the exceptions of Norway and Svalbard', () => {
    expect(utmZone(5.68, 45.18)).toBe(31);
    expect(utmZone(7.75, 46.02)).toBe(32);
    expect(utmZone(5, 60)).toBe(32);
    expect(utmZone(10, 78)).toBe(33);
    expect(utmZone(180, 0)).toBe(60);
  });

  it('gives the known coordinates of reference points', () => {
    // on the equator at the west edge of zone 31, and on its central meridian at 45° N
    const equator = toUtm(0, 0)!;
    expect(equator.zone).toBe(31);
    expect(equator.band).toBe('N');
    expect(equator.easting).toBeCloseTo(166021.44, 1);
    expect(equator.northing).toBeCloseTo(0, 1);
    expect(toUtm(3, 45)!.northing).toBeCloseTo(4982950.4, 0);
    expect(toUtm(3, -45)!.northing).toBeCloseTo(10000000 - 4982950.4, 0);
  });

  it.each([
    [5.678611, 45.182778],
    [7.749117, 46.020713],
    [-70.010864, -32.653179],
    [174.78, -41.29],
    [5, 60],
    [15.6, 78.2],
  ])('converts %s, %s there and back to the centimetre', (lon, lat) => {
    const [backLon, backLat] = fromUtm(toUtm(lon, lat)!);
    expect(Math.abs(backLon - lon) * 111320 * Math.cos((lat * Math.PI) / 180)).toBeLessThan(0.01);
    expect(Math.abs(backLat - lat) * 111320).toBeLessThan(0.01);
  });

  it('has no UTM near the poles', () => {
    expect(toUtm(0, 85)).toBeNull();
    expect(toUtm(0, -81)).toBeNull();
    expect(availableFormats(0, 85)).not.toContain('utm');
  });
});

describe('LV95', () => {
  // the example of swisstopo's approximate formulas: 46°02'38.87" N, 8°43'49.79" E
  const lon = 8 + 43 / 60 + 49.79 / 3600;
  const lat = 46 + 2 / 60 + 38.87 / 3600;

  it('gives the easting and northing of swisstopo to the metre', () => {
    const [east, north] = toLv95(lon, lat);
    expect(Math.abs(east - 2700000)).toBeLessThan(1);
    expect(Math.abs(north - 1100000)).toBeLessThan(1);
  });

  it('gives back the longitude and latitude, to the metre', () => {
    const [backLon, backLat] = fromLv95(2700000, 1100000);
    expect(Math.abs(backLon - lon) * 77000).toBeLessThan(1);
    expect(Math.abs(backLat - lat) * 111000).toBeLessThan(1);
  });

  it.each([
    ['Bern', 7.4386, 46.9511, true],
    ['Vaduz', 9.5215, 47.141, true],
    ['the Matterhorn, on the border', 7.6586, 45.9764, true],
    ['Mont Dolent, on the border', 7.0461, 45.9225, true],
    ['Grenoble', 5.7245, 45.1885, false],
    ['Chamonix', 6.8694, 45.9237, false],
    ['Milan', 9.19, 45.4642, false],
    ['Lyon', 4.8357, 45.764, false],
  ])('is offered in %s: %s', (_place, lon, lat, offered) => {
    expect(nearSwitzerland(lon, lat)).toBe(offered);
    expect(availableFormats(lon, lat).includes('lv95')).toBe(offered);
  });
});

describe('the boxes of the form', () => {
  it('reads numbers typed with a comma or a dot, and the thousands separators', () => {
    expect(parseBox('45,5')).toBe(45.5);
    expect(parseBox(' 45.5 ')).toBe(45.5);
    expect(parseBox("2'600'000")).toBe(2600000);
    expect(parseBox('2 600 000')).toBe(2600000);
    expect(parseBox('45a')).toBeNull();
    expect(parseBox('')).toBeNull();
  });

  it.each(['decimal', 'dms', 'dm', 'utm', 'lv95'] as const)('gives back the point it shows in %s', (format) => {
    const [lon, lat] = [7.749117, 46.020713];
    const result = readBoxes(format, boxesOf(format, lon, lat, number));
    expect('point' in result).toBe(true);
    const [backLon, backLat] = (result as { point: number[] }).point;
    // the rounding of what is shown: 0.1" or 0.001', 1 m
    expect(Math.abs(backLon - lon) * 77000).toBeLessThan(2);
    expect(Math.abs(backLat - lat) * 111000).toBeLessThan(2);
  });

  it('takes an empty minutes or seconds box for 0', () => {
    const boxes = { ...boxesOf('dms', 6, 45, number), 'lat-minutes': '', 'lat-seconds': ' ' };
    expect(readBoxes('dms', boxes)).toEqual({ point: [6, 45] });
  });

  it('reads again the boxes of a point on a UTM band limit, or near the LV95 limit', () => {
    for (const [format, lon, lat] of [
      ['utm', 3, -72],
      ['utm', 3, 72],
      ['lv95', 8.95, 45.803051],
    ] as const) {
      const { point } = readBoxes(format, boxesOf(format, lon, lat, number)) as { point: [number, number] };
      expect(point[0]).toBeCloseTo(lon, 4);
      expect(point[1]).toBeCloseTo(lat, 4);
    }
  });

  it('gives a longitude from -180 to 180 for a UTM point beyond the antimeridian', () => {
    const { point } = readBoxes('utm', { zone: '60N', easting: '900000', northing: '0' }) as {
      point: [number, number];
    };
    expect(point[0]).toBeCloseTo(-179.41, 2);
    expect(readBoxes('decimal', boxesOf('decimal', ...point, number))).toHaveProperty('point');
  });

  it.each([
    ['dms', { 'lat-degrees': '91' }, 'degrees-lat', ['lat-degrees']],
    ['dms', { 'lon-degrees': '5.5' }, 'degrees-lon', ['lon-degrees']],
    ['dms', { 'lat-minutes': '61' }, 'minutes-whole', ['lat-minutes']],
    ['dms', { 'lat-minutes': '10.5' }, 'minutes-whole', ['lat-minutes']],
    ['dm', { 'lat-minutes': '60' }, 'minutes', ['lat-minutes']],
    ['dms', { 'lat-seconds': '60' }, 'seconds', ['lat-seconds']],
    ['dms', { 'lat-degrees': '90', 'lat-minutes': '1' }, 'angle-lat', ['lat-degrees', 'lat-minutes', 'lat-seconds']],
    ['decimal', { lon: '181' }, 'decimal-lon', ['lon']],
    ['decimal', { lat: '' }, 'decimal-lat', ['lat']],
    ['utm', { zone: '61T' }, 'utm-zone', ['zone']],
    ['utm', { zone: '31I' }, 'utm-zone', ['zone']],
    ['utm', { zone: '31Z' }, 'utm-zone', ['zone']],
    ['utm', { easting: '50000' }, 'utm-easting', ['easting']],
    ['utm', { northing: '10000001' }, 'utm-northing', ['northing']],
    // a northern northing in a southern band, a band too far north
    ['utm', { zone: '31C' }, 'utm-band', ['zone', 'northing']],
    ['utm', { zone: '31U' }, 'utm-band', ['zone', 'northing']],
    ['lv95', { east: '2400000' }, 'lv95-east', ['east']],
    ['lv95', { north: '1400000' }, 'lv95-north', ['north']],
    // in France, near Mulhouse
    ['lv95', { east: '2490000', north: '1290000' }, 'lv95-outside', ['east', 'north']],
  ] as const)('refuses in %s %o: %s', (format, typed, error, boxes) => {
    // Grenoble, then Zermatt for LV95
    const [lon, lat] = format === 'lv95' ? [7.749117, 46.020713] : [5.678611, 45.182778];
    expect(readBoxes(format, { ...boxesOf(format, lon, lat, number), ...typed })).toEqual({ error, boxes });
  });
});
