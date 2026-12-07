// The operations of the geometry editor (track-editor.ts) on its geometry, ported from eslopemap
// (app/js/track-edit.js, app/js/track-ops.js). Pure functions, without a map nor Vue: a change gives a new geometry,
// it never changes the one it is given (the undo history keeps them as they are).
//
// The geometry edited is a point and lines, in longitude and latitude. Each position is
// [longitude, latitude, elevation (m), time (s since 1970)], NaN where it is unknown: a point drawn or moved has no
// elevation until the terrain model gives one, a GPS file may have no time. The lines may be the rings of polygons (an
// area), without their closing position.

import { distance } from '../geometry';
import { ELEVATION_THRESHOLD, elevationTurningPoints } from '../track-statistics';

export type Position = number[];
export type Line = Position[];

export type EditGeometry = {
  /** The point of the document, [longitude, latitude], or null */
  point: number[] | null;
  lines: Line[];
  /** Rings of polygons: the polygon of each line (an area). Absent for lines */
  polygons?: number[];
};

export type VertexRef = { line: number; index: number };
/** The positions from `start` to `end` (included) of a line */
export type Span = { line: number; start: number; end: number };
export type ScreenPoint = { x: number; y: number };
export type Project = (lngLat: [number, number]) => ScreenPoint;
/** [west, south, east, north] */
export type Box = [number, number, number, number];

type GeoJsonGeometry = { type: string; coordinates: unknown };

export const EMPTY_GEOMETRY: EditGeometry = { point: null, lines: [] };

const isClosed = (geometry: EditGeometry) => !!geometry.polygons;
/** The fewest positions a line needs to be saved: 2 for a line, 3 for a ring */
export const minPositions = (geometry: EditGeometry) => (isClosed(geometry) ? 3 : 2);

// --- from and to GeoJSON ---

/** A position of a geometry read: elevation and time NaN where unknown (a time of 0 is none, as in the GPS files) */
export function normalizePosition(position: number[]): Position {
  const [lon, lat] = position;
  const time = (value: number | undefined) => (value !== undefined && value > 0 ? value : NaN);
  if (position.length < 3) return [lon, lat, NaN, NaN];
  // x, y and a time (XYM): no elevation is that high
  if (position.length === 3) return position[2] > 1e8 ? [lon, lat, NaN, position[2]] : [lon, lat, position[2], NaN];
  return [lon, lat, Number.isFinite(position[2]) ? position[2] : NaN, time(position[3])];
}

const withoutClosing = (ring: number[][]) => {
  const [first, last] = [ring[0], ring[ring.length - 1]];
  return ring.length > 1 && first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
};

/** The lines of a GeoJSON geometry in longitude, latitude: a line, lines, a polygon or polygons (their rings) */
export function linesOf(geometry: GeoJsonGeometry | null | undefined): Pick<EditGeometry, 'lines' | 'polygons'> {
  if (!geometry) return { lines: [] };
  const read = (line: number[][]) => line.map(normalizePosition);
  switch (geometry.type) {
    case 'LineString':
      return { lines: [read(geometry.coordinates as number[][])] };
    case 'MultiLineString':
      return { lines: (geometry.coordinates as number[][][]).map(read) };
    case 'Polygon': {
      const rings = geometry.coordinates as number[][][];
      return { lines: rings.map((ring) => read(withoutClosing(ring))), polygons: rings.map(() => 0) };
    }
    case 'MultiPolygon': {
      const polygons = geometry.coordinates as number[][][][];
      return {
        lines: polygons.flatMap((rings) => rings.map((ring) => read(withoutClosing(ring)))),
        polygons: polygons.flatMap((rings, i) => rings.map(() => i)),
      };
    }
    default:
      return { lines: [] };
  }
}

