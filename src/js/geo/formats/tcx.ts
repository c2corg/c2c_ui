// TCX (the activities of Garmin): the reader of the files, with the DOM of the browser (no library of maps). It gives
// the features of a file as gps-file.ts takes them (gpsFileOf): lines in [longitude, latitude, elevation, time in
// seconds], 0 where the file has none. It has the lenience of the OpenLayers reader it replaced: a file that is not
// TCX gives no feature. There is no writer: the app exports GPX and KML.
import type { ReadFeature } from '../gps-file';

import { parseXml, seconds } from './xml';

// the trackpoints of a track, null when it has less than two, or a point with no position
function tcxPoints(track: Element): number[][] | null {
  const points = Array.from(track.getElementsByTagName('Trackpoint'));
  if (points.length < 2) return null;
  const line: number[][] = [];
  for (const point of points) {
    const latitude = point.getElementsByTagName('LatitudeDegrees')[0]?.textContent;
    const longitude = point.getElementsByTagName('LongitudeDegrees')[0]?.textContent;
    if (!latitude || !longitude) return null;
    const altitude = point.getElementsByTagName('AltitudeMeters')[0]?.textContent;
    const time = point.getElementsByTagName('Time')[0]?.textContent;
    line.push([
      parseFloat(longitude),
      parseFloat(latitude),
      altitude ? parseFloat(altitude) : 0,
      time ? seconds(time) : 0,
    ]);
  }
  return line;
}

/** The tracks of the laps and of the courses of a TCX file: a feature each, a line, or several when it has many tracks */
export function readTcx(text: string): ReadFeature[] {
  const root = parseXml(text);
  if (root?.localName !== 'TrainingCenterDatabase') return [];
  const features: ReadFeature[] = [];
  for (const node of [...root.getElementsByTagName('Lap'), ...root.getElementsByTagName('Courses')]) {
    const lines = Array.from(node.getElementsByTagName('Track'))
      .map(tcxPoints)
      .filter((line): line is number[][] => !!line);
    if (!lines.length) continue;
    features.push({
      geometry:
        lines.length === 1
          ? { type: 'LineString', coordinates: lines[0] }
          : { type: 'MultiLineString', coordinates: lines },
    });
  }
  return features;
}
