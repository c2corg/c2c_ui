// Does the route leave the area Yeti covers? Some points of it are then out of what the risk is known for
import { booleanIntersects } from '@turf/boolean-intersects';
import { point } from '@turf/helpers';
import type { Geometry } from 'geojson';

import type { RouteLine } from './yetix-types';

import { fromLonLat, toLonLat } from '@/js/geo/projection';
import { simplify } from '@/js/geo/simplify';

// the lines are simplified (to this many metres) first, to compute faster
const TOLERANCE = 200;

// the first area is the one that matters, as before
export function routeIsOutOfExtent(lines: RouteLine[], areas: { geometry: Geometry }[]): boolean {
  if (!areas.length) return false;
  const area = { type: 'Feature' as const, properties: {}, geometry: areas[0].geometry };
  return lines.some((line) =>
    simplify(
      line.map((position) => fromLonLat(position)),
      TOLERANCE
    ).some((position) => !booleanIntersects(point(toLonLat(position)), area))
  );
}
