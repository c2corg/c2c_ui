// KML: the reader of the files (the DOM of the browser, no library of maps) and the writer of the documents of the API
// (GeoJSON in EPSG:3857), as OpenLayers wrote them.
//
// The reader gives the features of a file as gps-file.ts takes them (gpsFileOf): a name and a point or lines, in
// [longitude, latitude, elevation, time in seconds], 0 where the file has none. A feature with a geometry gps-file.ts
// does not keep (a polygon, a collection) has none. It has the lenience of the OpenLayers reader it replaced: a file
// that is not KML gives no feature, a coordinate that is not a number makes no geometry.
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

/** The MIME type of the files */
export const KML_MIME = 'application/vnd.google-earth.kml+xml';

const KML_OPEN =
  ' xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"' +
  ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"' +
  ' xsi:schemaLocation="http://www.opengis.net/kml/2.2 https://developers.google.com/kml/schema/kml22gx.xsd"';

// x,y and the elevation, not the time
const writeCoordinates = (points: number[][]) =>
  `<coordinates>${points.map((point) => point.slice(0, 3).join(',')).join(' ')}</coordinates>`;
const writeLine = (points: number[][]) => `<LineString>${writeCoordinates(points)}</LineString>`;
const writePolygon = ([outer, ...inners]: number[][][]) =>
  `<Polygon><outerBoundaryIs><LinearRing>${writeCoordinates(outer)}</LinearRing></outerBoundaryIs>` +
  inners
    .map((inner) => `<innerBoundaryIs><LinearRing>${writeCoordinates(inner)}</LinearRing></innerBoundaryIs>`)
    .join('') +
  '</Polygon>';

function writeGeometry({ type, coordinates }: ExportedFeature['geometry']): string {
  switch (type) {
    case 'Point':
      return `<Point>${writeCoordinates([coordinates as number[]])}</Point>`;
    case 'LineString':
      return writeLine(coordinates as number[][]);
    case 'Polygon':
      return writePolygon(coordinates as number[][][]);
    case 'MultiLineString':
      return `<MultiGeometry>${(coordinates as number[][][]).map(writeLine).join('')}</MultiGeometry>`;
    case 'MultiPolygon':
      return `<MultiGeometry>${(coordinates as number[][][][]).map(writePolygon).join('')}</MultiGeometry>`;
    default:
      return '';
  }
}

export function writeKml(features: ExportedFeature[], options: WriteOptions = {}): string {
  const placemarks = features.map(
    (feature) =>
      `<Placemark>${nameElement(feature)}${writeGeometry({ ...feature.geometry, coordinates: lonLat(feature.geometry.coordinates, options) })}</Placemark>`
  );
  const content = placemarks.length > 1 ? `<Document>${placemarks.join('')}</Document>` : placemarks.join('');
  return element('kml', KML_OPEN, content);
}
