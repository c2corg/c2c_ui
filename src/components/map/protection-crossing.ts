// Which sensitive areas a document crosses or passes close to: its track, or else its point and the points of its
// waypoints and routes, inside an area or within NEAR_METRES of it. The page warns about those, not about every area of
// the map.
import type { Geometry } from 'geojson';

import type { BiodivRule } from './biodiv-areas';

import { toLonLat } from '@/js/geo/projection';

// how a document and an area meet
export interface AreaRelation {
  // the length of the track inside the area, in metres; null without a track
  crossed: number | null;
  // how far the area is, in metres, 0 when the document is in it; null when it is not known: a route or an outing without
  // a track, whose points tell that the area is close, not where they pass
  distance: number | null;
  // where the track first meets the area, or is the closest to it: the rank of the point of the track before it, with
  // decimals. To sort the areas in the direction of the track; none without a track
  position?: number;
}

// an area that the document crosses or is close to, as the map tells its page (protection-areas-crossed)
export interface CrossedArea extends AreaRelation {
  id: number;
  title: string;
  // its kind (biodivKind), for its label
  kind: string;
  infoUrl: string | null;
  // its description by Biodiv'Sports (HTML), often what to do there
  description: string | null;
  // the 12 months, true when the area applies
  period: boolean[] | null;
  rules: BiodivRule[];
  // an area for flights, on the page of a flight: the advice is for pilots
  aerial?: boolean;
}

type Position = number[];

// a point closer than this to an area counts as in it: the point of a crag or of a summit is rarely on the outline
export const NEAR_METRES = 100;
// a track of more points is thinned to about this many: the points of a GPS track are a few metres apart
const MAX_TRACK_POINTS = 2000;
// a track of fewer points, or shorter in metres, is none: a GPS started and stopped at once, a file of one point
const MIN_TRACK_POINTS = 3;
const MIN_TRACK_METRES = 100;

// the points of a line looked at to find where it meets an area are at most this far apart, in metres
const MEETING_STEP = 50;

const EARTH_RADIUS = 6371008.8;

// is a point inside a ring (the ray casting test, in longitude and latitude)?
function inRing([x, y]: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi! > y! !== yj! > y! && x! < ((xj! - xi!) * (y! - yi!)) / (yj! - yi!) + xi!) {
      inside = !inside;
    }
  }
  return inside;
}

// the distance in metres from a point to a segment, on a plane tangent at the point (a few kilometres at most)
function segmentDistance(point: Position, a: Position, b: Position): number {
  const scale = Math.cos((point[1]! * Math.PI) / 180);
  const toPlane = (p: Position) => [
    (((p[0]! - point[0]!) * Math.PI) / 180) * scale * EARTH_RADIUS,
    (((p[1]! - point[1]!) * Math.PI) / 180) * EARTH_RADIUS,
  ];
  const [ax, ay] = toPlane(a);
  const [bx, by] = toPlane(b);
  const dx = bx! - ax!;
  const dy = by! - ay!;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(ax! * dx + ay! * dy) / length)) : 0;
  return Math.hypot(ax! + t * dx, ay! + t * dy);
}

// the polygons of an area (a polygon: its outer ring, then its holes)
function polygons(geometry: Geometry): Position[][][] {
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

// is a point in the polygon, or within `near` metres of its outer ring?
function nearPolygon(point: Position, [outer, ...holes]: Position[][], near: number): boolean {
  if (!outer) return false;
  if (inRing(point, outer) && !holes.some((hole) => inRing(point, hole))) {
    return true;
  }
  for (let i = 1; i < outer.length; i++) {
    if (segmentDistance(point, outer[i - 1]!, outer[i]!) <= near) {
      return true;
    }
  }
  return false;
}

// the extent of an area, widened by `near` metres, in longitude and latitude
function widenedExtent(geometry: Geometry, near: number): [number, number, number, number] {
  const extent: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons(geometry)) {
    for (const [x, y] of polygon[0] ?? []) {
      extent[0] = Math.min(extent[0], x!);
      extent[1] = Math.min(extent[1], y!);
      extent[2] = Math.max(extent[2], x!);
      extent[3] = Math.max(extent[3], y!);
    }
  }
  const dLat = (near / EARTH_RADIUS) * (180 / Math.PI);
  const dLon = dLat / Math.max(Math.cos((((extent[1] + extent[3]) / 2) * Math.PI) / 180), 0.01);
  return [extent[0] - dLon, extent[1] - dLat, extent[2] + dLon, extent[3] + dLat];
}

