// The fields of an outing filled for the user: its days, distance, elevation gain and activities by a track (a GPS file
// or a tracker activity, through the map or the trace picker), its elevations, ratings, title... by the linked routes,
// its activities by the links that open the form. What was filled is remembered: a later fill can replace it, a value
// the user entered (or the one of a saved outing) never is. When the track is removed or replaced, or a route unlinked,
// the fields it filled that the user did not change since go back to what they were before it.
import { toLonLat } from 'ol/proj';

import type { Activity } from '@/js/apis/tracking-service';
import constants from '@/js/constants';
import { dayAfter, dayIn } from '@/js/time-zone';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export type FillSource = 'prefill' | 'route' | 'track';

// the fields a track fills; the routes may fill them too (height_diff_up)
export const TRACK_FIELDS = ['date_start', 'date_end', 'length_total', 'height_diff_up', 'activities'] as const;
type TrackField = (typeof TRACK_FIELDS)[number];
export type TrackFacts = Partial<Record<TrackField, string | number | string[]>>;

// what the linked routes fill: the fields of propagateRoutePropertiesToOutingProperties(), the activities, the title
// (of the first locale) and the location point (geometry.geom)
const ROUTE_HEIGHTS = [
  'elevation_min',
  'elevation_max',
  'height_diff_down',
  'height_diff_up',
  'height_diff_difficulties',
];
const ROUTE_RATINGS = [
  'global_rating',
  'engagement_rating',
  'equipment_rating',
  'rock_free_rating',
  'ice_rating',
  'labande_global_rating',
  'ski_rating',
  'snowshoe_rating',
  'hiking_rating',
  'via_ferrata_rating',
  'mtb_down_rating',
  'mtb_up_rating',
];
export const ROUTE_FIELDS = [...ROUTE_HEIGHTS, ...ROUTE_RATINGS, 'activities', 'title', 'geom'];
type Facts = Record<string, unknown>;

// the times of the first and last points of a track, in ms, when it has times
export type TrackTimes = { start?: number; end?: number };

type Entry = { value: unknown; source: FillSource; previous: unknown; under?: Entry };

// a track tells better than the routes what the outing was: they never replace what it filled. What the links that
// opened the form gave (the activities) was chosen: the routes do not replace it either
const RANK: Record<FillSource, number> = { route: 0, prefill: 1, track: 1 };

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
// the values are those of a reactive document: plain copies
const clone = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class OutingFill {
  private filled = new Map<string, Entry>();

  constructor(private doc: C2cDocument) {}

  private get(field: string) {
    if (field === 'title') {
      return this.doc.locales?.[0]?.title;
    }
    if (field === 'geom') {
      return this.doc.geometry?.geom;
    }
    return (this.doc as Record<string, unknown>)[field];
  }

  private set(field: string, value: unknown) {
    // a document being edited has its locale and geometry
    if (field === 'title') {
      if (this.doc.locales?.[0]) {
        this.doc.locales[0].title = value as string;
      }
    } else if (field === 'geom') {
      if (this.doc.geometry) {
        this.doc.geometry.geom = value as string;
      }
    } else {
      (this.doc as Record<string, unknown>)[field] = value;
    }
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

  // the fields emptied, as they were before anything filled them
  clear(fields: readonly string[]) {
    for (const field of fields) {
      this.set(field, null);
      this.filled.delete(field);
    }
  }

  // the values of the fields an outing would have, as they are now
  snapshot(fields: readonly string[] = TRACK_FIELDS) {
    return Object.fromEntries(fields.map((field) => [field, clone(this.get(field))]));
  }

  // the facts written where the fields are fillable, not over a fill that outranks the source. The days go together:
  // none when the start day was entered
  write(source: FillSource, facts: Facts) {
    const written: string[] = [];
    const keepDays = !this.fillable('date_start');
    for (const [field, value] of Object.entries(facts)) {
      if (value === undefined || (keepDays && (field === 'date_start' || field === 'date_end'))) {
        continue;
      }
      const under = this.current(field);
      if (!this.fillable(field) || same(this.get(field), value) || (under && RANK[under.source] > RANK[source])) {
        continue;
      }
      this.filled.set(field, { value, source, previous: clone(this.get(field)), under });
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
// distance and elevation gain (the tracker's figures, else computed from the track) and activities (the tracker's).
// The days are those of the place: in the time zone of the track (local without one), or in the offset the tracker
// wrote the date with
export function trackFacts(
  geomDetail: string | null | undefined,
  times: TrackTimes,
  activity: Activity | null | undefined,
  timeZone: string | null = null
): TrackFacts {
  const facts: TrackFacts = { ...trackFigures(geomDetail) };
  if (activity?.length) {
    facts.length_total = Math.round(activity.length);
  }
  if (activity?.heightDiffUp) {
    facts.height_diff_up = Math.round(activity.heightDiffUp);
  }
  let start = times.start !== undefined ? dayIn(new Date(times.start), timeZone) : undefined;
  let end = times.end !== undefined ? dayIn(new Date(times.end), timeZone) : start;
  if (activity) {
    start = dayAfter(activity.date, 0, timeZone);
    end = dayAfter(activity.date, activity.duration ?? 0, timeZone);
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

// the hardest of the values of a rating, by the order of its scale
function hardest(field: string, values: unknown[]) {
  const scale = constants.objectDefinitions.outing?.fields[field]?.values ?? [];
  return values.reduce((a, b) => (scale.indexOf(String(b)) > scale.indexOf(String(a)) ? b : a));
}

// what the linked routes tell of their outing, in the order they were linked: the extreme elevations, the largest
// gains (two routes are mostly variants, or share their approach: a sum would count it twice), the hardest ratings,
// the title and location of the first one, and the activity they all share, if only one
export function routeFacts(routes: C2cDocument[], title: (route: C2cDocument) => string): Facts {
  const facts: Facts = {};
  if (!routes.length) {
    return facts;
  }
  const valuesOf = (field: string) =>
    routes.map((route) => (route as Record<string, unknown>)[field]).filter((value) => !isEmpty(value));
  for (const field of ROUTE_HEIGHTS) {
    const values = valuesOf(field) as number[];
    if (values.length) {
      facts[field] = field === 'elevation_min' ? Math.min(...values) : Math.max(...values);
    }
  }
  for (const field of ROUTE_RATINGS) {
    const values = valuesOf(field);
    if (values.length) {
      facts[field] = hardest(field, values);
    }
  }
  const shared = routes
    .map((route) => route.activities ?? [])
    .reduce((common, activities) => common.filter((activity) => activities.includes(activity)));
  if (shared.length === 1) {
    facts.activities = shared;
  }
  facts.title = title(routes[0]) || undefined;
  facts.geom = routes[0].geometry?.geom ?? undefined;
  return facts;
}
