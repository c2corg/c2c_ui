/*
 * The times of a track at its main points, labelled on the map of an outing (#5461): the start and the end (one label
 * when they are at the same place, the car park of a loop), and the few highest-prominence summits and lows. A basic
 * outing gets its start, its summit and its end; the bumps of a ridge get nothing.
 */
import { distance } from '@/js/geo/geometry';
import { computeProfile, elevationTurningPoints, PAUSE_MIN_DURATION, PAUSE_RADIUS } from '@/js/geo/track-statistics';
import { linesWithSeconds } from '@/js/geo/track-time';

/** The elevation the track must go up and down, around a summit (or down and up around a low), at least */
export const MIN_PROMINENCE = 150;
/** ... and at least this share of the elevation range of the track: a big day labels its main points only */
export const PROMINENCE_SHARE = 0.25;
/** The summits and lows labelled, at most, the most prominent ones */
export const MAX_POINTS = 4;
/** Two labels nearer than this (metres) are one too many: the less prominent one goes */
export const MIN_SPACING = 300;
/** A point passed again within this distance (metres) and height is the same place: one label, several times */
export const SAME_PLACE_DISTANCE = 100;
export const SAME_PLACE_HEIGHT = 30;
/** The start and the end nearer than this (metres): the same car park */
export const SAME_START_END = 200;
// GPS noise: the elevation goes up or down by less than this between two turning points
const NOISE = 10;

export type TrackTimeKind = 'start' | 'end' | 'high' | 'low';

/** A time the track was at the point: it arrived, and left (the same time when it did not stop) */
export type Visit = { index: number; arrival: number; departure: number; kind: TrackTimeKind };

export type TrackTimePoint = {
  /** The index of the point in the coordinates of the track (all its lines) */
  index: number;
  /** EPSG:3857 */
  coordinate: [number, number];
  elevation: number | null;
  kind: TrackTimeKind;
  /** In time order: a summit reached twice, the start and the end at the same car park */
  visits: Visit[];
};

/** The time a visit shows: when the track left the point, or arrived at its end */
export const shownTime = (visit: Visit) => (visit.kind === 'end' ? visit.arrival : visit.departure);

/**
 * The prominence of each turning point of the elevation (a summit or a low between them), the first and last excepted:
 * how much the track goes down from a summit before reaching higher, on its lower side (for a low, up before reaching
 * lower). A summit higher than all the track on one side goes down to the lowest point of that side.
 */
export function prominences(elevations: number[]): number[] {
  return elevations.map((elevation, k) => {
    if (k === 0 || k === elevations.length - 1) return 0;
    // a summit or a low: the other one reads the same upside down
    const sign = elevation > elevations[k - 1] ? 1 : -1;
    const base = (step: number) => {
      let lowest = Infinity;
      for (let j = k + step; j >= 0 && j < elevations.length; j += step) {
        if (sign * elevations[j] > sign * elevation) break;
        lowest = Math.min(lowest, sign * elevations[j]);
      }
      return lowest;
    };
    return sign * elevation - Math.max(base(-1), base(1));
  });
}

/**
 * The main points of a track (geom_detail lines in EPSG:3857, [x, y, elevation, time]) with their times, in track
 * order, or none: no time, or no elevation.
 */