/** The areas that one of the points (longitude, latitude) is in, or within `near` metres of. */
export function crossedAreas<T extends { geometry: Geometry }>(
  areas: T[],
  points: Position[],
  near = NEAR_METRES
): T[] {
  return areas.filter((area) => {
    const [west, south, east, north] = widenedExtent(area.geometry, near);
    const candidates = points.filter(([x, y]) => x! >= west && x! <= east && y! >= south && y! <= north);
    return (
      candidates.length !== 0 &&
      polygons(area.geometry).some((polygon) => candidates.some((point) => nearPolygon(point, polygon, near)))
    );
  });
}

// do the segments a-b and c-d cross (in longitude and latitude, a few kilometres)?
function segmentsCross(a: Position, b: Position, c: Position, d: Position): boolean {
  const side = (p: Position, q: Position, r: Position) =>
    Math.sign((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

/**
 * The areas that one of the segments crosses the outline of: a flight from its take-off to its landing passes over
 * areas neither of them is in. The ends are tested as points, by crossedAreas.
 */
export function segmentCrossedAreas<T extends { geometry: Geometry }>(areas: T[], segments: Position[][]): T[] {
  if (!segments.length) return [];
  return areas.filter((area) =>
    polygons(area.geometry).some((polygon) =>
      polygon.some((ring) =>
        ring.some((point, i) => i !== 0 && segments.some(([a, b]) => segmentsCross(a!, b!, ring[i - 1]!, point)))
      )
    )
  );
}

// the distance in metres from the origin to the segment a-b, on a plane
function originDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * How a track (its lines, in longitude and latitude) meets an area: the metres of the track inside it and, when there
 * are none, how far they are from each other, and where on the track. Null when the area is farther than `near`
 * metres.
 */
export function trackRelation(
  geometry: Geometry,
  lines: Position[][],
  near = NEAR_METRES
): { crossed: number; distance: number; position: number } | null {
  const [west, south, east, north] = widenedExtent(geometry, near);
  // metres on a plane, around the area
  const yScale = (Math.PI / 180) * EARTH_RADIUS;
  const xScale = yScale * Math.cos((((south + north) / 2) * Math.PI) / 180);
  const toPlane = ([x, y]: Position): Position => [(x! - west) * xScale, (y! - south) * yScale];
  const right = (east - west) * xScale;
  const top = (north - south) * yScale;
  // the segments of the track around the area, with their rank in the track
  const segments: [Position, Position, number][] = [];
  let rank = 0;
  for (const line of lines) {
    const points = line.map(toPlane);
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      rank++;
      if (Math.max(a[0]!, b[0]!) < 0 || Math.min(a[0]!, b[0]!) > right) continue;
      if (Math.max(a[1]!, b[1]!) < 0 || Math.min(a[1]!, b[1]!) > top) continue;
      segments.push([a, b, rank]);
    }
  }

  let crossed = 0;
  let distance = Infinity;
  let [met, closest] = [Infinity, Infinity];
  for (const polygon of segments.length ? polygons(geometry) : []) {
    const rings = polygon.map((ring) => ring.map(toPlane));
    const inPolygon = (point: Position) =>
      !!rings[0] && inRing(point, rings[0]) && !rings.slice(1).some((hole) => inRing(point, hole));
    for (const [a, b, rank] of segments) {
      const [ax, ay, bx, by] = [a[0]!, a[1]!, b[0]!, b[1]!];
      const [minX, maxX] = [Math.min(ax, bx) - near, Math.max(ax, bx) + near];
      const [minY, maxY] = [Math.min(ay, by) - near, Math.max(ay, by) + near];
      // where the segment goes in and out of the polygon, from 0 (a) to 1 (b)
      const cuts = [0, 1];
      for (const ring of rings) {
        for (let i = 1; i < ring.length; i++) {
          const [cx, cy] = ring[i - 1] as [number, number];
          const [dx, dy] = ring[i] as [number, number];
          if ((cx < minX && dx < minX) || (cx > maxX && dx > maxX)) continue;
          if ((cy < minY && dy < minY) || (cy > maxY && dy > maxY)) continue;
          const determinant = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
          const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / determinant;
          const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / determinant;
          // (parallel: neither is a number between 0 and 1)
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            cuts.push(t);
            distance = 0;
            met = Math.min(met, rank + t);
          } else if (distance > 0) {
            // the ends of the segment to the outline, then the points of the outline to the segment
            const fromA = originDistance(cx - ax, cy - ay, dx - ax, dy - ay);
            const fromB = originDistance(cx - bx, cy - by, dx - bx, dy - by);
            const fromC = originDistance(ax - cx, ay - cy, bx - cx, by - cy);
            const fromD = originDistance(ax - dx, ay - dy, bx - dx, by - dy);
            const apart = Math.min(fromA, fromB, fromC, fromD);
            if (apart < distance) {
              distance = apart;
              if (apart === fromA) closest = rank;
              else if (apart === fromB) closest = rank + 1;
              else {
                const [x, y] = apart === fromC ? [cx, cy] : [dx, dy];
                const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
                closest = rank + Math.max(0, Math.min(1, along));
              }
            }
          }
        }
      }
      cuts.sort((s, t) => s - t);
      const length = Math.hypot(bx - ax, by - ay);
      for (let i = 1; i < cuts.length; i++) {
        const middle = (cuts[i - 1]! + cuts[i]!) / 2;
        if (cuts[i]! > cuts[i - 1]! && inPolygon([ax + middle * (bx - ax), ay + middle * (by - ay)])) {
          crossed += (cuts[i]! - cuts[i - 1]!) * length;
          met = Math.min(met, rank + cuts[i - 1]!);
        }
      }
    }
  }
  const position = met === Infinity ? closest : met;
  if (crossed) return { crossed, distance: 0, position };
  return distance <= near ? { crossed, distance, position } : null;
}

/** How far an area is from the nearest of the points (longitude, latitude), in metres: 0 in it. */
export function pointsDistance(geometry: Geometry, points: Position[]): number {
  let distance = Infinity;
  for (const [outer, ...holes] of polygons(geometry)) {
    for (const point of points) {
      if (inRing(point, outer!) && !holes.some((hole) => inRing(point, hole))) return 0;
      for (const ring of [outer!, ...holes]) {
        for (let i = 1; i < ring.length; i++) {
          distance = Math.min(distance, segmentDistance(point, ring[i - 1]!, ring[i]!));
        }
      }
    }
  }
  return distance;
}

// the line with points added, at most MEETING_STEP metres apart
function densified(line: Position[]): Position[] {
  return line.flatMap((point, i) => {
    const next = line[i + 1];
    if (!next) return [point];
    const count = Math.ceil(segmentDistance(point, next, next) / MEETING_STEP) || 1;
    const at = (k: number, axis: 0 | 1) => point[axis]! + ((next[axis]! - point[axis]!) * k) / count;
    return [point, ...Array.from({ length: count - 1 }, (_, k) => [at(k + 1, 0), at(k + 1, 1)])];
  });
}

/**
 * Where a document (its lines, a point being a line of one) meets areas: the middle one of its points in them, or else
 * the first one close to them. Null when none is.
 */
export function meetingPoint(geometries: Geometry[], lines: Position[][]): Position | null {
  // the points of a drawn track may be far apart, on both sides of an area
  const points = lines.flatMap(densified);
  const parts = geometries.flatMap(polygons);
  const inside = points.filter((point) =>
    parts.some(([outer, ...holes]) => inRing(point, outer!) && !holes.some((hole) => inRing(point, hole)))
  );
  if (inside.length) return inside[Math.floor(inside.length / 2)]!;
  return (
    points.find((point) => parts.some((polygon) => nearPolygon(point, polygon, NEAR_METRES + MEETING_STEP))) ?? null
  );
}

// the lines of a geometry of the API (EPSG:3857, as JSON), in longitude and latitude; a point is a line of one
function geometryLines(json: string | null | undefined): Position[][] {
  if (!json) return [];
  let geometry: Geometry;
  try {
    geometry = JSON.parse(json) as Geometry;
  } catch {
    return [];
  }
  const result: Position[][] = [];
  const toPosition = (value: unknown) => toLonLat(value as number[]).slice(0, 2);
  const visit = (value: unknown): void => {
    if (!Array.isArray(value) || !value.length) return;
    if (typeof value[0] === 'number') result.push([toPosition(value)]);
    else if (typeof value[0][0] === 'number') result.push(value.map(toPosition));
    else value.forEach(visit);
  };
  visit((geometry as { coordinates?: unknown }).coordinates);
  return result;
}

const positions = (json: string | null | undefined): Position[] => geometryLines(json).flat();

// a document of the API, as far as its geometry and those of its waypoints go
export interface LocatedDocument {
  type?: string;
  geometry?: { geom?: string | null; geom_detail?: string | null } | null;
  waypoint_type?: string | null;
  associations?: { waypoints?: LocatedDocument[]; routes?: LocatedDocument[] } | null;
}

/** The track of a document (its lines, thinned), null without one or with one too short to tell where it passes. */
export function documentTrack(document: LocatedDocument | null | undefined): Position[][] | null {
  const lines = geometryLines(document?.geometry?.geom_detail);
  const count = lines.reduce((sum, line) => sum + line.length, 0);
  if (count < MIN_TRACK_POINTS) return null;
  let length = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length && length < MIN_TRACK_METRES; i++) {
      length += segmentDistance(line[i - 1]!, line[i]!, line[i]!);
    }
  }
  if (length < MIN_TRACK_METRES) return null;
  const every = Math.ceil(count / MAX_TRACK_POINTS);
  return lines.map((line) => line.filter((_, i) => i % every === 0 || i === line.length - 1));
}

