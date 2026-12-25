// What is along a track: the waypoints within a distance of it, and the routes and outings that go along it. Every
// geometry is in EPSG:3857, as the API gives them; the distances are in metres on the ground.

import { lineCoordinates } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';

/** How far from the track the waypoints can be shown, in metres */
export const REACHES = [100, 250, 500, 1000];
export const DEFAULT_REACH = 250;

type LineGeometry = { type?: unknown; coordinates?: unknown };

// a point of the lines every 20 m: enough to compare paths, and few enough to compare 100 tracks at once
const STEP = 20;
// the points of the track are kept by square of a grid, in units of EPSG:3857
const CELL = 250;
// two GPS tracks of the same path are rarely further apart than this
const SAME_PATH = 40;
// a route goes along the track when it follows it this far, or for half of its own length: crossing it is not enough
const MIN_SHARED = 1000;
// the part of a route drawn: what is this close to the track, so that its variants stay readable
const DRAWN_REACH = 250;

/** The points of a line, one every `step`, and its last one */
function resample(line: number[][], step: number): number[][] {
  const points: number[][] = [];
  // how far the next point is from the start of the segment
  let next = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; next < length; next += step) {
      points.push([a[0] + ((b[0] - a[0]) * next) / length, a[1] + ((b[1] - a[1]) * next) / length]);
    }
    next -= length;
  }
  if (line.length) points.push(line.at(-1)!.slice(0, 2));
  return points;
}

/** The length of a line, in its own units */
const lineLength = (line: number[][]) =>
  line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0);

export type AlongTrack = {
  /** How far from the track */
  distance: number;
  /** How far along the track, from its start */
  along: number;
};

export type NearTrack = {
  /** The nearest point of the track, or null when it is further than `reach` */
  nearest(position: number[], reach: number): AlongTrack | null;
  /** The length that a line has in common with the track */
  shared(geometry: LineGeometry): number;
  /** Whether a line goes along the track, and does not only cross it */
  follows(geometry: LineGeometry): boolean;
  /** The parts of a line that are near the track */
  nearParts(geometry: LineGeometry): { type: 'MultiLineString'; coordinates: number[][][] };
  /** The boxes of the track cut in `count` pieces of the same length, grown by `margin` */
  boxes(count: number, margin: number): number[][];
};

