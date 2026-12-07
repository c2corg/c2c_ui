// The GPS files dropped on the map of /map (or opened with its "Import" button): read in the browser, never sent to the
// server. A file becomes its tracks (a GPX track with its segments, a GPX route, a KML or GeoJSON line) and its
// waypoints, in longitude and latitude, [lon, lat, elevation, time in seconds] (0 where the file has none).
//
// The reading of the files: gps-file-read.ts (OpenLayers, loaded when a file comes).
import { writeGpx } from './formats';
import { fromLonLat, geometryFromLonLat } from './projection';
import { computeKeyFigures, computeProfile } from './track-statistics';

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

/** The lines of a track, one per segment */
export const trackLines = (track: Pick<GpsTrack, 'geometry'>): number[][][] => geometryLines(track.geometry);

const geometryLines = (geometry: GpsTrack['geometry']): number[][][] =>
  geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;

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
  const start = (track: GpsTrack) => trackLines(track)[0]?.[0]?.[3] || 0;
  const ordered = tracks.every((track) => start(track) > 0)
    ? [...tracks].sort((a, b) => start(a) - start(b))
    : [...tracks];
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
  const figures = computeKeyFigures(computeProfile(geometryLines(trackGeometry3857(track))));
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
      geometry: { type: 'MultiLineString', coordinates: geometryLines(trackGeometry3857(track)) },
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