/**
 * The points of a document to test against the areas: its track when it has one (thinned), or else its point and the
 * points of its associated waypoints and routes (those of an outing). A waypoint, an image or an incident is where its
 * point is, not where what it is linked to is. Empty when nothing is located.
 */
export function documentPoints(document: LocatedDocument | null | undefined): Position[] {
  if (!document) return [];
  const track = documentTrack(document);
  if (track) return track.flat();
  if (document.type && !['r', 'o'].includes(document.type)) return positions(document.geometry?.geom);
  return [
    ...positions(document.geometry?.geom),
    ...positions(document.geometry?.geom_detail),
    ...[...(document.associations?.waypoints ?? []), ...(document.associations?.routes ?? [])].flatMap((associated) =>
      positions(associated.geometry?.geom)
    ),
  ];
}

/**
 * The flights of a route without track, from each of its take-offs to each of its landings: a paragliding route rarely
 * has a track, and the flight between its two points may cross an area for flights.
 */
export function documentFlights(document: LocatedDocument | null | undefined): Position[][] {
  if (!document || documentTrack(document)) return [];
  const waypoints = document.associations?.waypoints ?? [];
  const pointsOf = (type: string) =>
    waypoints
      .filter((waypoint) => waypoint.waypoint_type === type)
      .flatMap((waypoint) => positions(waypoint.geometry?.geom));
  const landings = pointsOf('paragliding_landing');
  return pointsOf('paragliding_takeoff').flatMap((takeoff) => landings.map((landing) => [takeoff, landing]));
}
