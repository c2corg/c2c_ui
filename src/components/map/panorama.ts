// The panorama seen from a point (MapPanorama.vue): for each direction (column), the terrain seen along it from near
// to far, from the terrain tiles of the 3D view (map-3d-terrain.ts), finer near the point, coarser far from it. With
// the curvature of the earth and the refraction of the air. Computed in a worker (panorama.worker.ts), in typed
// arrays that it hands over without a copy.

import { sampleTerrain } from './map-3d-terrain';

const EARTH_RADIUS = 6_371_000;
const REFRACTION_COEFFICIENT = 0.13;
const METERS_PER_DEGREE = (Math.PI * EARTH_RADIUS) / 180;
const RAD = Math.PI / 180;

// the zoom of the terrain tiles by distance: about a pixel of the tile per step of the ray, or finer
const ZOOMS: [number, number][] = [
  [1_500, 14],
  [4_000, 13],
  [12_000, 12],
  [30_000, 11],
  // beyond, a pixel of z9 is 0.2° or less: invisible in the panorama, and 4 times fewer tiles than z10
  [50_000, 10],
  [Infinity, 9],
];

/** The zoom of the terrain read at this distance (m) from the point */
const zoomAt = (distance: number) => ZOOMS.find(([limit]) => distance < limit)![1];
// the first sample: closer, the error of the terrain (bilinear on its pixels) can hide the view
const MIN_DISTANCE = 20;
// seen again after hidden terrain, this much further: the last point seen before was the crest of a ridge
const CREST_DEPTH_RATIO = 1.15;
const COLUMNS_AT_ONCE = 200;
// the points that touch the tiles, read in parts of this many: the progress as they come
const WARM_PART = 500;
// about 1° apart: a few kilometres at the far end of a band, less than a tile of its zoom
const WARM_STEP = 10;

export type PanoramaOptions = {
  lon: number;
  lat: number;
  /** The eye above the ground (m) */
  eyeHeight?: number;
  /** The columns of the whole turn, the first one towards the north */
  columns?: number;
  /** The furthest terrain (m) */
  maxDistance?: number;
  /** The ratio between two samples along a direction */
  stepFactor?: number;
  /** Seen from the highest terrain within this distance (m) of the point: a document is often a little off its top */
  snapRadius?: number;
};

/**
 * The whole turn around the point. The terrain points seen in the column c, nearer ones first (each one higher than the
 * ones before it), are those from offsets[c] to offsets[c + 1]: their angle above the horizontal (radians), their
 * distance (m), and whether a ridge hides terrain behind them (crest).
 */
export type Panorama = {
  lon: number;
  lat: number;
  /** The altitude of the eye (m) */
  eye: number;
  columns: number;
  offsets: Uint32Array;
  angles: Float32Array;
  distances: Float32Array;
  crests: Uint8Array;
  /** The highest angle of the terrain in each column (radians) */
  skyline: Float32Array;
  /**
   * The slope of the terrain at each point seen: its normal towards the east and towards the north, times 127 (the up
   * part is the rest of a unit vector), to light it
   */
  normals: Int8Array;
};

const drop = (d: number) => ((d * d) / (2 * EARTH_RADIUS)) * (1 - REFRACTION_COEFFICIENT);

/** The column of a direction (radians from the north, clockwise) */
export function columnOf(panorama: Pick<Panorama, 'columns'>, azimuth: number): number {
  const turn = azimuth / (2 * Math.PI);
  const column = Math.floor((turn - Math.floor(turn)) * panorama.columns);
  return Math.min(column, panorama.columns - 1);
}

/** The direction (radians from the north) of the middle of a column */
export const azimuthOf = (panorama: Pick<Panorama, 'columns'>, column: number) =>
  ((column + 0.5) / panorama.columns) * 2 * Math.PI;

/** Where a point [lon, lat] at `height` (m) is seen from the eye */
export function angleOf(
  panorama: Pick<Panorama, 'lon' | 'lat' | 'eye'>,
  lon: number,
  lat: number,
  height: number
): { azimuth: number; angle: number; distance: number } {
  const east = (lon - panorama.lon) * METERS_PER_DEGREE * Math.cos(panorama.lat * RAD);
  const north = (lat - panorama.lat) * METERS_PER_DEGREE;
  const distance = Math.hypot(east, north);
  const azimuth = (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI);
  return { azimuth, distance, angle: Math.atan2(height - drop(distance) - panorama.eye, distance) };
}

// the grid the highest point around is looked for in: (2 * SNAP_STEPS + 1)² points
const SNAP_STEPS = 10;

