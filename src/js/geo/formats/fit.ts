// FIT (the activities of Garmin, binary): the reader of the files, with the parser of @c2corg/fit-parser-extract-geometry.
// It gives the features of a file as gps-file.ts takes them (gpsFileOf): a line in [longitude, latitude, elevation, time
// in seconds], 0 where the file has none. There is no writer: the app exports GPX and KML.
//
// The parser is the heavy one: this module is only imported by gps-file-read.ts, itself loaded when a file comes.
import { extractGeometry } from '@c2corg/fit-parser-extract-geometry';

import type { ReadFeature } from '../gps-file';

/** The track of a FIT activity file (its bytes): one feature, with no name */
export function readFit(content: ArrayBuffer): ReadFeature[] {
  return [{ geometry: { type: 'LineString', coordinates: extractGeometry(new Uint8Array(content)) } }];
}
