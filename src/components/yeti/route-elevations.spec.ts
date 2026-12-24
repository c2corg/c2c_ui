// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { fixRouteElevations } from './route-elevations';

describe('fixRouteElevations', () => {
  it('fills the elevations from the terrain model, the route staying in degrees', async () => {
    const sample = vi.fn(async (points: [number, number][]) => points.map((_, i) => 1000 + i * 10));

    const { lines, filled } = await fixRouteElevations(
      [
        [
          [6, 45, 0],
          [6.1, 45.1, 0],
        ],
      ],
      sample
    );

    expect(filled).toBe(true);
    // the model is asked in degrees
    expect(sample.mock.calls[0][0][1][0]).toBeCloseTo(6.1);
    expect(lines[0][0]).toEqual([expect.closeTo(6), expect.closeTo(45), 1000]);
    expect(lines[0][1]).toEqual([expect.closeTo(6.1), expect.closeTo(45.1), 1010]);
  });
  it('throws when the model has no elevation for the route', async () => {
    await expect(
      fixRouteElevations(
        [
          [
            [6, 45, 0],
            [6.1, 45.1, 0],
          ],
        ],
        async (points) => points.map(() => NaN)
      )
    ).rejects.toThrow();
  });
  it('keeps unsampled elevations and does not report a full fill on partial coverage', async () => {
    const unsampled = [
      [7, 46, 0],
      [7.1, 46.1, 0],
    ];
    const { lines, filled } = await fixRouteElevations(
      [
        [
          [6, 45, 0],
          [6.1, 45.1, 0],
        ],
        unsampled,
      ],
      async () => [1000, 1200, NaN, NaN]
    );
    expect(lines[0].map((position) => position[2])).toEqual([1000, 1200]);
    expect(lines[1]).toEqual(unsampled);
    expect(filled).toBe(false);
  });
});
