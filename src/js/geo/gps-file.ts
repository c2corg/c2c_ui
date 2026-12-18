// The GPS files dropped on the map of /map (or opened with its "Import" button): read in the browser, never sent to the
// server. A file becomes its tracks (a GPX track with its segments, a GPX route, a KML or GeoJSON line) and its
// waypoints, in longitude and latitude, [lon, lat, elevation, time in seconds] (0 where the file has none).
//
// The reading of the files: GeoJSON here, the other formats in gps-file-read.ts (the readers of js/geo/formats, loaded
// when such a file comes); gps-file-input.ts reads the files of the inputs and of the drops.
import { writeGpx } from './formats/gpx';
import { lineCoordinates } from './geometry';
import { fromLonLat, geometryFromLonLat } from './projection';
import { computeKeyFigures, computeProfile, SMOOTHING_RADIUS } from './track-statistics';
import { byStartTime, startTime } from './track-time';

export type GpsLine = { type: 'LineString'; coordinates: number[][] };
export type GpsLines = { type: 'MultiLineString'; coordinates: number[][][] };

export type GpsTrack = {
  id: string;
  name: string;
  // a GPX track is a MultiLineString, one line per segment
  geometry: GpsLine | GpsLines;
  color: string;
  visible: boolean;
};

export type GpsWaypoint = { name: string; coordinates: number[] };

export type GpsFile = {
  id: string;
  name: string;
  tracks: GpsTrack[];
  waypoints: GpsWaypoint[];
  visible: boolean;
  // when it was added (ms): the files are listed in that order
  added: number;
  // the document it was made from (a route, an outing: `r123`, `o456`, document-gps-file.ts), so that it is not added twice
  source?: string;
};

// the colours of the tracks dropped, one after the other: none is the yellow of the documents, the orange of the
// outings or the blue of the routes
export const TRACK_COLORS = ['#e6194b', '#911eb4', '#2ca02c', '#f032e6', '#008080', '#9a6324', '#000075', '#808000'];

let colorIndex = 0;
export const nextColor = () => TRACK_COLORS[colorIndex++ % TRACK_COLORS.length];

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** A feature read from a file: its name (anything, as a GeoJSON property), its geometry */
export type ReadFeature = { name?: unknown; geometry?: { type?: unknown; coordinates?: unknown } | null };

const isPosition = (coordinate: unknown): coordinate is number[] =>
  Array.isArray(coordinate) &&
  coordinate.length >= 2 &&
  Number.isFinite(coordinate[0]) &&
  Number.isFinite(coordinate[1]);

/** [lon, lat, elevation, time], 0 where unknown */
const gpsPosition = (coordinate: number[]): number[] =>
  // x, y and a time (XYM, a tracker point without elevation): no elevation is that high
  coordinate.length === 3 && coordinate[2] > 1e8
    ? [coordinate[0], coordinate[1], 0, coordinate[2]]
    : [coordinate[0], coordinate[1], coordinate[2] || 0, coordinate[3] || 0];

// the lines of a geometry read from a file (anything, as JSON): the valid positions of each, none for a geometry that
// is not one
function readLines(geometry: ReadFeature['geometry']): number[][][] {
  try {
    return (
      lineCoordinates(geometry as { type: string } | null)
        .map((line) => line.filter(isPosition).map(gpsPosition))
        // an empty segment (<trkseg/>), or a line of a single point: nothing to draw
        .filter((line) => line.length > 1)
    );
  } catch {
    return [];
  }
}

const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, '') || fileName;

/**
 * The GPS file of the features read from a file, or null when it holds no track nor waypoint: its points are its
 * waypoints, its lines its tracks (lines of a single point left out), the other geometries (polygons, collections)
 * skipped. The coordinates are [lon, lat, elevation, time], what is missing 0.
 */
export function gpsFileOf(fileName: string, features: ReadFeature[]): GpsFile | null {
  const tracks: GpsTrack[] = [];
  const waypoints: GpsWaypoint[] = [];
  features.forEach(({ name: rawName, geometry }, index) => {
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (geometry?.type === 'Point') {
      if (isPosition(geometry.coordinates)) waypoints.push({ name, coordinates: gpsPosition(geometry.coordinates) });
      return;
    }
    const lines = readLines(geometry);
    if (!lines.length) return;
    tracks.push({
      id: newId(),
      name: name || `${baseName(fileName)}${features.length > 1 ? ` (${index + 1})` : ''}`,
      geometry:
        geometry!.type === 'LineString'
          ? { type: 'LineString', coordinates: lines[0] }
          : { type: 'MultiLineString', coordinates: lines },
      color: nextColor(),
      visible: true,
    });
  });
  return tracks.length || waypoints.length
    ? { id: newId(), name: fileName, tracks, waypoints, visible: true, added: Date.now() }
    : null;
}

