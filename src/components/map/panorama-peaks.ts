// The summits and passes of camptocamp around a point, to name in the panorama (MapPanorama.vue)

import { NAMES_RADIUS, type Peak } from './panorama';

import c2c from '@/js/apis/c2c';
import { fromLonLat, toLonLat } from '@/js/geo/projection';

// the peaks named: within NAMES_RADIUS
export const PEAKS_RADIUS = NAMES_RADIUS;

/** A waypoint of the API, as listed or associated to a document */
export type Waypoint = {
  document_id: number;
  waypoint_type?: string;
  elevation?: number | null;
  locales?: { title?: string | null }[];
  geometry?: { geom?: string | null } | null;
};

/** The peak of a waypoint of the API, null without a position or a name */
export function peakOf(waypoint: Waypoint): Peak | null {
  const title = waypoint.locales?.[0]?.title;
  const geom = waypoint.geometry?.geom;
  if (!title || !geom) return null;
  const { coordinates } = JSON.parse(geom) as { coordinates: number[] };
  const [lon, lat] = toLonLat(coordinates);
  return {
    id: waypoint.document_id,
    title,
    type: waypoint.waypoint_type ?? 'summit',
    elevation: waypoint.elevation ?? null,
    lon,
    lat,
  };
}

// the box of `radius` (m) around [lon, lat], in the projection of the API
function boxAround(lon: number, lat: number, radius: number): string {
  const degrees = radius / 111_195;
  const [west, south] = fromLonLat([lon - degrees / Math.cos((lat * Math.PI) / 180), lat - degrees]);
  const [east, north] = fromLonLat([lon + degrees / Math.cos((lat * Math.PI) / 180), lat + degrees]);
  return [west, south, east, north].map(Math.round).join(',');
}

/** The summits and passes within `radius` (m) of [lon, lat], their titles in `lang` when they have one */
export async function fetchPeaks(lon: number, lat: number, lang: string, radius = PEAKS_RADIUS): Promise<Peak[]> {
  const { data } = await c2c.getMapPeaks({ bbox: boxAround(lon, lat, radius), pl: lang });
  return data.peaks
    .filter(([, , , , , title]) => title)
    .map(([id, type, elevation, peakLon, peakLat, title]) => ({
      id,
      type,
      elevation,
      lon: peakLon,
      lat: peakLat,
      title: title!,
    }));
}
