// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { distance } from '../geometry';

import {
  linesFigures,
  spanFigures,
  addLine,
  deleteSpan,
  deleteVertices,
  densify,
  densifiedLength,
  type EditGeometry,
  insertVertex,
  MAX_DENSIFIED,
  type Line,
  linesGeometry,
  linesOf,
  mergeLines,
  moveVertex,
  nearestSegment,
  nearestVertex,
  normalizePosition,
  type Position,
  positionsWithoutElevation,
  removeLine,
  simplify,
  spanInRectangle,
  split,
  withElevations,
  withoutTimes,
} from './track-ops';

const geometry = (lines: Line[], extra: Partial<EditGeometry> = {}): EditGeometry => ({ point: null, lines, ...extra });
const line = (...lons: number[]): Line => lons.map((lon) => [lon, 45, 1000, NaN]);
// 1 pixel = 1 degree of longitude, 1 degree of latitude
const project = ([lon, lat]: [number, number]) => ({ x: lon, y: lat });

describe('normalizePosition', () => {
  it('reads XY', () => {
    expect(normalizePosition([6, 45])).toEqual([6, 45, NaN, NaN]);
  });

  it('reads XYZ', () => {
    expect(normalizePosition([6, 45, 1200])).toEqual([6, 45, 1200, NaN]);
  });

  it('reads a third value that big as a time (XYM)', () => {
    expect(normalizePosition([6, 45, 1.7e9])).toEqual([6, 45, NaN, 1.7e9]);
  });

  it('reads XYZM', () => {
    expect(normalizePosition([6, 45, 1200, 1.7e9])).toEqual([6, 45, 1200, 1.7e9]);
  });

  it('reads a time of 0 as none', () => {
    expect(normalizePosition([6, 45, 1200, 0])).toEqual([6, 45, 1200, NaN]);
  });
});

