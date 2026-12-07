import { describe, expect, it } from 'vitest';

import { distance, lineCoordinates } from './geometry';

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
