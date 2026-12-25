// The waypoint of the site for a point of the CampTopo map (the card of CampTopoFeatureSheet.vue): the one there already,
// or the form of a new one, filled from its url (prefill-from-query.ts)
import type { CampTopoFeature } from './map-camptopo-features';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// a waypoint this close to the point, in meters on the ground, is taken for it: OpenStreetMap and the site do not put a
// summit or a hut at quite the same place
export const SAME_WAYPOINT_METERS = 50;

/** The form of a new waypoint of the type of a point, with its name, elevation and place */
export function newWaypointLocation(feature: CampTopoFeature, title: string | null, lang: string) {
  const [lon, lat] = feature.lonLat!;
  return {
    name: 'waypoint-add',
    params: { lang },
    query: {
      waypoint_type: feature.waypointType,
      ...(title && { title }),
      ...(feature.elevation !== null && { elevation: String(feature.elevation) }),
      // six decimals: within a meter
      lon: lon.toFixed(6),
      lat: lat.toFixed(6),
    },
  };
}

/** The waypoint nearest to a place, if one is within SAME_WAYPOINT_METERS of it, of any type */
export async function findWaypointAt(
  lonLat: [number, number],
  lang: string,
  signal?: AbortSignal
): Promise<C2cDocument | null> {
  const [x, y] = fromLonLat(lonLat) as [number, number];
  // a meter of Web Mercator is shorter on the ground, away from the equator
  const reach = SAME_WAYPOINT_METERS / Math.cos((lonLat[1] * Math.PI) / 180);
  const bbox = [x - reach, y - reach, x + reach, y + reach].map(Math.round).join(',');
  const { data } = await (c2c.waypoint as DocumentService).getAll({ bbox, limit: 30, pl: lang }, signal);

  let nearest: C2cDocument | null = null;
  let shortest = reach;
  for (const waypoint of data.documents as C2cDocument[]) {
    // a virtual waypoint is not a place
    if (waypoint.waypoint_type === 'virtual' || !waypoint.geometry?.geom) continue;
    const [waypointX, waypointY] = (JSON.parse(waypoint.geometry.geom) as { coordinates: [number, number] })
      .coordinates;
    const away = Math.hypot(waypointX - x, waypointY - y);
    if (away <= shortest) {
      nearest = waypoint;
      shortest = away;
    }
  }
  return nearest;
}
