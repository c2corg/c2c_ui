// The statistics of a GPS track (the statistics page of an outing, OutingStatisticsView): its profile, point by point
// (distance, elevation, track slope, speeds, time with and without the pauses), and its key figures.
//
// The model of the profile is ported from the profile of eslope (https://github.com/eslopemap/eslopemap.github.io,
// app/js/profile.js, `computeProfile`, and `smoothArray` of app/js/utils.js; ISC license): the series
// computed segment by segment, the cumulative time without the pauses, the smoothing of the noisy series and the
// clamping of their outliers (`clampTo90th`).
// One change: eslope takes a pause for each gap of more than 5 minutes between two points. The tracks of camptocamp
// are simplified when they are uploaded: a pause of 30 minutes is often several points a few minutes apart, a few metres
// from each other, and a gap of 5 minutes can be a straight stretch walked at a steady pace. Here a pause is a stretch
// of the track that stays within PAUSE_RADIUS of its first point for PAUSE_MIN_DURATION or more, whatever the number
// of points in it: a gap of the recording without moving is one, a gap while moving is not.
// Nor does it rise or fall by more than PAUSE_HEIGHT: on a climbing route the track barely moves on the map while it
// goes up the face, a few metres every few minutes, and this is not a pause.

import { distance, EARTH_RADIUS } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';

/** A pause lasts this long at least (seconds) */
export const PAUSE_MIN_DURATION = 5 * 60;
/** During a pause, the track stays this close to where it stopped (metres): the drift of a GPS at rest */
export const PAUSE_RADIUS = 50;
/** During a pause, the elevation stays within this of where it stopped (metres): the drift of a GPS at rest */
export const PAUSE_HEIGHT = 15;
/** The elevation changes less than this are noise, not a climb nor a descent (metres) */
export const ELEVATION_THRESHOLD = 10;
/** The noisy series (slopes, speeds) are averaged over this many points on each side */
export const SMOOTHING_RADIUS = 2;

export type Pause = {
  /** The index of the point where the pause starts, and of the one where the track goes on */
  start: number;
  end: number;
  /** Seconds */
  duration: number;
};

export type TrackProfile = {
  /** [lon, lat] of each point */
  positions: [number, number][];
  /** The cumulative distance (km): the gap between two lines of a MultiLineString is not counted */
  distances: number[];
  /** Metres, null where the track has none */
  elevations: (number | null)[];
  /** The slope of the track (degrees, negative going down), smoothed */
  slopes: (number | null)[];
  /** The horizontal speed (km/h), smoothed; null without time, and during the pauses */
  speeds: (number | null)[];
  /** The vertical speed (m/h, negative going down), smoothed; null without time, and during the pauses */
  verticalSpeeds: (number | null)[];
  /** The timestamps (seconds), null without time */
  times: (number | null)[];
  /** The time from the start (seconds) */
  cumulativeTime: number[];
  /** The time from the start without the pauses (seconds) */
  cumulativeMovingTime: number[];
  /** The index of the first point of each line of a MultiLineString, the first one included */
  lineStarts: number[];
  pauses: Pause[];
  /** Whether each point has a time, and the track lasts */
  hasTime: boolean;
};

export type KeyFigures = {
  /** Km */
  distance: number;
  /** Metres */
  heightDiffUp: number;
  heightDiffDown: number;
  /** Seconds, null without time */
  totalTime: number | null;
  movingTime: number | null;
  pauseCount: number | null;
  pauseTime: number | null;
  /** M/h: the climbs of the track divided by the time moving up (and as much for the descents); null without time */
  climbRate: number | null;
  descentRate: number | null;
};

/** The mean of each value and its `radius` neighbours on each side, missing values left out */
export function smoothArray(data: (number | null)[], radius: number): (number | null)[] {
  if (radius < 1) return data;
  return data.map((value, i) => {
    if (value === null) return null;
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(data.length - 1, i + radius); j++) {
      const neighbour = data[j];
      if (neighbour !== null) {
        sum += neighbour;
        count++;
      }
    }
    return sum / count;
  });
}

