// What the code of the tracks asks of a geometry, in any projection: its lines, and the distance between two positions
// in longitude and latitude.

type GeoJsonGeometry = { type?: unknown; coordinates?: unknown };

/**
 * The lines of a LineString (one) or of a MultiLineString (each of them), as they are; none for another geometry (a
 * point, a polygon...) or no geometry
 */
export function lineCoordinates(geometry: GeoJsonGeometry | null | undefined): number[][][] {
  if (geometry?.type === 'LineString') return [geometry.coordinates as number[][]];
  if (geometry?.type === 'MultiLineString') return geometry.coordinates as number[][][];
  return [];
}

/** The mean radius of the earth (metres) */
export const EARTH_RADIUS = 6371008.8;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The distance between two [longitude, latitude] positions, in metres (haversine: the earth as a sphere) */
export function distance(a: number[], b: number[]): number {
  const dLat = radians(b[1] - a[1]);
  const dLon = radians(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a[1])) * Math.cos(radians(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The bearing from a to b, both [longitude, latitude] positions: degrees from 0 (included) to 360, north = 0, clockwise */
export function bearing(a: number[], b: number[]): number {
  const dLon = radians(b[0] - a[0]);
  const y = Math.sin(dLon) * Math.cos(radians(b[1]));
  const x =
    Math.cos(radians(a[1])) * Math.sin(radians(b[1])) -
    Math.sin(radians(a[1])) * Math.cos(radians(b[1])) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
