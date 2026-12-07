// The reading of a GPS file (gps-file.ts): the formats of the forms of the documents (OlMap.vue), GPX, KML, GeoJSON,
// FIT and TCX, read by OpenLayers. This module pulls OpenLayers in: the map imports it when a file comes, not before.
import type Feature from 'ol/Feature';
import type FeatureFormat from 'ol/format/Feature';
import GPX from 'ol/format/GPX';
import GeoJSON from 'ol/format/GeoJSON';
import KML from 'ol/format/KML';
import type SimpleGeometry from 'ol/geom/SimpleGeometry';

import { type GpsFile, type GpsTrack, type GpsWaypoint, newId, nextColor } from './gps-file';

import { FIT } from '@/js/fit/FIT';
import { TCX } from '@/js/tcx/TCX';

// [lon, lat, elevation, time] from what the layout of OpenLayers gives: XY, XYZ, XYM (a time without elevation), XYZM
function position(coordinate: number[], layout: string): number[] {
  const [lon, lat] = coordinate;
  const elevation = layout.includes('Z') ? coordinate[2] : 0;
  const time = layout === 'XYM' ? coordinate[2] : layout === 'XYZM' ? coordinate[3] : 0;
  return [lon, lat, elevation || 0, time || 0];
}

// FIT and TCX are binary or XML formats with nothing else in them: the extension or the content tells them apart
function formatsFor(fileName: string, content: string | ArrayBuffer): FeatureFormat[] {
  if (typeof content !== 'string') return [new FIT()];
  const name = fileName.toLowerCase();
  const all = [new GPX(), new KML({ extractStyles: false, showPointNames: false }), new GeoJSON(), new TCX()];
  if (name.endsWith('.tcx')) return [new TCX()];
  if (name.endsWith('.kml')) return [all[1]];
  if (name.endsWith('.geojson') || name.endsWith('.json')) return [all[2]];
  return all;
}

function readFeatures(format: FeatureFormat, content: string | ArrayBuffer): Feature[] {
  try {
    // no featureProjection: the coordinates stay in degrees
    return format.readFeatures(content) as Feature[];
  } catch {
    return [];
  }
}

const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, '') || fileName;

/**
 * The tracks and waypoints of a GPS file, or null when it holds none. `content` is its text, or its bytes for a FIT
 * file.
 */
export function readGpsFile(fileName: string, content: string | ArrayBuffer): GpsFile | null {
  for (const format of formatsFor(fileName, content)) {
    const features = readFeatures(format, content);
    const tracks: GpsTrack[] = [];
    const waypoints: GpsWaypoint[] = [];
    features.forEach((feature, index) => {
      const geometry = feature.getGeometry() as SimpleGeometry | undefined;
      if (!geometry) return;
      const type = geometry.getType();
      // the points and lines, not the polygons nor the collections (which have no layout)
      if (type !== 'Point' && type !== 'LineString' && type !== 'MultiLineString') return;
      const layout = geometry.getLayout();
      // a GeoJSON property can be anything: a number, an object...
      const rawName: unknown = feature.get('name');
      const name = typeof rawName === 'string' ? rawName.trim() : '';
      if (type === 'Point') {
        waypoints.push({ name, coordinates: position(geometry.getCoordinates() as number[], layout) });
      } else if (type === 'LineString' || type === 'MultiLineString') {
        const lines = (type === 'LineString' ? [geometry.getCoordinates()] : geometry.getCoordinates()) as number[][][];
        const kept = lines
          .map((line) => line.map((coordinate) => position(coordinate, layout)))
          // an empty segment (<trkseg/>), or a line of a single point: nothing to draw
          .filter((line) => line.length > 1);
        if (!kept.length) return;
        tracks.push({
          id: newId(),
          name: name || `${baseName(fileName)}${features.length > 1 ? ` (${index + 1})` : ''}`,
          geometry:
            type === 'LineString'
              ? { type: 'LineString', coordinates: kept[0] }
              : { type: 'MultiLineString', coordinates: kept },
          color: nextColor(),
          visible: true,
        });
      }
    });
    if (tracks.length || waypoints.length) {
      return { id: newId(), name: fileName, tracks, waypoints, visible: true, added: Date.now() };
    }
  }
  return null;
}
