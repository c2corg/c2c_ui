// The GPS files given by the user (a file input, a drop, a tracker activity, the track of an url) read as GPS files
// (gps-file.ts), the same way everywhere: the map of /map (MapTracksPanel.vue), the map of the edition forms
// (MapInputRow.vue, GpsFileUpload.vue). GeoJSON is read here; the other formats are read by gps-file-read.ts, loaded when
// such a file comes.
import { GPX_MIME } from './formats/gpx';
import { KML_MIME } from './formats/kml';
import { type GpsFile, parseJsonObject, readGeoJson } from './gps-file';

import type { Activity } from '@/js/apis/tracking-service';
import isIos from '@/js/is-ios';

const FIT_TYPE = 'application/vnd.ant.fit';

/**
 * The `accept` of the file inputs of GPS files. iOS turns these extensions into its file types, and has none for GPX
 * (nor FIT, TCX): its picker would grey out GPX files, and let only KML ones be chosen. There, any file can be chosen:
 * the map says when it holds no track.
 */
export const gpsFileAccept = (): string | undefined =>
  isIos()
    ? undefined
    : `.gpx,.kml,.fit,.tcx,.geojson,.json,${GPX_MIME},` +
      `${FIT_TYPE},${KML_MIME},application/vnd.garmin.tcx+xml,application/geo+json`;

/** A FIT file: binary, read as bytes, the others as text */
export const isFitFile = (file: File) => file.type === FIT_TYPE || file.name.toLowerCase().endsWith('.fit');

/** The content of a GPS file: its bytes for a FIT file, else its text */
export const readFileContent = (file: File): Promise<string | ArrayBuffer> =>
  isFitFile(file) ? file.arrayBuffer() : file.text();

/** The GPS file of the content of a file (its text, or the bytes of a FIT file), or null when it holds no data */
export async function readGpsContent(fileName: string, content: string | ArrayBuffer): Promise<GpsFile | null> {
  const json = typeof content === 'string' ? parseJsonObject(content) : undefined;
  if (json) return readGeoJson(fileName, json);
  const { readGpsFile } = await import('./gps-file-read');
  return readGpsFile(fileName, content);
}

/** The GPS file of a file chosen or dropped, or null when it holds no data or cannot be read */
export async function loadGpsFile(file: File): Promise<GpsFile | null> {
  let content: string | ArrayBuffer;
  try {
    content = await readFileContent(file);
  } catch {
    return null;
  }
  return readGpsContent(file.name, content);
}

/**
 * A track given to the edition map: a file (chosen or dropped), the text of a GPS file (the track of an url: GeoJSON in
 * degrees, GPX, KML), or the GeoJSON geometry of a tracker activity
 */
export type GpsInput = { file: File } | { text: string } | { geojson: unknown; activity?: Activity | null };

/** The GPS file of what is given to the edition map, or null when it holds no data */
export function readGpsInput(input: GpsInput): Promise<GpsFile | null> {
  if ('file' in input) return loadGpsFile(input.file);
  if ('text' in input) return readGpsContent('', input.text);
  return Promise.resolve(readGeoJson('', input.geojson));
}
