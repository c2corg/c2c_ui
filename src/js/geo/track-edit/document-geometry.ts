// The geometry of a document (the API: GeoJSON strings in EPSG:3857) as the geometry editor takes it (track-ops.ts, in
// longitude and latitude), and back; and the lines of a GPS file as the track of a document. What the edition map of
// OpenLayers did before, without OpenLayers. And the tracks of the GPS files of /map (gps-file.ts) to edit, and back.
import { distance } from '../geometry';
import type { GpsTrack } from '../gps-file';
import { geometryFromLonLat, geometryToLonLat, toLonLat, fromLonLat } from '../projection';
import { byStartTime, endTime, startTime } from '../track-time';

import {
  type EditGeometry,
  type GeometryOptions,
  type Line,
  linesGeometry,
  linesOf,
  normalizePosition,
} from './track-ops';

type DocumentGeometry = { geom?: string | null; geom_detail?: string | null };
type EditedDocument = { type?: string; geometry?: DocumentGeometry | null };

/**
 * What the edition map lets change in a document: its point (not for an area), its lines. The point of an outing, its
 * georef, is moved but never placed by a click nor deleted: the API always gives it one (the middle of its track, or
 * the routes')
 */
export function editableParts(document: EditedDocument, geomDetailEditable: boolean) {
  return {
    pointEditable: document.type !== 'a',
    pointRequired: document.type === 'o',
    linesEditable: geomDetailEditable,
  };
}

/** The geometry of a document, to edit */
export function documentEditGeometry(document: EditedDocument): EditGeometry {
  const { geom, geom_detail: detail } = document.geometry ?? {};
  const point = geom ? (toLonLat(JSON.parse(geom).coordinates as number[]).slice(0, 2) as number[]) : null;
  const { lines, polygons } = linesOf(detail ? geometryToLonLat(JSON.parse(detail)) : null);
  // an area without its polygon yet: rings to draw
  const closed = polygons ?? (document.type === 'a' ? [] : undefined);
  return { point, lines, ...(closed ? { polygons: closed } : {}) };
}

/** A position at a fraction of the length of a line */
export function positionAlong(line: Line, fraction: number): number[] {
  const lengths = line.slice(1).map((position, i) => distance(line[i], position));
  let rest = lengths.reduce((a, b) => a + b, 0) * fraction;
  for (let i = 0; i < lengths.length; i++) {
    if (rest <= lengths[i] && lengths[i] > 0) {
      const t = rest / lengths[i];
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
    }
    rest -= lengths[i];
  }
  return line[line.length - 1].slice(0, 2);
}

/**
 * The document geometry (geom, geom_detail) of an edited geometry, in EPSG:3857, the point in 2D. A document with a
 * line and no point gets the middle of its first line, as before. When its point is not editable (an outing, an area),
 * `geom` is only given for that (undefined: left as it is).
 */
export function documentGeometryOf(
  geometry: EditGeometry,
  {
    pointEditable = true,
    pointRequired = false,
    currentPoint = null,
    ...options
  }: GeometryOptions & { pointEditable?: boolean; pointRequired?: boolean; currentPoint?: string | null } = {}
): { geom?: string | null; geom_detail: string | null } {
  const lines = linesGeometry(geometry, options);
  const detail = lines ? JSON.stringify(geometryFromLonLat(lines as never)) : null;
  const firstLine = geometry.polygons ? undefined : geometry.lines.find((line) => line.length > 1);
  const middle = firstLine ? positionAlong(firstLine, 0.5) : null;
  const pointText = (point: number[]) => JSON.stringify({ type: 'Point', coordinates: fromLonLat(point.slice(0, 2)) });
  if (!pointEditable) {
    return currentPoint || !middle ? { geom_detail: detail } : { geom: pointText(middle), geom_detail: detail };
  }
  // a required point (the georef of an outing) is never emptied: the editor without one leaves the document's
  if (pointRequired && !geometry.point && currentPoint) return { geom_detail: detail };
  const point = geometry.point ?? middle;
  return { geom: point ? pointText(point) : null, geom_detail: detail };
}

