// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { bearing, distance, lineCoordinates } from './geometry';

describe('lineCoordinates', () => {
  it('gives the line of a LineString, the lines of a MultiLineString, none for another geometry', () => {
    const line = [
      [6, 45],
      [6.1, 45.1],
    ];

    expect(lineCoordinates({ type: 'LineString', coordinates: line })).toEqual([line]);
    expect(lineCoordinates({ type: 'MultiLineString', coordinates: [line, line] })).toEqual([line, line]);
    expect(lineCoordinates({ type: 'Point', coordinates: [6, 45] })).toEqual([]);
    expect(lineCoordinates(null)).toEqual([]);
  });
});

describe('distance', () => {
  it('measures metres on the ground between two longitude, latitude positions', () => {
    // a degree of latitude: 111.2 km
    expect(distance([6, 45], [6, 46])).toBeCloseTo(111195, 0);
    expect(distance([6, 45, 1000], [6, 45, 2000])).toBe(0);
  });
});

describe('bearing', () => {
  it('is 0 to the north, 90 to the east, 180 to the south and 270 to the west', () => {
    expect(bearing([6, 45], [6, 46])).toBeCloseTo(0, 6);
    expect(bearing([6, 0], [7, 0])).toBeCloseTo(90, 6);
    expect(bearing([6, 45], [6, 44])).toBeCloseTo(180, 6);
    expect(bearing([6, 0], [5, 0])).toBeCloseTo(270, 6);
  });

  it('stays under 360 and follows the great circle', () => {
    expect(bearing([6, 45], [5.9999, 46])).toBeLessThan(360);
    expect(bearing([6, 45], [5.9999, 46])).toBeGreaterThan(359);
    // to the north east, a bit more than 45 degrees away at this latitude is not expected: the same distance in both
    expect(bearing([6, 45], [6.1, 45.1])).toBeGreaterThan(0);
    expect(bearing([6, 45], [6.1, 45.1])).toBeLessThan(90);
  });
});