/** The values beyond the 90th percentile of their absolute values brought back to it: the spikes of a GPS */
export function clampTo90th(data: (number | null)[]): (number | null)[] {
  const valid = data.filter((v): v is number => v !== null && Number.isFinite(v)).map(Math.abs);
  if (!valid.length) return data;
  valid.sort((a, b) => a - b);
  const p90 = valid[Math.floor(valid.length * 0.9)];
  return data.map((v) => (v === null ? null : Math.max(-p90, Math.min(p90, v))));
}

/** Faster than this (km/h), the segment from point i is walked, not the drift of a GPS at rest */
export const MOVING_SPEED = 1;

function isMoving(positions: number[][], times: number[], i: number) {
  const dt = times[i + 1] - times[i];
  return dt > 0 && distance(positions[i], positions[i + 1]) / 1000 / (dt / 3600) >= MOVING_SPEED;
}

/**
 * The pauses of a track: the stretches that stay within `radius` metres of their first point, and within `height`
 * metres of its elevation (where both are known), for `minDuration` seconds or more
 */
export function detectPauses(
  positions: number[][],
  times: number[],
  elevations: (number | null)[] = [],
  minDuration = PAUSE_MIN_DURATION,
  radius = PAUSE_RADIUS,
  height = PAUSE_HEIGHT
): Pause[] {
  // the elevations of points a and b, where both are known, are within `height` of each other
  const level = (a: number, b: number) => {
    const [ea, eb] = [elevations[a] ?? null, elevations[b] ?? null];
    return ea === null || eb === null || Math.abs(eb - ea) <= height;
  };
  const near = (a: number, b: number) => distance(positions[a], positions[b]) <= radius && level(a, b);
  // the last point from `from` on whose elevation, and all those before it, stay within `height` of point a
  const levelUntil = (a: number, from: number, to: number) => {
    let k = from;
    while (k <= to && level(a, k)) k++;
    return k - 1;
  };
  const pauses: Pause[] = [];
  let start = 0;
  while (start < positions.length - 1) {
    let end = start;
    while (end + 1 < positions.length && near(start, end + 1)) {
      end++;
    }
    // the stretch may begin and end walking to and from where the track stopped: these segments are not the pause
    let [first, last] = [start, end];
    while (first < last && isMoving(positions, times, first)) first++;
    // within `height` of the elevation where the track stopped, not where the stretch began
    last = levelUntil(first, first + 1, last);
    while (last > first && isMoving(positions, times, last - 1)) last--;
    if (last > first && times[last] - times[first] >= minDuration) {
      [start, end] = [first, last];
      // the track leaves the place at the next point: the time to it is part of the pause only up to where it stopped
      // one pause with the previous one if it ends here, unless the track went up or down since: a climb, slowly
      const previous = pauses[pauses.length - 1];
      if (previous && previous.end === start && levelUntil(previous.start, start + 1, end) === end) {
        previous.end = end;
        previous.duration = times[end] - times[previous.start];
      } else {
        pauses.push({ start, end, duration: times[end] - times[start] });
      }
      start = end;
    } else {
      start++;
    }
  }
  return pauses;
}

/** Above the highest summit: not an elevation (the time of a tracker point without elevation, read as one) */
export const MAX_ELEVATION = 9000;

/**
 * The elevation of a position (metres), or null: none, 0 (what a GPS gives for a point without one) or beyond
 * MAX_ELEVATION
 */
export function elevationOf(coord: number[]): number | null {
  const z = coord[2];
  return typeof z === 'number' && Number.isFinite(z) && z !== 0 && Math.abs(z) < MAX_ELEVATION ? z : null;
}

export type ProfileOptions = {
  /**
   * The pauses are looked for (by default). Without them, the moving time and the speeds are those of a track that
   * never stops: for the figures that do not need them (the distance, the climbs and descents, the total time)
   */
  pauses?: boolean;
};

/**
 * The profile of the lines of a track (one for a LineString, several for a MultiLineString), in EPSG:3857 ([x, y,
 * elevation?, time in seconds?])
 */
