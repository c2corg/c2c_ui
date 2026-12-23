// Which sensitive areas a route or a waypoint really crosses: its track, or else its point and the points of its
// waypoints, inside an area or within a few metres of it. The page warns about those, not about every area of the map.
import type { Geometry } from 'geojson';

import type { BiodivRule } from './biodiv-areas';

import { toLonLat } from '@/js/geo/projection';

// an area that the document crosses, as the map tells its page (protection-areas-crossed)
export interface CrossedArea {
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
}

type Position = number[];

// a point closer than this to an area counts as in it: the point of a crag or of a summit is rarely on the outline
export const NEAR_METRES = 100;
// a track of more points is thinned to about this many: the points of a GPS track are a few metres apart
const MAX_TRACK_POINTS = 2000;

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

// the positions of a geometry of the API (EPSG:3857, as JSON), in longitude and latitude
function positions(json: string | null | undefined): Position[] {
  if (!json) return [];
  let geometry: Geometry;
  try {
    geometry = JSON.parse(json) as Geometry;
  } catch {
    return [];
  }
  const result: Position[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value) && typeof value[0] === 'number') {
      result.push(toLonLat(value as number[]).slice(0, 2));
    } else if (Array.isArray(value)) value.forEach(visit);
  };
  visit((geometry as { coordinates?: unknown }).coordinates);
  return result;
}

// a document of the API, as far as its geometry and those of its waypoints go
interface LocatedDocument {
  geometry?: { geom?: string | null; geom_detail?: string | null } | null;
  associations?: { waypoints?: LocatedDocument[] } | null;
}

/**
 * The points of a document to test against the areas: its track when it has one (thinned), or else its point and the
 * points of its associated waypoints. Empty when nothing is located.
 */
export function documentPoints(document: LocatedDocument | null | undefined): Position[] {
  if (!document) return [];
  const track = positions(document.geometry?.geom_detail);
  if (track.length) {
    const every = Math.ceil(track.length / MAX_TRACK_POINTS);
    return track.filter((_, i) => i % every === 0 || i === track.length - 1);
  }
  return [
    ...positions(document.geometry?.geom),
    ...(document.associations?.waypoints ?? []).flatMap((waypoint) => positions(waypoint.geometry?.geom)),
  ];
}
