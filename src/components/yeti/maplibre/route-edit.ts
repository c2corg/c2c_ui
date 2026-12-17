// The route of Yeti, and the geometry the shared editor of C2cMap edits (track-editor.ts, the `edit` prop): the one is
// lines of [longitude, latitude, elevation] (0 where the elevation is unknown), the other positions
// [longitude, latitude, elevation, time] with NaN where unknown
import type { Position } from 'geojson';

import type { RouteLine } from '@/components/yeti/yetix-types';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';

// the editor needs 2 positions for a line
const MIN_POSITIONS = 2;

export function routeToEditGeometry(lines: RouteLine[]): EditGeometry {
  return {
    point: null,
    lines: lines.map((line) =>
      line.map(([lon, lat, elevation]) => [lon, lat, elevation ? elevation : NaN, NaN] as Position)
    ),
  };
}

export function editGeometryToRoute({ lines }: EditGeometry): RouteLine[] {
  return lines
    .filter((line) => line.length >= MIN_POSITIONS)
    .map((line) => line.map(([lon, lat, elevation]) => [lon, lat, Number.isFinite(elevation) ? elevation : 0]));
}

// the lines of a GeoJSON geometry (in degrees) as lines of the route: the chunks of 2 positions or more
export function routeLinesOf(geometry: { type: string; coordinates: unknown } | null | undefined): RouteLine[] {
  const lines =
    geometry?.type === 'LineString'
      ? [geometry.coordinates as number[][]]
      : geometry?.type === 'MultiLineString'
        ? (geometry.coordinates as number[][][])
        : [];
  return lines
    .filter((line) => line.length >= MIN_POSITIONS)
    .map((line) => line.map(([lon, lat, elevation]) => [lon, lat, elevation || 0]));
}

// west, south, east, north of the route, or null without it
export function routeBounds(lines: RouteLine[]): [number, number, number, number] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  // a loop: a track of hundreds of thousands of positions is too long for the arguments of Math.min
  for (const line of lines) {
    for (const [lon, lat] of line) {
      if (lon < west) west = lon;
      if (lon > east) east = lon;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
  }
  return west === Infinity ? null : [west, south, east, north];
}
