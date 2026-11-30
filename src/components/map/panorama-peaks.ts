// The summits and passes of camptocamp around a point, to name in the panorama (MapPanorama.vue)

import type { Peak } from './panorama';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat, toLonLat } from '@/js/geo/projection';

// the peaks named: up to this distance (m), at most PAGES pages of the API (the API gives 500 documents a page)
export const PEAKS_RADIUS = 30_000;
const PAGE = 500;
const PAGES = 6;

type Waypoint = {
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

/**
 * The summits and passes within `radius` (m) of [lon, lat], their titles in `lang` when they have one: from the short
 * answer of the API made for it (one request, about ten times lighter), else from the listing of the waypoints (an API
 * without it, until it is deployed)
 */
export async function fetchPeaks(lon: number, lat: number, lang: string, radius = PEAKS_RADIUS): Promise<Peak[]> {
  const bbox = boxAround(lon, lat, radius);
  try {
    const { data } = await c2c.getMapPeaks({ bbox, pl: lang });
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
  } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status !== 404) throw error;
  }
  return fetchPeaksFromListing(bbox, lang);
}

async function fetchPeaksFromListing(bbox: string, lang: string): Promise<Peak[]> {
  const peaks: Peak[] = [];
  for (let page = 0; page < PAGES; page++) {
    const { data } = await (c2c.waypoint as DocumentService).getAll({
      bbox,
      wtyp: 'summit,pass',
      limit: PAGE,
      offset: page * PAGE,
      pl: lang,
    });
    for (const waypoint of data.documents as Waypoint[]) {
      const peak = peakOf(waypoint);
      if (peak) peaks.push(peak);
    }
    if ((page + 1) * PAGE >= data.total) break;
  }
  return peaks;
}