/** The index of a track, or null without a line */
export function nearTrack(geometry: LineGeometry | null | undefined): NearTrack | null {
  const lines = lineCoordinates(geometry).filter((line) => line.length > 1);
  if (!lines.length) return null;

  // the projection stretches the lengths: one scale for the whole track
  const scale = Math.cos((toLonLat(lines[0][0])[1] * Math.PI) / 180);
  const step = STEP / scale;
  const points: number[][] = [];
  // how far each of them is from the start, in metres: the last point of a line is less than a step after the one before
  const alongs: number[] = [];
  let start = 0;
  for (const line of lines) {
    const length = lineLength(line);
    resample(line, step).forEach((point, i) => {
      points.push(point);
      alongs.push((start + Math.min(i * step, length)) * scale);
    });
    start += length;
  }

  const cells = new Map<string, number[]>();
  points.forEach(([x, y], index) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    const cell = cells.get(key);
    if (cell) cell.push(index);
    else cells.set(key, [index]);
  });

  /** Calls `visit` with the points of the track within `reach`, until it returns true */
  function visitNear([x, y]: number[], reach: number, visit: (index: number, distance: number) => boolean | void) {
    const limit = reach / scale;
    for (let i = Math.floor((x - limit) / CELL); i <= Math.floor((x + limit) / CELL); i++) {
      for (let j = Math.floor((y - limit) / CELL); j <= Math.floor((y + limit) / CELL); j++) {
        for (const index of cells.get(`${i},${j}`) ?? []) {
          const distance = Math.hypot(points[index][0] - x, points[index][1] - y);
          if (distance <= limit && visit(index, distance * scale)) return;
        }
      }
    }
  }

  function nearest(position: number[], reach: number) {
    let found: AlongTrack | null = null;
    visitNear(position, reach, (index, distance) => {
      if (!found || distance < found.distance) found = { distance, along: alongs[index] };
    });
    return found;
  }

  function isNear(position: number[], reach: number) {
    let near = false;
    visitNear(position, reach, () => (near = true));
    return near;
  }

  /** The points of a line, those of them on the track, and those of the track it goes by */
  function compare(other: LineGeometry) {
    const followed = new Set<number>();
    let [count, on] = [0, 0];
    for (const line of lineCoordinates(other)) {
      for (const point of resample(line, step)) {
        const before = on;
        count++;
        visitNear(point, SAME_PATH, (index) => {
          on = before + 1;
          followed.add(index);
        });
      }
    }
    return { count, on, followed: followed.size };
  }

  // the shorter of the two: a way there and back, of the track or of the line, counts once when the other goes one way
  const sharedLength = ({ on, followed }: ReturnType<typeof compare>) => Math.min(on, followed) * STEP;
  const shared = (other: LineGeometry) => sharedLength(compare(other));

  function follows(other: LineGeometry) {
    const compared = compare(other);
    return sharedLength(compared) >= MIN_SHARED || (compared.on > 0 && compared.on >= compared.count / 2);
  }

  function nearParts(other: LineGeometry) {
    const parts: number[][][] = [];
    for (const line of lineCoordinates(other)) {
      let part: number[][] = [];
      for (const point of resample(line, step)) {
        if (isNear(point, DRAWN_REACH)) {
          part.push(point);
          continue;
        }
        if (part.length > 1) parts.push(part);
        part = [];
      }
      if (part.length > 1) parts.push(part);
    }
    return { type: 'MultiLineString' as const, coordinates: parts };
  }

  function boxes(count: number, margin: number) {
    const size = Math.ceil(points.length / count);
    const grown = margin / scale;
    return Array.from({ length: Math.ceil(points.length / size) }, (_, i) => {
      // with the first point of the next piece: nothing is missed between two of them
      const piece = points.slice(i * size, (i + 1) * size + 1);
      const xs = piece.map(([x]) => x);
      const ys = piece.map(([, y]) => y);
      return [
        Math.floor(Math.min(...xs) - grown),
        Math.floor(Math.min(...ys) - grown),
        Math.ceil(Math.max(...xs) + grown),
        Math.ceil(Math.max(...ys) + grown),
      ];
    });
  }

  return { nearest, shared, follows, nearParts, boxes };
}

/** The position of a waypoint, in the projection of the API */
export const waypointPosition = (waypoint: { geometry?: { geom?: string | null } | null }): number[] =>
  waypoint.geometry?.geom ? JSON.parse(waypoint.geometry.geom).coordinates : [NaN, NaN];

// the pieces a track is cut in, when its box has too much for one answer of the API
const PIECES = [1, 4, 12];

type Answer<T> = { items: T[]; truncated: boolean };

/**
 * What the API has around a track. It limits its answers, and the box of a long track is mostly far from it: when the
 * box has too much, the track is cut in smaller ones. `last` tells `fetchBox` that what it gets then is kept, cut or
 * not.
 */
export async function fetchAlong<T>(
  track: NearTrack,
  margin: number,
  fetchBox: (bbox: string, last: boolean) => Promise<Answer<T>>,
  keyOf: (item: T) => unknown
): Promise<Answer<T>> {
  for (const count of PIECES) {
    const last = count === PIECES.at(-1);
    const boxes = track.boxes(count, margin);
    const answers: Answer<T>[] = [];
    for (const box of boxes) {
      const answer = await fetchBox(box.join(','), last);
      answers.push(answer);
      if (answer.truncated && !last) break;
    }
    const truncated = answers.some((answer) => answer.truncated);
    if (truncated && !last) continue;
    const items = new Map(answers.flatMap((answer) => answer.items).map((item) => [keyOf(item), item]));
    return { items: [...items.values()], truncated };
  }
  return { items: [], truncated: true };
}
