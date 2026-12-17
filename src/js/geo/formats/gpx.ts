// GPX: the reader of the files (the DOM of the browser, no library of maps) and the writer of the documents of the API
// (GeoJSON in EPSG:3857), as OpenLayers wrote them: a line is a GPX route, lines a GPX track, a point a GPX waypoint.
//
// The reader gives the features of a file as gps-file.ts takes them (gpsFileOf): a name and a point or lines, in
// [longitude, latitude, elevation, time in seconds], 0 where the file has none. It has the lenience of the OpenLayers
// reader it replaced: a file that is not GPX gives no feature, a point that is not a number is not a position.
import type { ReadFeature } from '../gps-file';

import {
  childText,
  children,
  element,
  type ExportedFeature,
  lonLat,
  nameElement,
  parseXml,
  seconds,
  type WriteOptions,
} from './xml';

// a trkpt, rtept or wpt: its position in attributes, its elevation and its time in children
function position(point: Element): number[] {
  return [
    parseFloat(point.getAttribute('lon') ?? '0'),
    parseFloat(point.getAttribute('lat') ?? '0'),
    parseFloat(childText(point, 'ele') ?? '') || 0,
    seconds(childText(point, 'time')),
  ];
}

/** The waypoints (a feature each), routes (a line) and tracks (a line per segment) of a GPX file, in its order */
export function readGpx(text: string): ReadFeature[] {
  const root = parseXml(text);
  if (root?.localName !== 'gpx') return [];
  const features: ReadFeature[] = [];
  for (const node of Array.from(root.children)) {
    const name = childText(node, 'name');
    if (node.localName === 'wpt') {
      features.push({ name, geometry: { type: 'Point', coordinates: position(node) } });
    } else if (node.localName === 'rte') {
      features.push({
        name,
        geometry: { type: 'LineString', coordinates: children(node, 'rtept').map(position) },
      });
    } else if (node.localName === 'trk') {
      features.push({
        name,
        geometry: {
          type: 'MultiLineString',
          coordinates: children(node, 'trkseg').map((segment) => children(segment, 'trkpt').map(position)),
        },
      });
    }
  }
  return features;
}

/** The MIME type of the files */
export const GPX_MIME = 'application/gpx+xml';

const GPX_OPEN =
  ' xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"' +
  ' xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd"' +
  ' version="1.1" creator="camptocamp.org"';

// seconds since 1970, as 2020-09-13T12:26:40Z
const dateTime = (time: number) => new Date(time * 1000).toISOString().replace(/\.\d+Z$/, 'Z');

function gpxPoint(tag: string, [lon, lat, ele, time]: number[], content = '') {
  const children =
    (ele !== undefined && ele !== 0 ? `<ele>${ele}</ele>` : '') +
    (time !== undefined && time !== 0 ? `<time>${dateTime(time)}</time>` : '');
  return element(tag, ` lat="${lat}" lon="${lon}"`, children + content);
}

export function writeGpx(features: ExportedFeature[], options: WriteOptions = {}): string {
  const content = features
    .map((feature) => {
      const { type, coordinates } = feature.geometry;
      if (type === 'Point') {
        return gpxPoint('wpt', lonLat(coordinates as number[], options), nameElement(feature));
      }
      if (type === 'LineString') {
        return `<rte>${nameElement(feature)}${lonLat(coordinates as number[][], options)
          .map((point) => gpxPoint('rtept', point))
          .join('')}</rte>`;
      }
      if (type === 'MultiLineString') {
        const segments = lonLat(coordinates as number[][][], options).map(
          (line) => `<trkseg>${line.map((point) => gpxPoint('trkpt', point)).join('')}</trkseg>`
        );
        return `<trk>${nameElement(feature)}${segments.join('')}</trk>`;
      }
      // GPX has no polygons
      return '';
    })
    .join('');
  return element('gpx', GPX_OPEN, content);
}