export function computeProfile(
  lines: number[][][],
  smoothingRadius = SMOOTHING_RADIUS,
  { pauses: withPauses = true }: ProfileOptions = {}
): TrackProfile {
  const coords = lines.filter((line) => line.length).flat();
  // the first point of each line but the first one: the distance from the previous point was not recorded
  const lineStarts = new Set<number>();
  let index = 0;
  for (const line of lines.filter((line) => line.length)) {
    if (index) lineStarts.add(index);
    index += line.length;
  }

  const n = coords.length;
  const positions = coords.map((coord) => toLonLat([coord[0], coord[1]]) as [number, number]);
  const elevations = coords.map((coord) => elevationOf(coord));
  const hasTime = n > 1 && coords.every((coord) => coord.length > 3 && coord[3] > 0) && coords[n - 1][3] > coords[0][3];
  const times = coords.map((coord) => (hasTime ? coord[3] : null));

  const pauses = hasTime && withPauses ? detectPauses(positions, times as number[], elevations) : [];
  // the segments (to point i) in a pause
  const paused = new Array<boolean>(n).fill(false);
  for (const pause of pauses) {
    for (let i = pause.start + 1; i <= pause.end; i++) paused[i] = true;
  }

  const distances = [0];
  const slopes: (number | null)[] = [null];
  const speeds: (number | null)[] = [null];
  const verticalSpeeds: (number | null)[] = [null];
  const cumulativeTime = [0];
  const cumulativeMovingTime = [0];

  for (let i = 1; i < n; i++) {
    const segment = lineStarts.has(i) ? 0 : distance(positions[i - 1], positions[i]) / 1000;
    distances.push(distances[i - 1] + segment);

    const [e0, e1] = [elevations[i - 1], elevations[i]];
    const dh = e0 !== null && e1 !== null ? e1 - e0 : null;
    slopes.push(dh !== null && segment > 0 ? (Math.atan2(dh, segment * 1000) * 180) / Math.PI : null);

    const [t0, t1] = [times[i - 1], times[i]];
    const dt = t0 !== null && t1 !== null ? Math.max(0, t1 - t0) : 0;
    cumulativeTime.push(cumulativeTime[i - 1] + dt);
    cumulativeMovingTime.push(cumulativeMovingTime[i - 1] + (paused[i] ? 0 : dt));
    if (dt > 0 && !paused[i] && !lineStarts.has(i)) {
      speeds.push(segment / (dt / 3600));
      verticalSpeeds.push(dh !== null ? dh / (dt / 3600) : null);
    } else {
      speeds.push(null);
      verticalSpeeds.push(null);
    }
  }

  return {
    positions,
    distances,
    elevations,
    slopes: smoothArray(slopes, smoothingRadius),
    speeds: smoothArray(clampTo90th(speeds), smoothingRadius),
    verticalSpeeds: smoothArray(clampTo90th(verticalSpeeds), smoothingRadius),
    times,
    cumulativeTime,
    cumulativeMovingTime,
    lineStarts: n ? [0, ...lineStarts] : [],
    pauses,
    hasTime,
  };
}

/**
 * The turning points of the elevation: the indices of the lowest and highest points between which it goes up or down by
 * `threshold` metres or more (the first and last points included)
 */
export function elevationTurningPoints(elevations: (number | null)[], threshold = ELEVATION_THRESHOLD): number[] {
  const indices = elevations.map((e, i) => (e === null ? -1 : i)).filter((i) => i >= 0);
  if (indices.length < 2) return indices;
  const turns = [indices[0]];
  // the extreme of the current climb or descent (0: not known yet)
  let direction = 0;
  let extreme = indices[0];
  for (const i of indices.slice(1)) {
    const e = elevations[i]!;
    const last = elevations[turns[turns.length - 1]]!;
    const ext = elevations[extreme]!;
    if (direction === 0) {
      if (Math.abs(e - last) >= threshold) {
        direction = Math.sign(e - last);
        extreme = i;
      } else if (Math.abs(e - last) > Math.abs(ext - last)) {
        extreme = i;
      }
    } else if ((e - ext) * direction > 0) {
      extreme = i;
    } else if ((ext - e) * direction >= threshold) {
      turns.push(extreme);
      direction = -direction;
      extreme = i;
    }
  }
  const lastIndex = indices[indices.length - 1];
  if (direction !== 0 && extreme !== turns[turns.length - 1]) turns.push(extreme);
  if (turns[turns.length - 1] !== lastIndex) turns.push(lastIndex);
  return turns;
}

