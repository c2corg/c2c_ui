// What the layer of the avalanche bulletins draws, from its regions and their ratings: pure functions
import { featureCollection, polygon } from '@turf/helpers';
import { intersect } from '@turf/intersect';
import type { Geometry, MultiPolygon, Polygon, Position } from 'geojson';

import type { RegionRating } from '@/js/apis/avalanche-bulletin-service';

// a region whose service is read (CAAML or a pyAvaCore rating), but kept as an overlay by MeteoMont over AINEVA regions
// it shares with: hidden unless it is itself covered (a current rating, or /services says so)
export const HIDDEN_PREFIX = 'IT-MeteoMont-';

// a rating is current until the end of the bulletin it comes from: the layer may stay open past it
export const isCurrent = (rating: RegionRating, now = Date.now()) =>
  !rating.validEnd || Date.parse(rating.validEnd) > now;

export type RatedRow = RegionRating & { maxRating: number };

// the current rows with a danger: what the polygons are coloured with, the diamonds, the popup (a row with no
// `maxRating` is a region the service covers with no distinct rating: covered, but not coloured)
export function ratedRows(ratings: RegionRating[], now = Date.now()): Map<string, RatedRow> {
  return new Map(
    ratings
      .filter((rating) => isCurrent(rating, now) && typeof rating.maxRating === 'number')
      .map((rating) => [rating.regionId, rating as RatedRow])
  );
}

// the ids of the regions that have a bulletin right now, whatever their danger
export const currentIds = (ratings: RegionRating[], now = Date.now()) =>
  new Set(ratings.filter((rating) => isCurrent(rating, now)).map((rating) => rating.regionId));

// the regions the layer does not draw: the MeteoMont overlays with nothing current and no service that covers them
export function hiddenIds(regionIds: string[], current: Set<string>, covered: Set<string> | null): string[] {
  return regionIds.filter((id) => id.startsWith(HIDDEN_PREFIX) && !current.has(id) && !covered?.has(id));
}

// the ids by danger level: what a `match` expression of the colour is made of
export function idsByLevel(rows: Map<string, RatedRow>): Map<number, string[]> {
  const byLevel = new Map<number, string[]>();
  for (const [id, row] of rows) byLevel.set(row.maxRating, [...(byLevel.get(row.maxRating) ?? []), id]);
  return byLevel;
}

const ringArea = (ring: Position[]) =>
  Math.abs(
    ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)
  ) / 2;

// a point inside the polygon, where the diamond of its region goes (its centroid may be outside it): the middle of the
// widest stretch inside it along the horizontal line through the middle of its height
function polygonInteriorPoint(rings: Position[][]): Position | undefined {
  const outer = rings[0];
  if (!outer?.length) return undefined;
  const ys = outer.map(([, y]) => y);
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const crossings: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[i + 1];
      // an edge crossing the line, counted once at each vertex it shares
      if (y1 === y2 || y < Math.min(y1, y2) || y >= Math.max(y1, y2)) continue;
      crossings.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  crossings.sort((a, b) => a - b);
  let best: [number, number] | undefined;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    if (!best || crossings[i + 1] - crossings[i] > best[1] - best[0]) best = [crossings[i], crossings[i + 1]];
  }
  return best ? [(best[0] + best[1]) / 2, y] : outer[0];
}

// the interior point of the geometry of a region: of its largest polygon
export function interiorPoint(geometry: Geometry | null | undefined): Position | undefined {
  if (geometry?.type === 'Polygon') return polygonInteriorPoint(geometry.coordinates);
  if (geometry?.type === 'MultiPolygon') {
    const largest = geometry.coordinates.reduce<Position[][] | undefined>(
      (a, b) => (!a || ringArea(b[0] ?? []) > ringArea(a[0] ?? []) ? b : a),
      undefined
    );
    return largest && polygonInteriorPoint(largest);
  }
  return undefined;
}

// the polygon of a box [west, south, east, north]
export const viewportBox = ([west, south, east, north]: number[]): Polygon =>
  polygon([
    [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ],
  ]).geometry;

// the interior point of the part of a region inside the box (undefined when none is in view)
export function visiblePoint(geometry: Geometry | null | undefined, box: Polygon): Position | undefined {
  if (geometry?.type !== 'Polygon' && geometry?.type !== 'MultiPolygon') return undefined;
  const [west, south] = box.coordinates[0][0];
  const [east, north] = box.coordinates[0][2];
  const xs = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flatMap((p) => p[0] ?? []);
  if (!xs.length) return undefined;
  const lngs = xs.map((c) => c[0]);
  const lats = xs.map((c) => c[1]);
  if (Math.min(...lngs) > east || Math.max(...lngs) < west || Math.min(...lats) > north || Math.max(...lats) < south) {
    return undefined;
  }
  const clipped = intersect(
    featureCollection([
      { type: 'Feature', properties: {}, geometry: geometry as Polygon | MultiPolygon },
      { type: 'Feature', properties: {}, geometry: box },
    ])
  );
  return clipped ? interiorPoint(clipped.geometry) : undefined;
}
