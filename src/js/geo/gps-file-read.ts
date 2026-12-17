// The reading of a GPS file (gps-file.ts): GPX, KML, FIT and TCX with the readers of js/geo/formats, GeoJSON without
// them. gps-file-input.ts imports this module when such a file comes, not before (the FIT reader is the heavy one).
import { readFit } from './formats/fit';
import { readGpx } from './formats/gpx';
import { readKml } from './formats/kml';
import { readTcx } from './formats/tcx';
import { type GpsFile, gpsFileOf, parseJsonObject, type ReadFeature, readGeoJson } from './gps-file';

type Reader = (content: string) => ReadFeature[];

// FIT is binary, TCX an XML format with nothing else in it: the extension or the content tells them apart
function readersFor(fileName: string, content: string | ArrayBuffer): Reader[] {
  if (typeof content !== 'string') return [readFit as unknown as Reader];
  const name = fileName.toLowerCase();
  if (name.endsWith('.tcx')) return [readTcx];
  if (name.endsWith('.kml')) return [readKml];
  return [readGpx, readKml, readTcx];
}

function readFeatures(reader: Reader, content: string | ArrayBuffer): ReadFeature[] {
  try {
    return reader(content as string);
  } catch {
    return [];
  }
}

/**
 * The tracks and waypoints of a GPS file, or null when it holds none. `content` is its text, or its bytes for a FIT
 * file.
 */
export function readGpsFile(fileName: string, content: string | ArrayBuffer): GpsFile | null {
  const json = typeof content === 'string' ? parseJsonObject(content) : undefined;
  if (json) return readGeoJson(fileName, json);
  // a JSON file that is not GeoJSON (its bytes, for a FIT file named so, go on)
  if (typeof content === 'string' && /\.(geo)?json$/i.test(fileName)) return null;
  for (const reader of readersFor(fileName, content)) {
    const file = gpsFileOf(fileName, readFeatures(reader, content));
    if (file) return file;
  }
  return null;
}
