// The elevations of the route, from the terrain model sampled in the browser (the tiles of the 3D relief): the route
// as it is, with the elevations it has none of filled in and the GPS spikes corrected (js/geo/elevation.ts)
import type { RouteLine } from './yetix-types';

import { DEM_ZOOM, fixElevations } from '@/js/geo/elevation';

type Sampler = (points: [number, number][]) => Promise<ArrayLike<number>>;

export async function fixRouteElevations(lines: RouteLine[], sample?: Sampler) {
  const sampler: Sampler =
    sample ??
    (async (points) => {
      const { sampleTerrain } = await import('@/components/map/map-3d-terrain');
      return sampleTerrain(points, DEM_ZOOM);
    });
  const positions = lines.flat();
  const dem = Array.from(await sampler(positions.map(([lon, lat]) => [lon, lat])));
  if (!dem.some(Number.isFinite)) throw new Error('The terrain model has no elevation for this route');
  const { elevations, filled } = fixElevations(
    positions.map((position) => position[2]),
    dem
  );
  let index = 0;
  const corrected = lines.map((line) =>
    line.map((position) => {
      const i = index++;
      return Number.isFinite(dem[i]) ? [position[0], position[1], elevations[i]] : position;
    })
  );
  return { lines: corrected, filled: filled && dem.length === positions.length && dem.every(Number.isFinite) };
}