/** The elevations of a line, the unknown ones from the nearest known ones (interpolated between two), else null */
function filledElevations(line: Line): number[] | null {
  const known = line.flatMap((position, i) => (Number.isFinite(position[2]) ? [i] : []));
  if (!known.length) return null;
  let next = 0;
  return line.map((position, i) => {
    if (Number.isFinite(position[2])) return position[2];
    while (next < known.length && known[next] < i) next++;
    const before = known[next - 1];
    const after = known[next];
    if (before === undefined) return line[after][2];
    if (after === undefined) return line[before][2];
    const t = (i - before) / (after - before);
    return Math.round((line[before][2] + (line[after][2] - line[before][2]) * t) * 10) / 10;
  });
}

export type GeometryOptions = {
  /** The times are kept, when every position has one */
  times?: boolean;
};

/**
 * The lines of the geometry as GeoJSON, in longitude, latitude, or null when there is none to save (lines of a single
 * position, rings of two, are left out). All the positions have the same dimensions: [lon, lat] for areas and for lines
 * without any elevation nor time, else [lon, lat, elevation] (0 where unknown), with the time when they all have one.
 */
export function linesGeometry(geometry: EditGeometry, { times = true }: GeometryOptions = {}): GeoJsonGeometry | null {
  const min = minPositions(geometry);
  const kept = geometry.lines.map((line, i) => ({ line, i })).filter(({ line }) => line.length >= min);
  if (!kept.length) return null;
  if (isClosed(geometry)) {
    // the first ring of a polygon is its exterior one, the others are holes: a polygon whose exterior ring is not
    // enough of a ring any more is left out, its holes would become areas
    const exterior = new Map<number, number>();
    geometry.lines.forEach((_, i) => {
      const polygon = geometry.polygons![i] ?? 0;
      if (!exterior.has(polygon)) exterior.set(polygon, i);
    });
    const byPolygon = new Map<number, number[][][]>();
    for (const { line, i } of kept) {
      if (!kept.some((other) => other.i === exterior.get(geometry.polygons![i] ?? 0))) continue;
      const ring = line.map(([lon, lat]) => [lon, lat]);
      ring.push([...ring[0]]);
      const polygon = geometry.polygons![i] ?? 0;
      byPolygon.set(polygon, [...(byPolygon.get(polygon) ?? []), ring]);
    }
    const polygons = [...byPolygon.values()];
    if (!polygons.length) return null;
    return polygons.length === 1
      ? { type: 'Polygon', coordinates: polygons[0] }
      : { type: 'MultiPolygon', coordinates: polygons };
  }
  const lines = kept.map(({ line }) => line);
  const elevations = lines.map(filledElevations);
  const withElevation = elevations.some((line) => line !== null);
  const withTime = times && lines.every((line) => line.every((position) => Number.isFinite(position[3])));
  const coordinates = lines.map((line, l) =>
    line.map((position, i) => [
      position[0],
      position[1],
      // with a time, the elevation always: [lon, lat, time] would read as an elevation
      ...(withElevation || withTime ? [elevations[l]?.[i] ?? 0] : []),
      ...(withTime ? [position[3]] : []),
    ])
  );
  return coordinates.length === 1
    ? { type: 'LineString', coordinates: coordinates[0] }
    : { type: 'MultiLineString', coordinates };
}

/** Whether a position of the geometry has a time */
export const hasTimes = (geometry: EditGeometry) =>
  geometry.lines.some((line) => line.some((position) => Number.isFinite(position[3])));

// --- distances ---

const radians = (degrees: number) => (degrees * Math.PI) / 180;

// metres on a plane tangent at the latitude given
function metres([lon, lat]: number[], refLat: number) {
  const perDegree = 111320;
  return { x: lon * perDegree * Math.cos(radians(refLat)), y: lat * perDegree };
}

const meanLatitude = (line: Line) => line.reduce((sum, position) => sum + position[1], 0) / (line.length || 1);

function triangleArea(a: number[], b: number[], c: number[], refLat: number) {
  const [pa, pb, pc] = [metres(a, refLat), metres(b, refLat), metres(c, refLat)];
  return Math.abs(pa.x * (pb.y - pc.y) + pb.x * (pc.y - pa.y) + pc.x * (pa.y - pb.y)) / 2;
}

export type Figures = { count: number; length: number; up: number; down: number };

