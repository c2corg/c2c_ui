// A route or an outing of the site as a GPS file of the panel of /map ("Add to my tracks"): its track, read from the
// full document (the geometry of the map's lists is 2D and simplified), in longitude and latitude. A ski route of the map
// (winter-route.ts) too.
import { type GpsFile, readGeoJson } from './gps-file';
import { geometryToLonLat } from './projection';

import { winterRouteKey } from '@/components/map/winter-route';
import type { WinterRoute } from '@/components/yeti/yetix-types';

type DocumentWithTrack = {
  type?: string;
  document_id?: number;
  geometry?: { geom_detail?: string | null } | null;
};

/** What `GpsFile.source` says of a document: the same one is not added twice */
export const documentSource = (document: Pick<DocumentWithTrack, 'type' | 'document_id'>) =>
  `${document.type}${document.document_id}`;

/** Whether the document has a track to take (the full document, not the one of a list) */
export const hasGpsTrack = (document: DocumentWithTrack | null | undefined) => !!document?.geometry?.geom_detail;

/**
 * The GPS file of a document's track (EPSG:3857, as the API keeps it), named after `title`, or null when it has no
 * track. Its elevations are 0 where the document has none (a route drawn by hand often has none).
 */
export function documentGpsFile(document: DocumentWithTrack, title: string): GpsFile | null {
  if (!hasGpsTrack(document)) return null;
  let file: GpsFile | null;
  try {
    // "null" parses, and has no geometry to convert
    file = readGeoJson(title, geometryToLonLat(JSON.parse(document.geometry!.geom_detail!)));
  } catch {
    return null;
  }
  if (!file?.tracks.length) return null;
  // the title is a name, not a file name: no extension to cut
  file.tracks.forEach((track) => (track.name = title));
  file.waypoints = [];
  file.source = documentSource(document);
  return file;
}

export const winterRouteSource = (route: WinterRoute) => `winter-route-${winterRouteKey(route)}`;

/** The GPS file of a ski route (its geometry in longitude and latitude), named `title`, or null when it has no line */
export function winterRouteGpsFile(route: WinterRoute, title: string): GpsFile | null {
  const file = readGeoJson(title, route.geometry);
  if (!file?.tracks.length) return null;
  file.tracks.forEach((track) => (track.name = title));
  file.waypoints = [];
  file.source = winterRouteSource(route);
  return file;
}