/** The highest point of the terrain within `radius` (m) of [lon, lat], on a grid of z14 (about 5 m) */
export async function highestAround(lon: number, lat: number, radius: number): Promise<[number, number]> {
  const cosLat = Math.cos(lat * RAD);
  const points: [number, number][] = [];
  for (let i = -SNAP_STEPS; i <= SNAP_STEPS; i++)
    for (let j = -SNAP_STEPS; j <= SNAP_STEPS; j++) {
      if (Math.hypot(i, j) > SNAP_STEPS) continue;
      const [east, north] = [(i * radius) / SNAP_STEPS, (j * radius) / SNAP_STEPS];
      points.push([lon + east / (METERS_PER_DEGREE * cosLat), lat + north / METERS_PER_DEGREE]);
    }
  const heights = await sampleTerrain(points, 14);
  let best = -1;
  heights.forEach((height, i) => {
    if (Number.isFinite(height) && (best < 0 || height > heights[best])) best = i;
  });
  return best < 0 ? [lon, lat] : points[best];
}

// the share of the work in reading the tiles (downloaded the first time, decoded): the rest, the heights sampled
const TILES_SHARE = 0.8;

/** The panorama; `onProgress` told the share of the work done (0 to 1) as it goes, a few dozen times */
export async function computePanorama(
  options: PanoramaOptions,
  onProgress?: (done: number) => void
): Promise<Panorama> {
  const [lon, lat] = options.snapRadius
    ? await highestAround(options.lon, options.lat, options.snapRadius)
    : [options.lon, options.lat];
  const columns = options.columns ?? 3600;
  const maxDistance = options.maxDistance ?? 100_000;
  const stepFactor = options.stepFactor ?? 1.006;
  const [ground] = await sampleTerrain([[lon, lat]], 14);
  const eye = (Number.isFinite(ground) ? ground : 0) + (options.eyeHeight ?? 2);
  const cosLat = Math.cos(lat * RAD);

  const distances: number[] = [];
  for (let d = MIN_DISTANCE; d <= maxDistance; d *= stepFactor) distances.push(d);
  const steps = distances.length;

  // the bands of distance, each with the zoom of its tiles
  const bands: { first: number; last: number; zoom: number }[] = [];
  let first = 0;
  for (const [limit, zoom] of ZOOMS) {
    let last = first;
    while (last < steps && distances[last] < limit) last++;
    if (last > first) bands.push({ first, last, zoom });
    first = last;
  }
  const direction = (c: number) => {
    const azimuth = azimuthOf({ columns }, c);
    return [Math.sin(azimuth) / (METERS_PER_DEGREE * cosLat), Math.cos(azimuth) / METERS_PER_DEGREE];
  };
  // all the tiles at once (one column in WARM_STEP, one step in 4 are enough to touch them all), then the columns from
  // them
  // (in parts of a few hundred points: the progress as the tiles come)
  const warms = bands.map(({ first, last, zoom }) => {
    const warm: [number, number][] = [];
    for (let c = 0; c < columns; c += WARM_STEP) {
      const [east, north] = direction(c);
      for (let k = first; k < last; k += 4) warm.push([lon + distances[k] * east, lat + distances[k] * north]);
    }
    return { warm, zoom };
  });
  const warmTotal = warms.reduce((sum, { warm }) => sum + warm.length, 0);
  let warmed = 0;
  await Promise.all(
    warms.flatMap(({ warm, zoom }) => {
      const parts: Promise<void>[] = [];
      for (let from = 0; from < warm.length; from += WARM_PART) {
        const part = warm.slice(from, from + WARM_PART);
        parts.push(
          sampleTerrain(part, zoom).then(() => {
            warmed += part.length;
            onProgress?.((TILES_SHARE * warmed) / warmTotal);
          })
        );
      }
      return parts;
    })
  );
  const chunks = bands.length * Math.ceil(columns / COLUMNS_AT_ONCE);
  let sampledChunks = 0;
  // the heights, column by column, a few columns at a time (the points of a whole band would weigh hundreds of MB)
  const heights = new Float32Array(columns * steps);
  for (const { first, last, zoom } of bands) {
    const count = last - first;
    for (let from = 0; from < columns; from += COLUMNS_AT_ONCE) {
      const to = Math.min(from + COLUMNS_AT_ONCE, columns);
      // longitudes and latitudes one after the other: no pair to allocate for each point
      const points = new Float64Array(2 * (to - from) * count);
      for (let c = from, i = 0; c < to; c++) {
        const [east, north] = direction(c);
        for (let k = first; k < last; k++, i += 2) {
          points[i] = lon + distances[k] * east;
          points[i + 1] = lat + distances[k] * north;
        }
      }
      const sampled = await sampleTerrain(points, zoom);
      onProgress?.(TILES_SHARE + ((1 - TILES_SHARE) * ++sampledChunks) / chunks);
      for (let c = from; c < to; c++)
        for (let k = 0; k < count; k++) heights[c * steps + first + k] = sampled[(c - from) * count + k];
    }
  }

  const drops = Float64Array.from(distances, drop);
  // the slope at a point: from the heights on each side of it, along the column and across, two pixels of its tiles
  // apart at least (closer, the slope of the bilinear terrain goes by steps, pixel by pixel). What depends on the
  // distance only, once for each step: the steps before and after it, the columns on each side, and how far apart
  const [alongFrom, alongTo, across] = [new Int32Array(steps), new Int32Array(steps), new Int32Array(steps)];
  const [alongLength, acrossLength] = [new Float64Array(steps), new Float64Array(steps)];
  for (let k = 0; k < steps; k++) {
    const d = distances[k];
    const spacing = (2 * (2 * Math.PI * EARTH_RADIUS * cosLat)) / (512 * 2 ** zoomAt(d));
    const m = Math.max(1, Math.ceil(Math.log(1 + spacing / d) / Math.log(stepFactor)));
    const n = Math.max(1, Math.round(spacing / ((d * 2 * Math.PI) / columns)));
    alongFrom[k] = Math.max(0, k - m);
    alongTo[k] = Math.min(steps - 1, k + m);
    alongLength[k] = distances[alongTo[k]] - distances[alongFrom[k]];
    across[k] = n;
    acrossLength[k] = (2 * n * 2 * Math.PI * d) / columns;
  }
  const normals: number[] = [];
  const normalAt = (c: number, k: number, sin: number, cos: number) => {
    const n = across[k];
    const [left, right] = [(c - n + columns) % columns, (c + n) % columns];
    let along = (heights[c * steps + alongTo[k]] - heights[c * steps + alongFrom[k]]) / alongLength[k];
    let side = (heights[right * steps + k] - heights[left * steps + k]) / acrossLength[k];
    if (!Number.isFinite(along)) along = 0;
    if (!Number.isFinite(side)) side = 0;
    // along: away from the eye; side: to the right (clockwise)
    const east = along * sin + side * cos;
    const north = along * cos - side * sin;
    const length = Math.hypot(east, north, 1);
    normals.push(Math.round((-east / length) * 127), Math.round((-north / length) * 127));
  };
  const offsets = new Uint32Array(columns + 1);
  const angles: number[] = [];
  const seenDistances: number[] = [];
  const crests: number[] = [];
  const skyline = new Float32Array(columns);
  for (let c = 0; c < columns; c++) {
    offsets[c] = angles.length;
    const azimuth = azimuthOf({ columns }, c);
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    // the highest seen so far, as the tangent of its angle: a point under it is hidden, without its angle
    let top = -Infinity;
    let hidden = false;
    for (let k = 0; k < steps; k++) {
      const height = heights[c * steps + k];
      if (!Number.isFinite(height)) continue;
      const d = distances[k];
      const rise = (height - drops[k] - eye) / d;
      if (rise <= top) {
        hidden = true;
        continue;
      }
      const last = angles.length - 1;
      if (hidden && last >= offsets[c] && d > seenDistances[last] * CREST_DEPTH_RATIO) crests[last] = 1;
      angles.push(Math.atan(rise));
      seenDistances.push(d);
      crests.push(0);
      normalAt(c, k, sin, cos);
      top = rise;
      hidden = false;
    }
    // the skyline is a crest
    if (angles.length > offsets[c]) crests[angles.length - 1] = 1;
    skyline[c] = top === -Infinity ? -Math.PI / 2 : Math.atan(top);
  }
  offsets[columns] = angles.length;

  return {
    lon,
    lat,
    eye,
    columns,
    offsets,
    angles: Float32Array.from(angles),
    distances: Float32Array.from(seenDistances),
    crests: Uint8Array.from(crests),
    skyline,
    normals: Int8Array.from(normals),
  };
}

