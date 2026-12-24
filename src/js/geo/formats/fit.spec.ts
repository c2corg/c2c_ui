// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readFit } from './fit';

const { extractGeometry } = vi.hoisted(() => ({ extractGeometry: vi.fn() }));
vi.mock('@c2corg/fit-parser-extract-geometry', () => ({ extractGeometry }));

describe('readFit', () => {
  beforeEach(() => extractGeometry.mockReset());

  it('gives the points of the track of the bytes, as one line', () => {
    const points = [
      [6, 45, 1000, 1700000000],
      [6.1, 45.1, 1100, 1700000060],
    ];
    extractGeometry.mockReturnValue(points);
    const bytes = new Uint8Array([14, 16, 1, 2]).buffer;

    expect(readFit(bytes)).toEqual([{ geometry: { type: 'LineString', coordinates: points } }]);
    expect(extractGeometry).toHaveBeenCalledWith(new Uint8Array(bytes));
  });
});