describe('linesOf and linesGeometry', () => {
  it('round trips a LineString', () => {
    const coordinates = [
      [6, 45, 1000],
      [6.1, 45.1, 1100],
    ];
    const { lines, polygons } = linesOf({ type: 'LineString', coordinates });

    expect(polygons).toBeUndefined();
    expect(lines).toEqual([
      [
        [6, 45, 1000, NaN],
        [6.1, 45.1, 1100, NaN],
      ],
    ]);
    expect(linesGeometry(geometry(lines))).toEqual({ type: 'LineString', coordinates });
  });

  it('round trips a MultiLineString', () => {
    const coordinates = [
      [
        [6, 45],
        [6.1, 45],
      ],
      [
        [7, 45],
        [7.1, 45],
      ],
    ];
    const { lines } = linesOf({ type: 'MultiLineString', coordinates });

    expect(lines).toHaveLength(2);
    expect(linesGeometry(geometry(lines))).toEqual({ type: 'MultiLineString', coordinates });
  });

  it('reads the rings of a Polygon without their closing position, and closes them back', () => {
    const ring = [
      [6, 45],
      [7, 45],
      [7, 46],
      [6, 45],
    ];
    const { lines, polygons } = linesOf({ type: 'Polygon', coordinates: [ring] });

    expect(lines[0]).toHaveLength(3);
    expect(polygons).toEqual([0]);
    expect(linesGeometry(geometry(lines, { polygons }))).toEqual({ type: 'Polygon', coordinates: [ring] });
  });

  it('round trips a MultiPolygon', () => {
    const ring = (lon: number) => [
      [lon, 45],
      [lon + 1, 45],
      [lon + 1, 46],
      [lon, 45],
    ];
    const coordinates = [[ring(6)], [ring(8), ring(8.1)]];
    const { lines, polygons } = linesOf({ type: 'MultiPolygon', coordinates });

    expect(lines).toHaveLength(3);
    expect(polygons).toEqual([0, 1, 1]);
    expect(linesGeometry(geometry(lines, { polygons }))).toEqual({ type: 'MultiPolygon', coordinates });
  });

  it('reads nothing from other geometries', () => {
    expect(linesOf(null)).toEqual({ lines: [] });
    expect(linesOf({ type: 'Point', coordinates: [6, 45] })).toEqual({ lines: [] });
  });

  it('leaves out a polygon whose exterior ring is no longer one, not promoting its hole', () => {
    const ring = (lon: number): Line => [
      [lon, 45, NaN, NaN],
      [lon + 1, 45, NaN, NaN],
      [lon + 1, 46, NaN, NaN],
    ];
    // the exterior ring of the first polygon has two positions left, its hole is still a ring
    const g = geometry([ring(6).slice(0, 2), ring(6.2), ring(8)], { polygons: [0, 0, 1] });

    const result = linesGeometry(g)!;

    expect(result.type).toBe('Polygon');
    expect((result.coordinates as number[][][])[0][0]).toEqual([8, 45]);
  });

  it('gives null for an area whose exterior rings are all gone, though a hole is left', () => {
    const ring = (lon: number): Line => [
      [lon, 45, NaN, NaN],
      [lon + 1, 45, NaN, NaN],
      [lon + 1, 46, NaN, NaN],
    ];

    expect(linesGeometry(geometry([ring(6).slice(0, 2), ring(6.2)], { polygons: [0, 0] }))).toBeNull();
  });

  it('gives null when there is nothing to save', () => {
    expect(linesGeometry(geometry([]))).toBeNull();
    expect(linesGeometry(geometry([line(6)]))).toBeNull();
    expect(linesGeometry(geometry([line(6, 7)], { polygons: [0] }))).toBeNull();
  });

  it('gives the same dimensions to all the positions', () => {
    const withElevation: Line = [
      [6, 45, 1000, NaN],
      [6.1, 45, 1100, NaN],
    ];
    const without: Line = [
      [7, 45, NaN, NaN],
      [7.1, 45, NaN, NaN],
    ];

    const result = linesGeometry(geometry([withElevation, without]));

    expect(result!.coordinates).toEqual([
      [
        [6, 45, 1000],
        [6.1, 45, 1100],
      ],
      [
        [7, 45, 0],
        [7.1, 45, 0],
      ],
    ]);
  });

  it('gives 2D positions to lines without any elevation nor time', () => {
    const result = linesGeometry(
      geometry([
        [
          [6, 45, NaN, NaN],
          [6.1, 45, NaN, NaN],
        ],
      ])
    );

    expect(result!.coordinates).toEqual([
      [6, 45],
      [6.1, 45],
    ]);
  });

  it('keeps the times when all the positions have one', () => {
    const timed: Line = [
      [6, 45, 1000, 100],
      [6.1, 45, 1100, 200],
    ];

    expect(linesGeometry(geometry([timed]))!.coordinates).toEqual([
      [6, 45, 1000, 100],
      [6.1, 45, 1100, 200],
    ]);
  });

  it('puts an elevation before a time, even unknown', () => {
    const timed: Line = [
      [6, 45, NaN, 100],
      [6.1, 45, NaN, 200],
    ];

    expect(linesGeometry(geometry([timed]))!.coordinates).toEqual([
      [6, 45, 0, 100],
      [6.1, 45, 0, 200],
    ]);
  });

  it('drops the times when a line lacks them', () => {
    const timed: Line = [
      [6, 45, 1000, 100],
      [6.1, 45, 1100, 200],
    ];
    const untimed: Line = [
      [7, 45, 1000, NaN],
      [7.1, 45, 1100, 200],
    ];

    const result = linesGeometry(geometry([timed, untimed]));

    expect((result!.coordinates as number[][][])[0][0]).toEqual([6, 45, 1000]);
  });

  it('drops the times with times: false', () => {
    const timed: Line = [
      [6, 45, 1000, 100],
      [6.1, 45, 1100, 200],
    ];

    expect(linesGeometry(geometry([timed]), { times: false })!.coordinates).toEqual([
      [6, 45, 1000],
      [6.1, 45, 1100],
    ]);
  });

  it('fills the unknown elevations, interpolated between the known ones and copied at the ends', () => {
    const l: Line = [
      [6, 45, NaN, NaN],
      [6.1, 45, 1000, NaN],
      [6.2, 45, NaN, NaN],
      [6.3, 45, 1100, NaN],
      [6.4, 45, NaN, NaN],
    ];

    const coordinates = linesGeometry(geometry([l]))!.coordinates as number[][];

    expect(coordinates.map((c) => c[2])).toEqual([1000, 1000, 1050, 1100, 1100]);
  });
});

describe('insertVertex', () => {
  it('interpolates the time between the neighbours, its elevation unknown', () => {
    const l: Line = [
      [6, 45, 1000, 100],
      [8, 45, 1000, 200],
    ];

    const result = insertVertex(geometry([l]), 0, 1, [7, 45]);

    expect(result.lines[0]).toHaveLength(3);
    expect(result.lines[0][1][0]).toBe(7);
    expect(result.lines[0][1][2]).toBeNaN();
    expect(result.lines[0][1][3]).toBe(150);
    expect(l).toHaveLength(2);
  });

  it('copies the time of its neighbour at the ends', () => {
    const l: Line = [
      [6, 45, 1000, 100],
      [8, 45, 1000, 200],
    ];

    expect(insertVertex(geometry([l]), 0, 2, [9, 45]).lines[0][2][3]).toBe(200);
    expect(insertVertex(geometry([l]), 0, 0, [5, 45]).lines[0][0][3]).toBe(100);
  });

  it('inserts in an empty line, without time', () => {
    const result = insertVertex(geometry([[]]), 0, 0, [6, 45]);

    expect(result.lines[0]).toEqual([[6, 45, NaN, NaN]]);
  });
});