/** What the camera view needs of a panorama: where it is seen from, and its skyline */
export type Skyline = Pick<Panorama, 'lon' | 'lat' | 'eye' | 'columns' | 'skyline'>;

export const skylineOf = ({ lon, lat, eye, columns, skyline }: Panorama): Skyline => ({
  lon,
  lat,
  eye,
  columns,
  skyline,
});

/** The peaks named up to this distance (m) from the point */
export const NAMES_RADIUS = 30_000;

/** A summit or a pass to name in the panorama */
export type Peak = { id: number; title: string; type: string; elevation: number | null; lon: number; lat: number };

/** A peak seen from the eye: where, and how far; hidden by nearer terrain (asked with `hidden`) */
export type SeenPeak = Peak & { azimuth: number; angle: number; distance: number; hidden?: boolean };

// a peak hidden by less than this is seen: its position and the terrain are not exact
const PEAK_TOLERANCE = 0.15 * RAD;
// the position of a peak can be a little off its top: the terrain there, or the elevation of the document minus this
const PEAK_ELEVATION_MARGIN = 30;
/**
 * A summit is moved to the highest terrain this close (m), where it is a top: its point is often a little off it.
 * Benchmarked on 2291 summits of camptocamp, by how far the terrain at their point is from their elevation: 17 m
 * (median) as they are, 11 m moved, as with 40 to 100 m; further, more of them go up a higher neighbour
 */
