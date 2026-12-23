// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { editGeometryToRoute, routeBounds, routeLinesOf, routeToEditGeometry } from './route-edit';

describe('routeToEditGeometry', () => {
  it('gives the positions of the editor, with NaN for the elevation unknown (0) and the time', () => {
    const { point, lines } = routeToEditGeometry([
      [
        [6, 45, 1200],
        [6.1, 45.1, 0],
      ],
    ]);
    expect(point).toBeNull();
    expect(lines[0][0]).toEqual([6, 45, 1200, NaN]);
    expect(lines[0][1]).toEqual([6.1, 45.1, NaN, NaN]);
  });
});

describe('editGeometryToRoute', () => {
  it('gives lines of 2 positions or more, with 0 where the elevation is unknown', () => {
    expect(
      editGeometryToRoute({
        point: null,
        lines: [
          [
            [6, 45, 1200, 1700000000],
            [6.1, 45.1, NaN, NaN],
          ],
          [[7, 46, 1, NaN]],
        ],
      })
    ).toEqual([
      [
        [6, 45, 1200],
        [6.1, 45.1, 0],
      ],
    ]);
  });
  it('gives back the route it was given', () => {
    const route = [
      [
        [6, 45, 1200],
        [6.1, 45.1, 0],
      ],
    ];
    expect(editGeometryToRoute(routeToEditGeometry(route))).toEqual(route);
  });
});

describe('routeLinesOf', () => {
  it('reads a line or the lines of a multiline, without the chunks of a single position', () => {
    expect(
      routeLinesOf({
        type: 'LineString',
        coordinates: [
          [1, 2],
          [3, 4, 5],
        ],
      })
    ).toEqual([
      [
        [1, 2, 0],
        [3, 4, 5],
      ],
    ]);
    expect(
      routeLinesOf({
        type: 'MultiLineString',
        coordinates: [
          [[1, 2]],
          [
            [1, 2],
            [3, 4],
          ],
        ],
      })
    ).toHaveLength(1);
    expect(routeLinesOf({ type: 'Point', coordinates: [1, 2] })).toEqual([]);
    expect(routeLinesOf(null)).toEqual([]);
  });
});

describe('routeBounds', () => {
  it('gives west, south, east, north, or null without a route', () => {
    expect(
      routeBounds([
        [
          [6, 45, 0],
          [7, 44, 0],
        ],
        [[5, 46, 0]],
      ])
    ).toEqual([5, 44, 7, 46]);
    expect(routeBounds([])).toBeNull();
    expect(routeBounds([[]])).toBeNull();
  });
  it('does not overflow the arguments of a function on a very long track', () => {
    const line = Array.from({ length: 300000 }, (_, i) => [i / 1000, 45 + (i % 7), 0]);
    expect(routeBounds([line])).toEqual([0, 45, 299.999, 51]);
  });
});