describe('moveVertex', () => {
  it('moves the position, keeping its time and forgetting its elevation', () => {
    const g = geometry([
      [
        [6, 45, 1000, 100],
        [7, 45, 1100, 200],
      ],
    ]);

    const result = moveVertex(g, { line: 0, index: 1 }, [7.5, 45.5]);

    expect(result.lines[0][1]).toEqual([7.5, 45.5, NaN, 200]);
    expect(g.lines[0][1][0]).toBe(7);
  });
});

describe('deleteVertices', () => {
  it('removes the positions given', () => {
    const result = deleteVertices(geometry([line(6, 7, 8)]), [{ line: 0, index: 1 }]);

    expect(result.lines[0].map((p) => p[0])).toEqual([6, 8]);
  });

  it('removes a line left empty, with its polygon index', () => {
    const g = geometry([line(6, 7, 8), line(9), line(10, 11, 12)], { polygons: [0, 1, 2] });

    const result = deleteVertices(g, [{ line: 1, index: 0 }]);

    expect(result.lines).toHaveLength(2);
    expect(result.polygons).toEqual([0, 2]);
  });

  it('deletes a span', () => {
    const result = deleteSpan(geometry([line(6, 7, 8, 9)]), { line: 0, start: 1, end: 2 });

    expect(result.lines[0].map((p) => p[0])).toEqual([6, 9]);
  });
});

describe('lines', () => {
  it('adds an empty line, a new polygon for rings', () => {
    expect(addLine(geometry([line(6)])).lines).toEqual([line(6), []]);
    expect(addLine(geometry([line(6, 7, 8)], { polygons: [0] })).polygons).toEqual([0, 1]);
    expect(addLine(geometry([], { polygons: [] })).polygons).toEqual([0]);
  });

  it('removes a line', () => {
    const result = removeLine(geometry([line(6, 7), line(8, 9)], { polygons: [0, 1] }), 0);

    expect(result.lines).toEqual([line(8, 9)]);
    expect(result.polygons).toEqual([1]);
  });
});

describe('split', () => {
  const g = geometry([line(6, 7, 8, 9, 10)]);

  it('splits at a position, which ends the first part and starts the second', () => {
    const result = split(g, { line: 0, start: 2, end: 2 })!;

    expect(result.lines.map((l) => l.map((p) => p[0]))).toEqual([
      [6, 7, 8],
      [8, 9, 10],
    ]);
  });

  it('takes a span out as a line of its own', () => {
    const result = split(g, { line: 0, start: 1, end: 3 })!;

    expect(result.lines.map((l) => l.map((p) => p[0]))).toEqual([
      [6, 7],
      [7, 8, 9],
      [9, 10],
    ]);
  });

  it('gives no part before a span at the start', () => {
    const result = split(g, { line: 0, start: 0, end: 2 })!;

    expect(result.lines.map((l) => l.map((p) => p[0]))).toEqual([
      [6, 7, 8],
      [8, 9, 10],
    ]);
  });

  it('gives null at the ends, for the whole line and for rings', () => {
    expect(split(g, { line: 0, start: 0, end: 0 })).toBeNull();
    expect(split(g, { line: 0, start: 4, end: 4 })).toBeNull();
    expect(split(g, { line: 0, start: 0, end: 4 })).toBeNull();
    expect(split({ ...g, polygons: [0] }, { line: 0, start: 2, end: 2 })).toBeNull();
    expect(split(g, { line: 3, start: 1, end: 1 })).toBeNull();
  });
});

describe('mergeLines', () => {
  it('joins the lines in one', () => {
    const result = mergeLines(geometry([line(6, 7), line(8, 9)]))!;

    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].map((p) => p[0])).toEqual([6, 7, 8, 9]);
  });

  it('keeps an end shared by two lines once', () => {
    const result = mergeLines(geometry([line(6, 7), line(7, 8)]))!;

    expect(result.lines[0].map((p) => p[0])).toEqual([6, 7, 8]);
  });

  it('gives null with fewer than 2 lines, and for rings', () => {
    expect(mergeLines(geometry([line(6, 7)]))).toBeNull();
    expect(mergeLines(geometry([line(6, 7), []]))).toBeNull();
    expect(mergeLines(geometry([line(6, 7), line(8, 9)], { polygons: [0, 1] }))).toBeNull();
  });
});