export const SUMMIT_SNAP = 60;
// a highest terrain this far out of the radius is not a top, but the slope up to a higher one: the point stays
const SNAP_EDGE = 0.9;

/**
 * The tops of the terrain next to `points`: the highest terrain within `radius` (m) of each one, where it is a top (not
 * on the edge of the radius, going up further), else the point as it is; and its height
 */
export async function topsAround(
  points: [number, number][],
  zoom: number,
  radius: number
): Promise<{ point: [number, number]; height: number }[]> {
  const grid: [number, number][] = [];
  for (let i = -SNAP_STEPS; i <= SNAP_STEPS; i++)
    for (let j = -SNAP_STEPS; j <= SNAP_STEPS; j++)
      if (Math.hypot(i, j) <= SNAP_STEPS) grid.push([(i * radius) / SNAP_STEPS, (j * radius) / SNAP_STEPS]);
  const candidates = points.flatMap(([lon, lat]) =>
    grid.map(([east, north]): [number, number] => [
      lon + east / (METERS_PER_DEGREE * Math.cos(lat * RAD)),
      lat + north / METERS_PER_DEGREE,
    ])
  );
  const heights = await sampleTerrain(candidates, zoom);
  const centre = grid.findIndex(([east, north]) => !east && !north);
  return points.map((point, p) => {
    // the highest of the heights known (a point in a missing tile has none); the point itself when it is as high (a
    // flat top)
    const first = p * grid.length;
    let best = Number.isFinite(heights[first + centre]) ? first + centre : -1;
    for (let k = first; k < first + grid.length; k++)
      if (Number.isFinite(heights[k]) && (best < 0 || heights[k] > heights[best])) best = k;
    if (best < 0) return { point, height: heights[first + centre] };
    const [east, north] = grid[best - first];
    return Math.hypot(east, north) < SNAP_EDGE * radius
      ? { point: candidates[best], height: heights[best] }
      : { point, height: heights[first + centre] };
  });
}

/**
 * The peaks seen from the eye: those that no nearer terrain hides, or all of them with `hidden`, those hidden said so
 * (the waypoints of a route, shown wherever they are). Their height: the highest of the terrain at their position and
 * of their elevation (minus a margin).
 */
