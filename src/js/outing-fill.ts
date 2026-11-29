// The fields of an outing filled for the user: its days, distance, elevation gain and activities by a track (a GPS file
// or a tracker activity, through the map or the trace picker), and its elevation gain... by the linked routes or the
// links that open the form. What was filled is remembered: a later fill can replace it, a value the user entered (or
// the one of a saved outing) never is. When the track is removed or replaced, the fields it filled that the user did
// not change since go back to what they were before it.
import { toLonLat } from 'ol/proj';

import type { Activity } from '@/js/apis/tracking-service';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export type FillSource = 'prefill' | 'route' | 'track';

// the fields a track fills; the routes may fill them too (height_diff_up)
export const TRACK_FIELDS = ['date_start', 'date_end', 'length_total', 'height_diff_up', 'activities'] as const;
type TrackField = (typeof TRACK_FIELDS)[number];
export type TrackFacts = Partial<Record<TrackField, string | number | string[]>>;

// the times of the first and last points of a track, in ms, when it has times
export type TrackTimes = { start?: number; end?: number };

type Entry = { value: unknown; source: FillSource; previous: unknown; under?: Entry };

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
// the values are those of a reactive document: plain copies
const clone = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class OutingFill {
  private filled = new Map<string, Entry>();

  constructor(private doc: C2cDocument) {}

  private get(field: string) {
    return (this.doc as Record<string, unknown>)[field];
  }

  private set(field: string, value: unknown) {
    (this.doc as Record<string, unknown>)[field] = value;
  }

  // the entry of the value the field still has, if it was filled
  private current(field: string) {
    const entry = this.filled.get(field);
    return entry && same(this.get(field), entry.value) ? entry : undefined;
  }

  // empty, or still as filled: neither entered by the user, nor the value of a saved outing
  fillable(field: string) {
    return isEmpty(this.get(field)) || this.current(field) !== undefined;
  }

  // the value of a field marked as filled, as it is now (values given when the form opened, routes filling it)
  record(source: FillSource, before: Record<string, unknown>) {
    for (const [field, previous] of Object.entries(before)) {
      const value = this.get(field);
      if (!isEmpty(value) && !same(value, previous)) {
        this.filled.set(field, { value, source, previous, under: this.current(field) });
      }
    }
  }

  // the values of the fields an outing would have, as they are now
  snapshot(fields: readonly string[] = TRACK_FIELDS) {
    return Object.fromEntries(fields.map((field) => [field, clone(this.get(field))]));
  }

  // the facts written where the fields are fillable. The days go together: none when the start day was entered
  write(source: FillSource, facts: TrackFacts) {
    const written: string[] = [];
    const keepDays = !this.fillable('date_start');
    for (const [field, value] of Object.entries(facts)) {
      if (value === undefined || (keepDays && (field === 'date_start' || field === 'date_end'))) {
        continue;
      }
      if (!this.fillable(field) || same(this.get(field), value)) {
        continue;
      }
      this.filled.set(field, { value, source, previous: this.get(field), under: this.current(field) });
      this.set(field, Array.isArray(value) ? [...value] : value);
      written.push(field);
    }
    return written;
  }

  // the fields a source filled and the user did not change since go back to what they were before
  giveBack(source: FillSource) {
    const givenBack: string[] = [];
    for (const [field, entry] of [...this.filled]) {
      if (entry.source !== source) {
        continue;
      }
      if (same(this.get(field), entry.value)) {
        this.set(field, clone(entry.previous));
        givenBack.push(field);
        if (entry.under) {
          this.filled.set(field, entry.under);
          continue;
        }
      }
      this.filled.delete(field);
    }
    return givenBack;
  }
}

const EARTH_RADIUS = 6371008.8;
// a climb counts once the track went this much above its last low point: the noise of the GPS elevations does not add
// up to hundreds of metres on a long outing
const CLIMB_THRESHOLD = 10;
// above the highest summit: not an elevation (the time of a tracker point without elevation, read as one)
const MAX_ELEVATION = 9000;

function distance(a: number[], b: number[]) {
  const [lon1, lat1] = toLonLat(a).map((deg) => (deg * Math.PI) / 180);
  const [lon2, lat2] = toLonLat(b).map((deg) => (deg * Math.PI) / 180);
  const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

function climb(elevations: number[]) {
  let gain = 0;
  let low = elevations[0];
  let high = elevations[0];
  for (const elevation of elevations) {
    if (elevation < low) {
      low = elevation;
      high = elevation;
    } else if (elevation > high) {
      high = elevation;
    }
    if (high - low >= CLIMB_THRESHOLD && elevation <= high - CLIMB_THRESHOLD) {
      // gone down from a summit: the climb to it counts, the descent starts a new low
      gain += high - low;
      low = elevation;
      high = elevation;
    }
  }
  return high - low >= CLIMB_THRESHOLD ? gain + high - low : gain;
}

// the distance and elevation gain of a track (geom_detail: GeoJSON in EPSG:3857), in metres. No gain without
// elevations; the points without one (0, as a GPS gives them) are skipped
export function trackFigures(
  geomDetail: string | null | undefined
): Pick<TrackFacts, 'length_total' | 'height_diff_up'> {
  if (!geomDetail) {
    return {};
  }
  const geometry = JSON.parse(geomDetail) as { type: string; coordinates: number[][] | number[][][] };
  const lines = (
    geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : []
  ) as number[][][];
  let length = 0;
  let gain = 0;
  let hasElevation = false;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      length += distance(line[i - 1], line[i]);
    }
    const elevations = line.map((coord) => coord[2]).filter((z) => z && Math.abs(z) < MAX_ELEVATION);
    if (elevations.length > 1) {
      hasElevation = true;
      gain += climb(elevations);
    }
  }
  const figures: Pick<TrackFacts, 'length_total' | 'height_diff_up'> = {};
  if (length) {
    figures.length_total = Math.round(length);
  }
  if (hasElevation) {
    figures.height_diff_up = Math.round(gain);
  }
  return figures;
}

// what a new track tells of its outing: its days (from its times, else the tracker activity's start and duration),
// distance and elevation gain (the tracker's figures, else computed from the track) and activities (the tracker's)
export function trackFacts(
  geomDetail: string | null | undefined,
  times: TrackTimes,
  activity: Activity | null | undefined,
  toDay: (date: Date | string) => string
): TrackFacts {
  const facts: TrackFacts = { ...trackFigures(geomDetail) };
  if (activity?.length) {
    facts.length_total = Math.round(activity.length);
  }
  if (activity?.heightDiffUp) {
    facts.height_diff_up = Math.round(activity.heightDiffUp);
  }
  let start = times.start !== undefined ? toDay(new Date(times.start)) : undefined;
  let end = times.end !== undefined ? toDay(new Date(times.end)) : start;
  if (activity) {
    start = toDay(activity.date);
    end = activity.duration ? toDay(new Date(Date.parse(activity.date) + activity.duration * 1000)) : start;
  }
  if (start) {
    facts.date_start = start;
    facts.date_end = end && end > start ? end : start;
  }
  if (activity?.c2cActivities?.length) {
    facts.activities = [...activity.c2cActivities];
  }
  return facts;
}
