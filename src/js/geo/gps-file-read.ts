// The reading of a GPS file (gps-file.ts): GPX, KML, FIT and TCX read by OpenLayers, GeoJSON without it. This module
// pulls OpenLayers in: gps-file-input.ts imports it when such a file comes, not before.
import type Feature from 'ol/Feature';
import type FeatureFormat from 'ol/format/Feature';
import GPX from 'ol/format/GPX';
import KML from 'ol/format/KML';
import type SimpleGeometry from 'ol/geom/SimpleGeometry';

import { type GpsFile, gpsFileOf, parseJsonObject, type ReadFeature, readGeoJson } from './gps-file';

import { FIT } from '@/js/fit/FIT';
import { TCX } from '@/js/tcx/TCX';

// [lon, lat, elevation, time] from what the layout of OpenLayers gives: XY, XYZ, XYM (a time without elevation), XYZM
function position(coordinate: number[], layout: string): number[] {
  const [lon, lat] = coordinate;
  const elevation = layout.includes('Z') ? coordinate[2] : 0;
  const time = layout === 'XYM' ? coordinate[2] : layout === 'XYZM' ? coordinate[3] : 0;
  return [lon, lat, elevation || 0, time || 0];
}

// FIT is binary, TCX an XML format with nothing else in it: the extension or the content tells them apart
function formatsFor(fileName: string, content: string | ArrayBuffer): FeatureFormat[] {
  if (typeof content !== 'string') return [new FIT()];
  const name = fileName.toLowerCase();
  const kml = new KML({ extractStyles: false, showPointNames: false });
  if (name.endsWith('.tcx')) return [new TCX()];
  if (name.endsWith('.kml')) return [kml];
  return [new GPX(), kml, new TCX()];
}

function readFeatures(format: FeatureFormat, content: string | ArrayBuffer): Feature[] {
  try {
    // no featureProjection: the coordinates stay in degrees
    return format.readFeatures(content) as Feature[];
  } catch {
    return [];
  }
}

// a feature of OpenLayers as gps-file.ts reads it: its points and lines in [lon, lat, elevation, time], not the
// polygons nor the collections (which have no layout)
function readFeature(feature: Feature): ReadFeature {
  const name: unknown = feature.get('name');
  const geometry = feature.getGeometry() as SimpleGeometry | undefined;
  const type = geometry?.getType();
  if (!geometry || (type !== 'Point' && type !== 'LineString' && type !== 'MultiLineString')) return { name };
  const layout = geometry.getLayout();
  const read = (line: number[][]) => line.map((coordinate) => position(coordinate, layout));
  const coordinates =
    type === 'Point'
      ? position(geometry.getCoordinates() as number[], layout)
      : type === 'LineString'
        ? read(geometry.getCoordinates() as number[][])
        : (geometry.getCoordinates() as number[][][]).map(read);
  return { name, geometry: { type, coordinates } };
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
  for (const format of formatsFor(fileName, content)) {
    const file = gpsFileOf(fileName, readFeatures(format, content).map(readFeature));
    if (file) return file;
  }
  return null;
}