/** The key figures of a profile */
export function computeKeyFigures(profile: TrackProfile, threshold = ELEVATION_THRESHOLD): KeyFigures {
  const n = profile.distances.length;
  let heightDiffUp = 0;
  let heightDiffDown = 0;
  let timeUp = 0;
  let timeDown = 0;
  // each line of a MultiLineString on its own: the gap between two lines is neither a climb nor a descent
  const starts = profile.lineStarts.length ? profile.lineStarts : [0];
  starts.forEach((start, l) => {
    const end = l + 1 < starts.length ? starts[l + 1] : n;
    const turns = elevationTurningPoints(profile.elevations.slice(start, end), threshold).map((i) => i + start);
    for (let k = 1; k < turns.length; k++) {
      const [a, b] = [turns[k - 1], turns[k]];
      const dh = profile.elevations[b]! - profile.elevations[a]!;
      // the noise at the end of the track, less than the threshold, is not a climb nor a descent
      if (Math.abs(dh) < threshold) continue;
      // the moving time going up (or down) only: not the flat parts, nor the counter-slopes of the climb (or descent)
      let dt = 0;
      let previous = a;
      for (let i = a + 1; i <= b; i++) {
        if (profile.elevations[i] === null) continue;
        if ((profile.elevations[i]! - profile.elevations[previous]!) * dh > 0) {
          dt += profile.cumulativeMovingTime[i] - profile.cumulativeMovingTime[previous];
        }
        previous = i;
      }
      if (dh > 0) {
        heightDiffUp += dh;
        timeUp += dt;
      } else {
        heightDiffDown -= dh;
        timeDown += dt;
      }
    }
  });

  const withTime = <T>(value: T): T | null => (profile.hasTime ? value : null);
  return {
    distance: n ? profile.distances[n - 1] : 0,
    heightDiffUp,
    heightDiffDown,
    totalTime: withTime(profile.cumulativeTime[n - 1]),
    movingTime: withTime(profile.cumulativeMovingTime[n - 1]),
    pauseCount: withTime(profile.pauses.length),
    pauseTime: withTime(profile.pauses.reduce((sum, pause) => sum + pause.duration, 0)),
    climbRate: withTime(timeUp > 0 ? (heightDiffUp / timeUp) * 3600 : null),
    descentRate: withTime(timeDown > 0 ? (heightDiffDown / timeDown) * 3600 : null),
  };
}

// --- the slope of the terrain ---

/** The terrain is sampled this far (metres) on each side of a point: about two pixels of the z12 terrain tiles */
export const TERRAIN_SAMPLE_DISTANCE = 25;

/**
 * The points where the terrain is sampled around each position, for its slope: east, west, north and south of it, at
 * `distance` metres, as longitudes and latitudes one after the other (sampleTerrain of map-3d-terrain.ts)
 */
export function terrainSamplePoints(positions: number[][], distance = TERRAIN_SAMPLE_DISTANCE): Float64Array {
  const points = new Float64Array(positions.length * 8);
  const dLat = (distance / EARTH_RADIUS) * (180 / Math.PI);
  positions.forEach(([lon, lat], i) => {
    const dLon = dLat / Math.cos((lat * Math.PI) / 180);
    points.set([lon + dLon, lat, lon - dLon, lat, lon, lat + dLat, lon, lat - dLat], i * 8);
  });
  return points;
}

/** The slope of the terrain (degrees) at each position, from the elevations sampled at terrainSamplePoints */
export function terrainSlopes(samples: ArrayLike<number>, distance = TERRAIN_SAMPLE_DISTANCE): (number | null)[] {
  const slopes: (number | null)[] = [];
  for (let i = 0; i < samples.length / 4; i++) {
    const [east, west, north, south] = [samples[4 * i], samples[4 * i + 1], samples[4 * i + 2], samples[4 * i + 3]];
    if (![east, west, north, south].every(Number.isFinite)) {
      slopes.push(null);
      continue;
    }
    const gradient = Math.hypot((east - west) / (2 * distance), (north - south) / (2 * distance));
    slopes.push((Math.atan(gradient) * 180) / Math.PI);
  }
  return slopes;
}