/**
 * The figures of a span: positions, length (m), and the climbs and descents (m) as the track statistics count them
 * (positions without elevation left out, the noise under the threshold neither a climb nor a descent)
 */
export function spanFigures(geometry: EditGeometry, { line, start, end }: Span): Figures {
  const positions = (geometry.lines[line] ?? []).slice(start, end + 1);
  const figures = { count: positions.length, length: 0, up: 0, down: 0 };
  for (let i = 1; i < positions.length; i++) figures.length += distance(positions[i - 1], positions[i]);
  const elevations = positions.map((position) => (Number.isFinite(position[2]) ? position[2] : null));
  const turns = elevationTurningPoints(elevations);
  for (let k = 1; k < turns.length; k++) {
    const dh = elevations[turns[k]]! - elevations[turns[k - 1]]!;
    if (Math.abs(dh) < ELEVATION_THRESHOLD) continue;
    if (dh > 0) figures.up += dh;
    else figures.down -= dh;
  }
  return figures;
}

/** The figures of all the lines (all the sides of rings) */
export function linesFigures(geometry: EditGeometry): Figures {
  const total = { count: 0, length: 0, up: 0, down: 0 };
  geometry.lines.forEach((positions, line) => {
    const figures = spanFigures(geometry, { line, start: 0, end: positions.length - 1 });
    for (const key of ['count', 'length', 'up', 'down'] as const) total[key] += figures[key];
    // the closing side of a ring
    if (geometry.polygons && positions.length > 2)
      total.length += distance(positions[positions.length - 1], positions[0]);
  });
  return total;
}

// --- changes ---

/** A position between a and b, at t (0: a, 1: b): its elevation and time interpolated when both have one */
export function interpolate(a: Position, b: Position, t: number): Position {
  const between = (u: number, v: number) => (Number.isFinite(u) && Number.isFinite(v) ? u + (v - u) * t : NaN);
  const time = between(a[3], b[3]);
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    between(a[2], b[2]),
    Number.isFinite(time) ? Math.round(time) : NaN,
  ];
}

// where a position is between a and b: 0 at a, 1 at b, on a plane (the segments are short)
function fraction(a: number[], b: number[], p: number[]) {
  const refLat = a[1];
  const [pa, pb, pp] = [metres(a, refLat), metres(b, refLat), metres(p, refLat)];
  const [dx, dy] = [pb.x - pa.x, pb.y - pa.y];
  const length2 = dx * dx + dy * dy;
  return length2 ? Math.max(0, Math.min(1, ((pp.x - pa.x) * dx + (pp.y - pa.y) * dy) / length2)) : 0;
}

const withLine = (geometry: EditGeometry, index: number, line: Line): EditGeometry => ({
  ...geometry,
  lines: geometry.lines.map((other, i) => (i === index ? line : other)),
});

/**
 * A new position at `lngLat`, at `index` of the line (its length: at its end). Its elevation is unknown (the terrain
 * model gives it); its time is between those of its neighbours, the one of its neighbour at an end of a line.
 */
export function insertVertex(geometry: EditGeometry, line: number, index: number, lngLat: number[]): EditGeometry {
  const positions = geometry.lines[line];
  const closed = isClosed(geometry);
  const before = positions[index - 1] ?? (closed ? positions[positions.length - 1] : undefined);
  const after = positions[index] ?? (closed ? positions[0] : undefined);
  let time = NaN;
  if (before && after) time = interpolate(before, after, fraction(before, after, lngLat))[3];
  else time = (before ?? after)?.[3] ?? NaN;
  const position = [lngLat[0], lngLat[1], NaN, time];
  return withLine(geometry, line, [...positions.slice(0, index), position, ...positions.slice(index)]);
}

/** The position moved: its time kept, its elevation unknown until the terrain model gives it */
export function moveVertex(geometry: EditGeometry, { line, index }: VertexRef, lngLat: number[]): EditGeometry {
  const positions = geometry.lines[line];
  const moved = [lngLat[0], lngLat[1], NaN, positions[index][3]];
  return withLine(
    geometry,
    line,
    positions.map((position, i) => (i === index ? moved : position))
  );
}