/** The object of a JSON text (GeoJSON), or undefined for another text (GPX, KML...) */
export function parseJsonObject(text: string): object | undefined {
  if (!/^\s*\{/.test(text)) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
}

type GeoJson = { type?: unknown; features?: unknown; properties?: { name?: unknown } | null; geometry?: unknown };

/**
 * A GeoJSON file (a FeatureCollection, a Feature, or a geometry: a tracker activity, the track of an url), in longitude
 * and latitude, as a GPS file, or null when it holds no track nor waypoint
 */
export function readGeoJson(fileName: string, value: unknown): GpsFile | null {
  const json = (value ?? {}) as GeoJson;
  const feature = (item: unknown): ReadFeature => {
    const { properties, geometry } = (item ?? {}) as GeoJson;
    return { name: properties?.name, geometry: geometry as ReadFeature['geometry'] };
  };
  const features =
    json.type === 'FeatureCollection'
      ? Array.isArray(json.features)
        ? json.features.map(feature)
        : []
      : json.type === 'Feature'
        ? [feature(json)]
        : [{ geometry: json as ReadFeature['geometry'] }];
  return gpsFileOf(fileName, features);
}

/** The lines of a track, one per segment */
export const trackLines = (track: Pick<GpsTrack, 'geometry'>): number[][][] => lineCoordinates(track.geometry);

/** [west, south, east, north] of the tracks and waypoints given, or null when there are none */
export function lonLatExtent(tracks: Pick<GpsTrack, 'geometry'>[], waypoints: GpsWaypoint[] = []): number[] | null {
  const positions = [...tracks.flatMap((track) => trackLines(track).flat()), ...waypoints.map((w) => w.coordinates)];
  if (!positions.length) return null;
  const lons = positions.map((p) => p[0]);
  const lats = positions.map((p) => p[1]);
  // not Math.min(...lons): a long track has more points than a call takes arguments
  const minOf = (values: number[]) => values.reduce((a, b) => Math.min(a, b));
  const maxOf = (values: number[]) => values.reduce((a, b) => Math.max(a, b));
  return [minOf(lons), minOf(lats), maxOf(lons), maxOf(lats)];
}

/** Several tracks merged in one, their segments one after the other: the order of their start times when all have one */
export function mergeTracks(tracks: GpsTrack[], name: string): GpsTrack {
  const ordered = byStartTime(tracks, (track) => startTime(trackLines(track)[0] ?? []));
  return {
    id: newId(),
    name,
    geometry: { type: 'MultiLineString', coordinates: ordered.flatMap(trackLines) },
    color: tracks[0]?.color ?? nextColor(),
    visible: true,
  };
}

/** The geometry of a track in EPSG:3857, as the API keeps them (the elevation profile, the GPX export) */
export const trackGeometry3857 = (track: Pick<GpsTrack, 'geometry'>) => geometryFromLonLat(track.geometry);

/** The distance (km), the climbs and descents (m) and the duration (s, null without times) of a track */
export function trackFigures(track: Pick<GpsTrack, 'geometry'>) {
  const figures = computeKeyFigures(
    computeProfile(lineCoordinates(trackGeometry3857(track)), SMOOTHING_RADIUS, { pauses: false })
  );
  return {
    distance: figures.distance,
    heightDiffUp: figures.heightDiffUp,
    heightDiffDown: figures.heightDiffDown,
    totalTime: figures.totalTime,
  };
}

/** A GPX file of tracks and waypoints: a track as a GPX track, its segments kept */
export function tracksToGpx(tracks: GpsTrack[], waypoints: GpsWaypoint[] = []): string {
  return writeGpx([
    ...waypoints.map((waypoint) => ({
      name: waypoint.name,
      geometry: { type: 'Point', coordinates: fromLonLat(waypoint.coordinates) },
    })),
    ...tracks.map((track) => ({
      name: track.name,
      geometry: { type: 'MultiLineString', coordinates: lineCoordinates(trackGeometry3857(track)) },
    })),
  ]);
}

/**
 * The track as the form of a new outing takes it in its url (#geom=, prefill-from-query.ts): GeoJSON in degrees, the
 * coordinates rounded (a metre or so) for a shorter url
 */
export function outingTrackText(track: Pick<GpsTrack, 'geometry'>): string {
  const round = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;
  const lines = trackLines(track).map((line) =>
    line.map(([lon, lat, elevation, time]) => [round(lon, 6), round(lat, 6), round(elevation ?? 0, 1), time ?? 0])
  );
  return JSON.stringify(
    lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines }
  );
}