describe('densify', () => {
  it('adds a position in the middle of each segment, interpolating the elevations and times', () => {
    const l: Line = [
      [6, 45, 1000, 0],
      [6.002, 45, 1100, 100],
      [6.004, 45, 1300, 200],
    ];
    const g = geometry([l]);

    const positions = densify(g, { line: 0, start: 0, end: 2 }).lines[0];

    expect(positions.map(([lon, , elevation, time]) => [+lon.toFixed(6), elevation, time])).toEqual([
      [6, 1000, 0],
      [6.001, 1050, 50],
      [6.002, 1100, 100],
      [6.003, 1200, 150],
      [6.004, 1300, 200],
    ]);
    expect(positions[0]).toBe(l[0]);
    expect(densifiedLength({ line: 0, start: 0, end: 2 })).toBe(5);
    expect(g.lines[0]).toHaveLength(3);
  });

  it('doubles the segments at each call', () => {
    const g = geometry([line(6, 6.001, 6.002)]);
    const span = (geometry: EditGeometry) => ({ line: 0, start: 0, end: geometry.lines[0].length - 1 });

    const once = densify(g, span(g));
    const twice = densify(once, span(once));

    expect(once.lines[0]).toHaveLength(5);
    expect(twice.lines[0]).toHaveLength(9);
  });

  it('leaves a span as it is when it would get too many positions', () => {
    const g = geometry([Array.from({ length: MAX_DENSIFIED / 2 + 1 }, (_, i) => [6 + i * 1e-5, 45, NaN, NaN])]);

    expect(densify(g, { line: 0, start: 0, end: MAX_DENSIFIED / 2 })).toBe(g);
  });

  it('only changes the span', () => {
    const g = geometry([line(6, 6.001, 7)]);

    const result = densify(g, { line: 0, start: 0, end: 1 });

    expect(result.lines[0]).toHaveLength(4);
    expect(result.lines[0][3]).toBe(g.lines[0][2]);
  });
});

describe('simplify', () => {
  // a line along the equator, one position each 0.0001 degrees (11 m), with the elevations given
  const flat = (elevations: number[]): Line =>
    elevations.map((elevation, i) => [6 + i * 0.0001, 45 + (i % 2) * 0.000001, elevation, NaN]);

  it('removes the positions almost on the line', () => {
    const g = geometry([flat([1000, 1000, 1000, 1000, 1000, 1000])]);

    const result = simplify(g, { line: 0, start: 0, end: 5 }, 10);

    expect(result.lines[0].length).toBeLessThan(6);
    expect(result.lines[0][0]).toBe(g.lines[0][0]);
    expect(result.lines[0][result.lines[0].length - 1]).toBe(g.lines[0][5]);
  });

  it('keeps the peaks and the hollows', () => {
    const g = geometry([flat([1000, 1010, 1000, 990, 1000, 1000])]);

    const result = simplify(g, { line: 0, start: 0, end: 5 }, 10);

    expect(result.lines[0]).toContain(g.lines[0][1]);
    expect(result.lines[0]).toContain(g.lines[0][3]);
  });

  it('keeps 3 positions of a ring, those outside of the span included', () => {
    const ring = geometry([flat([1000, 1000, 1000, 1000, 1000, 1000])], { polygons: [0] });

    const result = simplify(ring, { line: 0, start: 0, end: 5 }, 10);
    const small = simplify(
      geometry([flat([1000, 1000, 1000, 1000, 1000, 1000])], { polygons: [0] }),
      { line: 0, start: 1, end: 3 },
      10
    );

    expect(result.lines[0]).toHaveLength(3);
    expect(small.lines[0].length).toBeGreaterThanOrEqual(3);
  });

  it('returns the geometry as it is with fewer than 3 positions', () => {
    const g = geometry([line(6, 7)]);

    expect(simplify(g, { line: 0, start: 0, end: 1 })).toBe(g);
  });
});

