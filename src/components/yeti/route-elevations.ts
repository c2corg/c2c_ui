// The elevations of the route, from the terrain model sampled in the browser (the tiles of the 3D relief): the route
// as it is, with the elevations it has none of filled in and the GPS spikes corrected (js/geo/elevation.ts)
import type { RouteLine } from './yetix-types';

import { DEM_ZOOM, fixGeometryElevations } from '@/js/geo/elevation';
import { fromLonLat, mapPositions, toLonLat } from '@/js/geo/projection';

type Sampler = Parameters<typeof fixGeometryElevations>[1];

export async function fixRouteElevations(lines: RouteLine[], sample?: Sampler) {
  const sampler: Sampler =
    sample ??
    (async (points) => {
      const { sampleTerrain } = await import('@/components/map/map-3d-terrain');
      return sampleTerrain(points, DEM_ZOOM);
    });
  // the correction works on web mercator, as the geometries of the API
  const { coordinates, ...stats } = await fixGeometryElevations(
    mapPositions(lines, (position) => fromLonLat(position)),
    sampler
  );
  return { lines: mapPositions(coordinates, (position) => toLonLat(position)) as RouteLine[], ...stats };
}
