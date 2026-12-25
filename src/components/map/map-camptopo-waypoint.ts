// The waypoint of the site for a point of the CampTopo map (the card of CampTopoFeatureSheet.vue): the one there already,
// or the form of a new one, filled from its url (prefill-from-query.ts)
import type { CampTopoFeature } from './map-camptopo-features';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// How far the waypoint of a point may be, in meters on the ground. OpenStreetMap and the site do not put a summit or a hut
// at quite the same place: one of its kind and name is taken for it much further than one of another name, which may as
// well be a neighbouring summit
export const SAME_NAME_METERS = 300;
export const NEARBY_METERS = 100;

// the types of waypoints one place may have been given, in OpenStreetMap or on the site
const HUT_TYPES = ['hut', 'gite', 'shelter', 'bivouac'];
const kinTypes = (type: string) => (HUT_TYPES.includes(type) ? HUT_TYPES : [type]);

// the words two writings of a name often differ by
const ARTICLES = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd']);
// without capitals, accents, punctuation and articles
const simplified = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !ARTICLES.has(word))
    .join(' ');

export interface WaypointAround {
  waypoint: C2cDocument;
  /** It has the name of the point too: it is that place. If not, it is only close to it */
  samePlace: boolean;
}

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

/**
 * The waypoint of the site for a point, among those of its kind: the nearest of its name within SAME_NAME_METERS, else
 * the nearest of any name within NEARBY_METERS
 */
export async function findWaypointAround(
  feature: CampTopoFeature,
  lang: string,
  signal?: AbortSignal
): Promise<WaypointAround | null> {
  const lonLat = feature.lonLat!;
  const [x, y] = fromLonLat(lonLat) as [number, number];
  // a meter of Web Mercator is shorter on the ground, away from the equator
  const scale = 1 / Math.cos((lonLat[1] * Math.PI) / 180);
  const bbox = [-1, -1, 1, 1].map((side, i) => Math.round((i % 2 ? y : x) + side * SAME_NAME_METERS * scale)).join(',');
  const types = kinTypes(feature.waypointType);
  const { data } = await (c2c.waypoint as DocumentService).getAll(
    { bbox, wtyp: types.join(','), limit: 100, pl: lang },
    signal
  );
  // in any of its languages
  const names = new Set(Object.values(feature.names).map(simplified).filter(Boolean));

  const around = (data.documents as C2cDocument[])
    .filter((waypoint) => types.includes(waypoint.waypoint_type!) && waypoint.geometry?.geom)
    .map((waypoint) => {
      const [waypointX, waypointY] = (JSON.parse(waypoint.geometry!.geom!) as { coordinates: [number, number] })
        .coordinates;
      return {
        waypoint,
        meters: Math.hypot(waypointX - x, waypointY - y) / scale,
        samePlace: !!waypoint.locales?.some((locale) => names.has(simplified(locale.title ?? ''))),
      };
    })
    .sort((a, b) => a.meters - b.meters);

  const found =
    around.find((item) => item.samePlace && item.meters <= SAME_NAME_METERS) ??
    around.find((item) => item.meters <= NEARBY_METERS);
  return found ? { waypoint: found.waypoint, samePlace: found.samePlace } : null;
}