export const movePoint = (geometry: EditGeometry, lngLat: number[]): EditGeometry => ({
  ...geometry,
  point: [lngLat[0], lngLat[1]],
});

// the lines kept, with their polygons
function keepLines(geometry: EditGeometry, lines: Line[], keep: (line: Line, i: number) => boolean): EditGeometry {
  const kept = lines.map((line, i) => ({ line, i })).filter(({ line, i }) => keep(line, i));
  return {
    ...geometry,
    lines: kept.map(({ line }) => line),
    ...(geometry.polygons ? { polygons: kept.map(({ i }) => geometry.polygons![i] ?? 0) } : {}),
  };
}

/** The positions given removed; a line left without a position is removed */
export function deleteVertices(geometry: EditGeometry, refs: VertexRef[]): EditGeometry {
  const removed = new Map<number, Set<number>>();
  for (const { line, index } of refs) removed.set(line, (removed.get(line) ?? new Set()).add(index));
  const lines = geometry.lines.map((positions, l) =>
    removed.has(l) ? positions.filter((_, i) => !removed.get(l)!.has(i)) : positions
  );
  return keepLines(geometry, lines, (line) => line.length > 0);
}

export const spanVertices = ({ line, start, end }: Span): VertexRef[] =>
  Array.from({ length: end - start + 1 }, (_, i) => ({ line, index: start + i }));

export const deleteSpan = (geometry: EditGeometry, span: Span) => deleteVertices(geometry, spanVertices(span));

/** A new line, empty, at the end: the next positions drawn go to it (a new polygon for an area) */
export function addLine(geometry: EditGeometry): EditGeometry {
  const polygons = geometry.polygons;
  return {
    ...geometry,
    lines: [...geometry.lines, []],
    ...(polygons ? { polygons: [...polygons, polygons.length ? Math.max(...polygons) + 1 : 0] } : {}),
  };
}

export const removeLine = (geometry: EditGeometry, index: number): EditGeometry =>
  keepLines(geometry, geometry.lines, (_, i) => i !== index);

/** The lines, the line given split in those given in its place (not for rings) */
function replaceLine(geometry: EditGeometry, index: number, parts: Line[]): EditGeometry {
  return { ...geometry, lines: [...geometry.lines.slice(0, index), ...parts, ...geometry.lines.slice(index + 1)] };
}

/**
 * The line split at a position, which ends the first part and starts the second one; or the span taken out of its line
 * as a line of its own, between the parts before and after it. Null when it does not split anything (an end of a line,
 * the whole line, a ring).
 */
export function split(geometry: EditGeometry, { line, start, end }: Span): EditGeometry | null {
  const positions = geometry.lines[line];
  if (isClosed(geometry) || !positions) return null;
  const last = positions.length - 1;
  if (start === end) {
    if (start <= 0 || start >= last) return null;
    return replaceLine(geometry, line, [positions.slice(0, start + 1), positions.slice(start)]);
  }
  if (start <= 0 && end >= last) return null;
  const parts = [
    ...(start > 0 ? [positions.slice(0, start + 1)] : []),
    positions.slice(start, end + 1),
    ...(end < last ? [positions.slice(end)] : []),
  ];
  return replaceLine(geometry, line, parts);
}

/** The lines joined in one, in their order; an end shared by two lines is kept once. Null with fewer than 2 lines */
export function mergeLines(geometry: EditGeometry): EditGeometry | null {
  const lines = geometry.lines.filter((line) => line.length);
  if (isClosed(geometry) || lines.length < 2) return null;
  const merged: Line = [...lines[0]];
  for (const line of lines.slice(1)) {
    const [last, first] = [merged[merged.length - 1], line[0]];
    merged.push(...(last[0] === first[0] && last[1] === first[1] ? line.slice(1) : line));
  }
  return { ...geometry, lines: [merged] };
}

/** The span replaced by the positions given */
function replaceSpan(geometry: EditGeometry, { line, start, end }: Span, positions: Line): EditGeometry {
  const old = geometry.lines[line];
  return withLine(geometry, line, [...old.slice(0, start), ...positions, ...old.slice(end + 1)]);
}