export async function seenPeaks(
  panorama: Panorama,
  peaks: Peak[],
  snap = SUMMIT_SNAP,
  hidden = false
): Promise<SeenPeak[]> {
  // within NAMES_RADIUS: the API is asked a box, whose corners are further
  // copies: the summits are moved
  peaks = peaks
    .filter((peak) => angleOf(panorama, peak.lon, peak.lat, 0).distance <= NAMES_RADIUS)
    .map((peak) => ({ ...peak }));
  if (!peaks.length) return [];
  // the terrain under each peak from the tiles the panorama read at its distance: no other tile (the z13 tiles of
  // 1000 peaks within 30 km were 30 MB)
  const terrain = new Float64Array(peaks.length).fill(NaN);
  const byZoom = new Map<number, number[]>();
  peaks.forEach((peak, i) => {
    const zoom = zoomAt(angleOf(panorama, peak.lon, peak.lat, 0).distance);
    const indices = byZoom.get(zoom);
    if (indices) indices.push(i);
    else byZoom.set(zoom, [i]);
  });
  // the summits on their top (not the passes), from the tiles of their distance
  await Promise.all(
    [...byZoom].map(async ([zoom, indices]) => {
      const summits = snap ? indices.filter((i) => peaks[i].type === 'summit') : [];
      const others = indices.filter((i) => !summits.includes(i));
      const [tops, heights] = await Promise.all([
        topsAround(
          summits.map((i) => [peaks[i].lon, peaks[i].lat]),
          zoom,
          snap
        ),
        sampleTerrain(
          others.map((i) => [peaks[i].lon, peaks[i].lat]),
          zoom
        ),
      ]);
      summits.forEach((i, k) => {
        terrain[i] = tops[k].height;
        [peaks[i].lon, peaks[i].lat] = tops[k].point;
      });
      others.forEach((i, k) => (terrain[i] = heights[k]));
    })
  );
  const seen: SeenPeak[] = [];
  peaks.forEach((peak, i) => {
    const heights = [terrain[i], peak.elevation !== null ? peak.elevation - PEAK_ELEVATION_MARGIN : NaN];
    const height = Math.max(...heights.filter(Number.isFinite));
    if (!Number.isFinite(height)) return;
    const { azimuth, angle, distance } = angleOf(panorama, peak.lon, peak.lat, height);
    if (distance < 100) return;
    const c = columnOf(panorama, azimuth);
    let hiding = -Math.PI / 2;
    for (let k = panorama.offsets[c]; k < panorama.offsets[c + 1]; k++)
      if (panorama.distances[k] < distance * 0.95) hiding = Math.max(hiding, panorama.angles[k]);
    const visible = angle >= hiding - PEAK_TOLERANCE;
    if (visible) seen.push({ ...peak, azimuth, angle, distance });
    else if (hidden) seen.push({ ...peak, azimuth, angle, distance, hidden: true });
  });
  return seen;
}

/** The points of a line seen from the eye (`seenTrack`): where each one is, and whether nearer terrain hides it */
export type SeenTrack = {
  /** Radians from the north; above the horizontal; NaN where the terrain is unknown */
  azimuths: Float32Array;
  angles: Float32Array;
  /** Metres from the eye */
  distances: Float32Array;
  /** 1 where it is seen, 0 where nearer terrain hides it */
  seen: Uint8Array;
};

// a point of a line hidden by less than this is seen: the terrain under it and the terrain in front of it are sampled
// at different places, a little apart
const TRACK_TOLERANCE = 0.3 * RAD;
// the line drawn this high above the terrain (m): on it, not in it
const TRACK_ABOVE = 1;

/**
 * Where the points of a line (longitudes and latitudes one after the other) are seen from the eye, on the terrain, from
 * the tiles the panorama read at their distance, and which ones nearer terrain hides
 */
export async function seenTrack(panorama: Panorama, points: Float64Array): Promise<SeenTrack> {
  const count = points.length / 2;
  const track: SeenTrack = {
    azimuths: new Float32Array(count).fill(NaN),
    angles: new Float32Array(count).fill(NaN),
    distances: new Float32Array(count).fill(NaN),
    seen: new Uint8Array(count),
  };
  const byZoom = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const { distance } = angleOf(panorama, points[2 * i], points[2 * i + 1], 0);
    if (distance > NAMES_RADIUS) continue;
    const zoom = zoomAt(distance);
    const indices = byZoom.get(zoom);
    if (indices) indices.push(i);
    else byZoom.set(zoom, [i]);
  }
  const heights = new Float64Array(count).fill(NaN);
  await Promise.all(
    [...byZoom].map(async ([zoom, indices]) => {
      const flat = new Float64Array(2 * indices.length);
      indices.forEach((i, k) => {
        flat[2 * k] = points[2 * i];
        flat[2 * k + 1] = points[2 * i + 1];
      });
      const sampled = await sampleTerrain(flat, zoom);
      indices.forEach((i, k) => (heights[i] = sampled[k]));
    })
  );
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(heights[i])) continue;
    const { azimuth, angle, distance } = angleOf(panorama, points[2 * i], points[2 * i + 1], heights[i] + TRACK_ABOVE);
    const c = columnOf(panorama, azimuth);
    let hiding = -Math.PI / 2;
    for (let k = panorama.offsets[c]; k < panorama.offsets[c + 1]; k++)
      if (panorama.distances[k] < distance * 0.95) hiding = Math.max(hiding, panorama.angles[k]);
    track.azimuths[i] = azimuth;
    track.angles[i] = angle;
    track.distances[i] = distance;
    track.seen[i] = angle >= hiding - TRACK_TOLERANCE ? 1 : 0;
  }
  return track;
}
