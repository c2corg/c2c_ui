// A GPS file given to Yeti (the file input of the route panel, a file dropped on the map) as its route
import { useYetixStore } from './yetix';
import yetixEvents from './yetix-events';
import type { RouteLine } from './yetix-types';

import { readFileContent, readGpsContent } from '@/js/geo/gps-file-input';
import { toast } from '@/js/toast';

type Translate = (text: string) => string;

// the lines of the route a GPS file gives: the lines of its tracks (the segments of a GPX track), of 2 positions or more
export async function readRoute(fileName: string, content: string | ArrayBuffer, $gettext: Translate) {
  const file = await readGpsContent(fileName, content).catch(() => null);
  const lines: RouteLine[] = (file?.tracks ?? [])
    .flatMap(({ geometry }) => (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates))
    .filter((line) => line.length >= 2)
    .map((line) => line.map(([lon, lat, ele]) => [lon, lat, ele ?? 0]));
  // The poles cannot be stored in Web Mercator.
  const valid = lines.every((line) =>
    line.every(([lon, lat, ele]) => Math.abs(lon) <= 180 && Math.abs(lat) < 90 && Number.isFinite(ele))
  );
  return valid && lines.length ? { lines, title: file?.tracks[0]?.name || $gettext('GPX file') } : null;
}

/**
 * Puts the route of a file in the store, and asks the map to fit to it. A file that cannot be read gives nothing; one
 * without a track (iOS lets any file be chosen) tells so, and the current route stays
 */
export async function importRouteFile(file: File, $gettext: Translate) {
  const Yetix = useYetixStore();
  const content = await readFileContent(file).catch(() => null);
  if (content === null) return false;
  const route = await readRoute(file.name, content, $gettext);
  if (!route) {
    toast({ message: $gettext('No data could be extracted from GPS file'), type: 'is-danger' });
    return false;
  }
  Yetix.setFeatures(route.lines);
  Yetix.setFeaturesTitle(route.title);
  // the map of the page listens
  yetixEvents.emit('fit-map-to-features');
  return true;
}