// the most positions a span can get from a densification
export const MAX_DENSIFIED = 100000;

/** The positions a span would have once densified: twice as many, less one */
export const densifiedLength = (span: Span) => 2 * (span.end - span.start) + 1;

/**
 * A position added in the middle of each segment of the span: twice as many positions at each click, elevations and
 * times interpolated. A span that would get more than MAX_DENSIFIED positions is left as it is.
 */
export function densify(geometry: EditGeometry, span: Span): EditGeometry {
  // a long span would freeze the page
  if (densifiedLength(span) > MAX_DENSIFIED) return geometry;
  const positions = geometry.lines[span.line].slice(span.start, span.end + 1);
  const dense = positions.flatMap((position, i) =>
    i ? [interpolate(positions[i - 1], position, 0.5), position] : [position]
  );
  return replaceSpan(geometry, span, dense);
}

// the ends of a span, its peaks and its hollows: what a simplification keeps
function protectedPositions(positions: Line) {
  return positions.map((position, i) => {
    if (i === 0 || i === positions.length - 1) return true;
    const [before, after] = [positions[i - 1][2], positions[i + 1][2]];
    const elevation = position[2];
    if (![before, elevation, after].every(Number.isFinite)) return false;
    return (elevation > before && elevation > after) || (elevation < before && elevation < after);
  });
}

/**
 * The span with fewer positions: Visvalingam-Whyatt, the positions whose triangle with their neighbours is smaller than
 * tolerance² removed first; the ends, the peaks and the hollows kept, and no gap made longer than 15 × tolerance
 */
export function simplify(geometry: EditGeometry, span: Span, tolerance = 10): EditGeometry {
  const positions = geometry.lines[span.line].slice(span.start, span.end + 1);
  if (positions.length < 3) return geometry;
  const maxGap = tolerance * 15;
  const threshold = tolerance * tolerance;
  const refLat = meanLatitude(positions);
  const fixed = protectedPositions(positions);
  // the positions kept, as a list linked both ways
  const previous = positions.map((_, i) => i - 1);
  const next = positions.map((_, i) => i + 1);
  const kept = positions.map(() => true);
  // a ring keeps 3 positions, those outside of the span included
  let removable = isClosed(geometry) ? geometry.lines[span.line].length - 3 : Infinity;
  const area = (i: number) =>
    fixed[i] || distance(positions[previous[i]], positions[next[i]]) > maxGap
      ? Infinity
      : triangleArea(positions[previous[i]], positions[i], positions[next[i]], refLat);
  const areas = positions.map((_, i) => (i === 0 || i === positions.length - 1 ? Infinity : area(i)));
  for (;;) {
    let best = -1;
    for (let i = 1; i < positions.length - 1; i++) {
      if (kept[i] && (best < 0 || areas[i] < areas[best])) best = i;
    }
    if (best < 0 || areas[best] > threshold || removable <= 0) break;
    removable--;
    kept[best] = false;
    const [p, n] = [previous[best], next[best]];
    next[p] = n;
    previous[n] = p;
    if (p > 0) areas[p] = area(p);
    if (n < positions.length - 1) areas[n] = area(n);
  }
  return replaceSpan(
    geometry,
    span,
    positions.filter((_, i) => kept[i])
  );
}

/** The geometry without times (a track to publish without them) */
export const withoutTimes = (geometry: EditGeometry): EditGeometry => ({
  ...geometry,
  lines: geometry.lines.map((line) => line.map(([lon, lat, elevation]) => [lon, lat, elevation, NaN])),
});

/** The positions without elevation (drawn or moved), to ask the terrain model */
export const positionsWithoutElevation = (geometry: EditGeometry): Position[] =>
  geometry.lines.flatMap((line) => line.filter((position) => !Number.isFinite(position[2])));

