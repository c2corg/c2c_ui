// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { routeIsOutOfExtent } from './route-extent';

const area = {
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [6, 45],
        [7, 45],
        [7, 46],
        [6, 46],
        [6, 45],
      ],
    ],
  },
};

describe('routeIsOutOfExtent', () => {
  it('is false for a route in the area, or without area to compare with', () => {
    const inside = [
      [
        [6.2, 45.2, 0],
        [6.8, 45.8, 0],
      ],
    ];
    expect(routeIsOutOfExtent(inside, [area])).toBe(false);
    expect(routeIsOutOfExtent(inside, [])).toBe(false);
  });
  it('is true when a point of the route is out of the area', () => {
    expect(
      routeIsOutOfExtent(
        [
          [
            [6.2, 45.2, 0],
            [8, 45.8, 0],
          ],
        ],
        [area]
      )
    ).toBe(true);
  });
});
