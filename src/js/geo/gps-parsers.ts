// The readers of the GPS files that are not GeoJSON: GPX, KML, TCX and FIT, with the DOM of the browser (no library of
// maps). Each gives the features of a file as gps-file.ts takes them (gpsFileOf): a name and a point or lines, in
// [longitude, latitude, elevation, time in seconds], 0 where the file has none. A feature with a geometry gps-file.ts
// does not keep (a polygon, a collection) has none here. They have the lenience of the readers of OpenLayers that they
// replace: a file that is not of their format gives no feature, a point that is not a number is not a position.
import { extractGeometry } from '@c2corg/fit-parser-extract-geometry';

import type { ReadFeature } from './gps-file';

const parseXml = (text: string): Element | null => {
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  return root ?? null;
};

const children = (node: Element, name: string): Element[] =>
  Array.from(node.children).filter((n) => n.localName === name);

// the text of the last child of that name (the last one wins, as in the readers of OpenLayers)
const childText = (node: Element, name: string): string | undefined =>
  children(node, name).at(-1)?.textContent ?? undefined;

// seconds since the Unix epoch of a date, 0 when it is none
const seconds = (date: string | undefined) => {
  const time = Date.parse(date ?? '') / 1000;
  return Number.isNaN(time) ? 0 : time;
};

// ---------------------------------------------------------------------------------------------------------------- GPX

// a trkpt, rtept or wpt: its position in attributes, its elevation and its time in children
function gpxPosition(point: Element): number[] {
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
      features.push({ name, geometry: { type: 'Point', coordinates: gpxPosition(node) } });
    } else if (node.localName === 'rte') {
      features.push({
        name,
        geometry: { type: 'LineString', coordinates: children(node, 'rtept').map(gpxPosition) },
      });
    } else if (node.localName === 'trk') {
      features.push({
        name,
        geometry: {
          type: 'MultiLineString',
          coordinates: children(node, 'trkseg').map((segment) => children(segment, 'trkpt').map(gpxPosition)),
        },
      });
    }
  }
  return features;
}

// ---------------------------------------------------------------------------------------------------------------- KML

const NUMBER = '[+\\-]?\\d*\\.?\\d+(?:e[+\\-]?\\d+)?';
// "lon,lat" or "lon,lat,elevation", one tuple after the other, the way KML writes them (spaces around the commas are
// tolerated, as the specification asks for none)
const TUPLE = new RegExp(`^\\s*(${NUMBER}),(${NUMBER})(?:\\s+|,|$)(?:(${NUMBER})(?:\\s+|$))?\\s*`, 'i');

/** The [lon, lat, elevation] tuples of the text of <coordinates>, undefined when it holds something else */
function kmlCoordinates(text: string): number[][] | undefined {
  let rest = text.replace(/\s*,\s*/g, ',');
  const tuples: number[][] = [];
  for (let match = TUPLE.exec(rest); match; match = TUPLE.exec(rest)) {
    tuples.push([parseFloat(match[1]), parseFloat(match[2]), match[3] ? parseFloat(match[3]) : 0, 0]);
    rest = rest.slice(match[0].length);
  }
  return rest === '' ? tuples : undefined;
}

const kmlTuples = (node: Element) => kmlCoordinates(childText(node, 'coordinates') ?? '');

// a gx:Track: a gx:coord ("lon lat elevation") for each when, the ones with a missing or invalid coordinate left out
function readGxTrack(node: Element): number[][] {
  const coords = children(node, 'coord').map((c) => (c.textContent ?? '').trim().split(/\s+/));
  const whens = children(node, 'when');
  const line: number[][] = [];
  for (let i = 0; i < Math.min(coords.length, whens.length); i++) {
    const [lon, lat, elevation] = coords[i].map(parseFloat);
    if (coords[i].length === 3 && [lon, lat, elevation].every(Number.isFinite)) {
      line.push([lon, lat, elevation, seconds(whens[i].textContent ?? '')]);
    }
  }
  return line;
}

type Geometry = ReadFeature['geometry'];

// what a node of a Placemark draws, undefined when it is no geometry that gps-file.ts keeps
function kmlGeometry(node: Element): Geometry {
  switch (node.localName) {
    case 'Point': {
      const tuples = kmlTuples(node);
      return tuples && { type: 'Point', coordinates: tuples[0] ?? [] };
    }
    case 'LineString': {
      const tuples = kmlTuples(node);
      return tuples && { type: 'LineString', coordinates: tuples };
    }
    case 'Track':
      return { type: 'LineString', coordinates: readGxTrack(node) };
    case 'MultiTrack':
      return { type: 'MultiLineString', coordinates: children(node, 'Track').map(readGxTrack) };
    case 'MultiGeometry': {
      // only lines make a geometry (the other kinds make a collection, or a multi point or polygon: no track)
      const parts = Array.from(node.children).filter(
        (part) =>
          ['LineString', 'LinearRing', 'MultiGeometry', 'Point', 'Polygon'].includes(part.localName) &&
          (part.localName !== 'LineString' || kmlTuples(part))
      );
      return parts.length && parts.every((part) => part.localName === 'LineString')
        ? { type: 'MultiLineString', coordinates: parts.map((part) => kmlTuples(part)!) }
        : undefined;
    }
    // polygons, rings: not tracks
    default:
      return undefined;
  }
}

const KML_GEOMETRIES = ['Point', 'LineString', 'LinearRing', 'Polygon', 'MultiGeometry', 'Track', 'MultiTrack'];

/** The placemarks of a KML file, wherever they are in its documents and folders, in its order */
export function readKml(text: string): ReadFeature[] {
  const root = parseXml(text);
  const features: ReadFeature[] = [];
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (child.localName === 'Placemark') {
        // the last geometry of the placemark is the one drawn
        const geometry = Array.from(child.children)
          .filter((n) => KML_GEOMETRIES.includes(n.localName))
          .at(-1);
        features.push({ name: childText(child, 'name'), geometry: geometry && kmlGeometry(geometry) });
      } else if (child.localName === 'Document' || child.localName === 'Folder') {
        walk(child);
      }
    }
  };
  if (root?.localName === 'kml') walk(root);
  return features;
}

// ---------------------------------------------------------------------------------------------------------------- TCX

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

// ---------------------------------------------------------------------------------------------------------------- FIT

/** The track of a FIT activity file (its bytes): one feature, with no name */
export function readFit(content: ArrayBuffer): ReadFeature[] {
  return [{ geometry: { type: 'LineString', coordinates: extractGeometry(new Uint8Array(content)) } }];
}