/** The positions given their elevation, found by identity (the geometry may have changed since they were asked) */
export function withElevations(geometry: EditGeometry, elevations: Map<Position, number>): EditGeometry {
  if (!elevations.size) return geometry;
  let changed = false;
  const lines = geometry.lines.map((line) =>
    line.map((position) => {
      const elevation = elevations.get(position);
      if (elevation === undefined || !Number.isFinite(elevation) || Number.isFinite(position[2])) return position;
      changed = true;
      return [position[0], position[1], Math.round(elevation * 10) / 10, position[3]];
    })
  );
  return changed ? { ...geometry, lines } : geometry;
}

// --- what is under the pointer ---

// a segment between two positions entirely on one side of the box is not in it
function segmentMayBeIn(a: number[], b: number[], [west, south, east, north]: Box) {
  return !(
    (a[0] < west && b[0] < west) ||
    (a[0] > east && b[0] > east) ||
    (a[1] < south && b[1] < south) ||
    (a[1] > north && b[1] > north)
  );
}

const inBox = ([lon, lat]: number[], [west, south, east, north]: Box) =>
  lon >= west && lon <= east && lat >= south && lat <= north;

/** The position nearest to the point on the screen, within `tolerance` pixels; `box` around it, in degrees */
export function nearestVertex(
  geometry: EditGeometry,
  point: ScreenPoint,
  project: Project,
  tolerance: number,
  box: Box
): VertexRef | null {
  let best: VertexRef | null = null;
  let bestDistance = tolerance;
  geometry.lines.forEach((line, l) =>
    line.forEach((position, index) => {
      if (!inBox(position, box)) return;
      const p = project([position[0], position[1]]);
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d <= bestDistance) {
        bestDistance = d;
        best = { line: l, index };
      }
    })
  );
  return best;
}

export type SegmentHit = {
  line: number;
  /** Where a position inserted there goes in the line */
  index: number;
  /** The nearest point of the segment, on the screen */
  point: ScreenPoint;
  distance: number;
};

/**
 * The nearest segment to the point on the screen, within `tolerance` pixels, away from its ends (a tenth of its length
 * at each end): where a position can be inserted. The closing segment of a ring too.
 */
export function nearestSegment(
  geometry: EditGeometry,
  point: ScreenPoint,
  project: Project,
  tolerance: number,
  box: Box
): SegmentHit | null {
  let best: SegmentHit | null = null;
  const closed = isClosed(geometry);
  geometry.lines.forEach((line, l) => {
    const count = closed && line.length > 2 ? line.length : line.length - 1;
    for (let i = 0; i < count; i++) {
      const [a, b] = [line[i], line[(i + 1) % line.length]];
      if (!segmentMayBeIn(a, b, box)) continue;
      const [pa, pb] = [project([a[0], a[1]]), project([b[0], b[1]])];
      const [dx, dy] = [pb.x - pa.x, pb.y - pa.y];
      const length2 = dx * dx + dy * dy;
      const t = length2 ? ((point.x - pa.x) * dx + (point.y - pa.y) * dy) / length2 : 0;
      if (t < 0.1 || t > 0.9) continue;
      const nearest = { x: pa.x + t * dx, y: pa.y + t * dy };
      const d = Math.hypot(point.x - nearest.x, point.y - nearest.y);
      if (d < tolerance && (!best || d < best.distance)) {
        best = { line: l, index: i + 1, point: nearest, distance: d };
      }
    }
  });
  return best;
}

/**
 * The span of the positions in a rectangle of the screen: from the first to the last of them, on the line with the most
 * of them (a selection is continuous, on one line). Null when there is none.
 */
export function spanInRectangle(
  geometry: EditGeometry,
  [x1, y1, x2, y2]: [number, number, number, number],
  project: Project
): Span | null {
  const [left, right, top, bottom] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)];
  let best: (Span & { count: number }) | null = null;
  geometry.lines.forEach((line, l) => {
    let start = -1;
    let end = -1;
    let count = 0;
    line.forEach((position, i) => {
      const p = project([position[0], position[1]]);
      if (p.x < left || p.x > right || p.y < top || p.y > bottom) return;
      if (start < 0) start = i;
      end = i;
      count++;
    });
    if (count && (!best || count > best.count)) best = { line: l, start, end, count };
  });
  if (!best) return null;
  const { line, start, end } = best;
  return { line, start, end };
}