export function trackTimePoints(rawLines: number[][][]): TrackTimePoint[] {
  const lines = linesWithSeconds(rawLines.filter((line) => line.length));
  if (!lines) return [];
  const coords = lines.flat();
  const profile = computeProfile(lines, 0);
  const { positions, elevations } = profile;
  const times = coords.map((coord) => coord[3]);
  const n = coords.length;
  if (n < 2) return [];
  const metres = (i: number, j: number) => distance(positions[i], positions[j]);

  // the visit of the point: the time the track stayed around it (a pause at the summit)
  const visit = (index: number, kind: TrackTimeKind): Visit => {
    let first = index;
    let last = index;
    while (first > 0 && metres(first - 1, index) <= PAUSE_RADIUS) first--;
    while (last < n - 1 && metres(last + 1, index) <= PAUSE_RADIUS) last++;
    // walking past it is no stop
    return times[last] - times[first] >= PAUSE_MIN_DURATION
      ? { index, arrival: times[first], departure: times[last], kind }
      : { index, arrival: times[index], departure: times[index], kind };
  };
  const point = (index: number, kind: TrackTimeKind, visits = [visit(index, kind)]): TrackTimePoint => ({
    index,
    coordinate: [coords[index][0], coords[index][1]],
    elevation: elevations[index],
    kind,
    visits,
  });

  const start = point(0, 'start');
  const end = point(n - 1, 'end');
  const ends =
    metres(0, n - 1) <= SAME_START_END ? [{ ...start, visits: [...start.visits, ...end.visits] }] : [start, end];

  // the summits and lows, the most prominent first
  const turns = elevations.some((elevation) => elevation !== null) ? elevationTurningPoints(elevations, NOISE) : [];
  const turnElevations = turns.map((i) => elevations[i]!);
  const range = Math.max(...turnElevations) - Math.min(...turnElevations);
  const threshold = Math.max(MIN_PROMINENCE, PROMINENCE_SHARE * range);
  const candidates = prominences(turnElevations)
    .map((prominence, k) => ({ prominence, k }))
    .filter(({ prominence }) => prominence >= threshold)
    .sort((a, b) => b.prominence - a.prominence);

  const kept: TrackTimePoint[] = [...ends];
  let added = 0;
  for (const { k } of candidates) {
    const index = turns[k];
    const kind = turnElevations[k] > turnElevations[k - 1] ? 'high' : 'low';
    const near = kept.find((other) => metres(other.index, index) < MIN_SPACING);
    if (!near) {
      if (added++ < MAX_POINTS) kept.push(point(index, kind));
    } else if (
      near.kind === kind &&
      metres(near.index, index) <= SAME_PLACE_DISTANCE &&
      Math.abs((near.elevation ?? 0) - turnElevations[k]) <= SAME_PLACE_HEIGHT
    ) {
      // the same summit (or col) reached again
      near.visits = [...near.visits, visit(index, kind)].sort((a, b) => a.arrival - b.arrival);
    }
  }
  return kept.sort((a, b) => a.index - b.index);
}

/** What the labels say, in the language of the page */
export type TrackTimeTexts = {
  /** A time of the track (seconds since 1970), as a time of day */
  time: (seconds: number) => string;
  departure: string;
  arrival: string;
  high: string;
  low: string;
  elevation: string;
  duration: string;
};

const element = (tag: string, className: string, text = '') => {
  const created = document.createElement(tag);
  created.className = className;
  created.textContent = text;
  return created;
};

// hours:minutes, as the elevation profile
const hoursMinutes = (seconds: number) =>
  `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;

/**
 * The label of a point on the map, as a waypoint there: its times, and over them, on hover or after a click, a callout
 * that tells which point it is (start, summit...), how long the track stayed there, its elevation and the time from the
 * start. A HTML marker (anchored at its bottom, the dot on the point), the same in 2D and 3D.
 */
export function trackTimeElement(point: TrackTimePoint, start: number, texts: TrackTimeTexts): HTMLElement {
  const root = element('div', `track-time track-time-${point.kind}`);
  const callout = element('div', 'track-time-callout floating-tooltip');
  if (point.kind === 'high' || point.kind === 'low') {
    callout.append(element('strong', '', point.kind === 'high' ? texts.high : texts.low));
  }
  for (const visit of point.visits) {
    const line = element('div', '');
    if (visit.kind === 'start' || visit.kind === 'end') {
      line.textContent = `${visit.kind === 'start' ? texts.departure : texts.arrival} ${texts.time(shownTime(visit))}`;
    } else {
      // arrived, and left after a stop
      line.textContent =
        visit.arrival === visit.departure
          ? texts.time(visit.arrival)
          : `${texts.time(visit.arrival)} – ${texts.time(visit.departure)}`;
    }
    if (visit.kind !== 'start') line.textContent += ` (${texts.duration} ${hoursMinutes(shownTime(visit) - start)})`;
    callout.append(line);
  }
  if (point.elevation !== null) {
    callout.append(element('div', '', `${texts.elevation} ${Math.round(point.elevation)} m`));
  }
  const label = element(
    'span',
    'track-time-label',
    point.visits.map((visit) => texts.time(shownTime(visit))).join(' · ')
  );
  root.append(callout, label, element('span', 'track-time-dot'));
  return root;
}
