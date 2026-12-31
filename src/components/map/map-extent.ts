// Extents ([west, south, east, north] or [minx, miny, maxx, maxy]) in whichever projection both sides are in
import type { Geometry } from 'geojson';

import type { Extent } from '@/js/geo/projection';

export const EMPTY_EXTENT: Extent = [Infinity, Infinity, -Infinity, -Infinity];

export const isFiniteExtent = (extent: number[] | null | undefined): extent is Extent =>
  !!extent && extent.filter(Number.isFinite).length === 4;

export const intersects = (a: Extent, b: Extent) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export const contains = (outer: Extent, inner: Extent) =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

export const extend = (a: Extent, b: Extent): Extent => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];

// the extent of a geometry in longitude, latitude
export function geometryExtent(geometry: Geometry): Extent {
  const extent: Extent = [...EMPTY_EXTENT];
  const visit = (positions: unknown): void => {
    if (Array.isArray(positions) && typeof positions[0] === 'number') {
      const [x, y] = positions as number[];
      extent[0] = Math.min(extent[0], x);
      extent[1] = Math.min(extent[1], y);
      extent[2] = Math.max(extent[2], x);
      extent[3] = Math.max(extent[3], y);
    } else if (Array.isArray(positions)) positions.forEach(visit);
  };
  visit((geometry as { coordinates?: unknown }).coordinates);
  return extent;
}