describe('elevations', () => {
  it('lists the positions without elevation', () => {
    const g = geometry([
      [
        [6, 45, NaN, NaN],
        [7, 45, 1000, NaN],
      ],
    ]);

    expect(positionsWithoutElevation(g)).toEqual([g.lines[0][0]]);
  });

  it('gives the elevations to the positions found by identity', () => {
    const [a, b]: Position[] = [
      [6, 45, NaN, 10],
      [7, 45, NaN, 20],
    ];
    const g = geometry([[a, b]]);

    const result = withElevations(g, new Map([[a, 1234.56]]));

    expect(result.lines[0][0]).toEqual([6, 45, 1234.6, 10]);
    expect(result.lines[0][1]).toBe(b);
  });

  it('ignores positions that are no longer there or already have an elevation', () => {
    const g = geometry([[[6, 45, 1000, NaN]]]);

    expect(withElevations(g, new Map([[[6, 45, NaN, NaN], 5]]))).toBe(g);
    expect(withElevations(g, new Map([[g.lines[0][0], 5]]))).toBe(g);
    expect(withElevations(g, new Map())).toBe(g);
  });

  it('removes the times', () => {
    const g = geometry([[[6, 45, 1000, 100]]]);

    expect(withoutTimes(g).lines[0][0]).toEqual([6, 45, 1000, NaN]);
  });
});

describe('what is under the pointer', () => {
  const box: [number, number, number, number] = [-180, -90, 180, 90];
  const g = geometry([
    [
      [0, 0, NaN, NaN],
      [10, 0, NaN, NaN],
      [10, 10, NaN, NaN],
    ],
  ]);

  it('finds the nearest vertex within the tolerance', () => {
    expect(nearestVertex(g, { x: 9, y: 1 }, project, 3, box)).toEqual({ line: 0, index: 1 });
    expect(nearestVertex(g, { x: 5, y: 5 }, project, 3, box)).toBeNull();
    expect(nearestVertex(g, { x: 9, y: 1 }, project, 3, [0, 0, 5, 5])).toBeNull();
  });

  it('finds the nearest segment, away from its ends', () => {
    const hit = nearestSegment(g, { x: 5, y: 1 }, project, 3, box)!;

    expect(hit.line).toBe(0);
    expect(hit.index).toBe(1);
    expect(hit.point).toEqual({ x: 5, y: 0 });
    expect(hit.distance).toBe(1);
    expect(nearestSegment(g, { x: 10, y: 5 }, project, 3, box)!.index).toBe(2);
    // at an end of a segment: a vertex, not a place to insert
    expect(nearestSegment(g, { x: 0.5, y: 1 }, project, 3, box)).toBeNull();
    expect(nearestSegment(g, { x: 5, y: 8 }, project, 3, box)).toBeNull();
  });

  it('knows the closing segment of a ring', () => {
    const ring = geometry(
      [
        [
          [0, 0, NaN, NaN],
          [10, 0, NaN, NaN],
          [10, 10, NaN, NaN],
        ],
      ],
      { polygons: [0] }
    );

    const hit = nearestSegment(ring, { x: 5, y: 5.5 }, project, 1, box)!;

    expect(hit.index).toBe(3);
  });

  it('gives the span of the positions in a rectangle, on the line with most of them', () => {
    const lines = geometry([line(0, 1), [...line(0, 1, 2, 3, 4)].map((p) => [p[0], p[1] + 1, p[2], p[3]])]);

    expect(spanInRectangle(lines, [0.5, 44, 3.5, 47], project)).toEqual({ line: 1, start: 1, end: 3 });
    expect(spanInRectangle(lines, [3.5, 44, 0.5, 47], project)).toEqual({ line: 1, start: 1, end: 3 });
    expect(spanInRectangle(lines, [100, 100, 101, 101], project)).toBeNull();
  });
});

describe('spanFigures and linesFigures', () => {
  it('counts the positions, the length, and the climbs and descents of all the lines, without the noise', () => {
    const geometry = {
      point: null,
      lines: [
        [
          [6, 45, 1000, NaN],
          [6.01, 45, 1200, NaN],
          [6.02, 45, 1100, NaN],
          [6.03, 45, 1105, NaN],
        ],
        [
          [7, 45, NaN, NaN],
          [7.01, 45, NaN, NaN],
        ],
      ],
    };

    const totals = linesFigures(geometry);

    expect(totals).toMatchObject({ count: 6, up: 200, down: 100 });
    expect(totals.length).toBeCloseTo(4 * 787, -1);
    expect(spanFigures(geometry, { line: 0, start: 1, end: 2 })).toMatchObject({ count: 2, up: 0, down: 100 });
  });

  it('counts the closing side of a ring', () => {
    const square = [
      [6, 45, NaN, NaN],
      [6.01, 45, NaN, NaN],
      [6.01, 45.01, NaN, NaN],
      [6, 45.01, NaN, NaN],
    ];
    const open = linesFigures({ point: null, lines: [square] }).length;
    const ring = linesFigures({ point: null, lines: [square], polygons: [0] }).length;

    expect(ring - open).toBeCloseTo(distance(square[3], square[0]));
  });
});