/**
 * GPS often have a bad elevation (0) for some of the points: a point without one takes the elevation of the nearest
 * point with one, if it is less than 100 m away (as the edition map of OpenLayers did)
 */
export function cleanZeroElevations(line: Line): Line {
  const good = (position: number[]) => Number.isFinite(position[2]) && position[2] !== 0;
  if (!line.some(good)) return line;
  // the nearest position with an elevation after each one (as read), and the nearest one before it with one, repaired
  // ones included (what the edition map of OpenLayers did), in one pass each
  const forward: number[] = [];
  let next = -1;
  for (let i = line.length - 1; i >= 0; i--) {
    if (good(line[i])) next = i;
    forward[i] = next;
  }
  const cleaned = line.map((position) => [...position]);
  let before = -1;
  cleaned.forEach((position, i) => {
    if (!good(position)) {
      const distanceForward = forward[i] >= 0 ? distance(position, cleaned[forward[i]]) : Infinity;
      const distanceBackward = before >= 0 ? distance(position, cleaned[before]) : Infinity;
      if (distanceForward > 100 && distanceBackward > 100) return;
      position[2] = cleaned[distanceForward < distanceBackward ? forward[i] : before][2];
    }
    before = i;
  });
  return cleaned;
}

const withoutClosing = (line: Line) => {
  const [first, last] = [line[0], line[line.length - 1]];
  return line.length > 2 && first[0] === last[0] && first[1] === last[1] ? line.slice(0, -1) : line;
};

/**
 * The times of the first and last points of the lines of a GPS file, in ms: the earliest and the latest. The times in
 * milliseconds of some tracks are read as such (track-time.ts)
 */
export function trackTimes(lines: Line[]): { start?: number; end?: number } {
  const starts = lines.map(startTime).filter((time): time is number => time !== null);
  const ends = lines.map(endTime).filter((time): time is number => time !== null);
  return starts.length ? { start: Math.min(...starts) * 1000, end: Math.max(...starts, ...ends) * 1000 } : {};
}

/**
 * The lines of a GPS file (in longitude, latitude, [lon, lat, elevation, time], 0 where unknown) as the geometry of a
 * document: their zero elevations cleaned (not for an outing, whose GPS elevations are kept as they are), in the order
 * of their times when they all have one; for an area, each line a polygon of its own
 */
export function importedGeometry(lines: number[][][], documentType: string | undefined, point: number[] | null) {
  let read: Line[] = lines.map((line) => line.map(normalizePosition)).filter((line) => line.length);
  if (documentType !== 'o') read = read.map(cleanZeroElevations);
  read = byStartTime(read, startTime);
  const geometry: EditGeometry =
    documentType === 'a'
      ? {
          point,
          lines: read.map((line) => withoutClosing(line).map(([lon, lat]) => [lon, lat, NaN, NaN])),
          polygons: read.map((_, i) => i),
        }
      : { point, lines: read };
  return { geometry, times: trackTimes(read) };
}

/** The geometry of a track of a GPS file (gps-file.ts, 0 where unknown) to edit: its lines, no point */
export const gpsTrackEditGeometry = (geometry: GpsTrack['geometry']): EditGeometry => ({
  point: null,
  ...linesOf(geometry),
});

/**
 * The lines edited as the geometry of a track of a GPS file: [lon, lat, elevation, time], 0 where unknown; null when no
 * line is long enough. The times are kept as they are, even when some positions have none (linesGeometry drops them all
 * then)
 */
export function gpsTrackGeometry(geometry: EditGeometry): GpsTrack['geometry'] | null {
  const lines = linesGeometry(geometry);
  if (!lines) return null;
  // the lines kept, as they come out of linesGeometry
  const kept = geometry.lines.filter((line) => line.length >= 2);
  const full = (line: number[][], l: number) =>
    line.map(([lon, lat, elevation], i) => [
      lon,
      lat,
      elevation ?? 0,
      Number.isFinite(kept[l][i][3]) ? kept[l][i][3] : 0,
    ]);
  return lines.type === 'LineString'
    ? { type: 'LineString', coordinates: full(lines.coordinates as number[][], 0) }
    : { type: 'MultiLineString', coordinates: (lines.coordinates as number[][][]).map(full) };
}
