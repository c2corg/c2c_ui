// The fields of an outing filled for the user: its days, distance, elevation gain and activities by a track (a GPS file
// or a tracker activity, through the map or the trace picker), its elevations, ratings, title... by the linked routes,
// its activities by the links that open the form. What was filled is remembered: a later fill can replace it, a value
// the user entered (or the one of a saved outing) never is. When the track is removed or replaced, or a route unlinked,
// the fields it filled that the user did not change since go back to what they were before it.
import type { Activity } from '@/js/apis/tracking-service';
import constants from '@/js/constants';
import { lineCoordinates } from '@/js/geo/geometry';
import { computeKeyFigures, computeProfile, SMOOTHING_RADIUS, elevationOf } from '@/js/geo/track-statistics';
import { dayAfter, dayIn } from '@/js/time-zone';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export type FillSource = 'prefill' | 'route' | 'track';

// the fields a track fills; the routes may fill them too (height_diff_up)
export const TRACK_FIELDS = ['date_start', 'date_end', 'length_total', 'height_diff_up', 'activities'] as const;
type TrackField = (typeof TRACK_FIELDS)[number];
export type TrackFacts = Partial<Record<TrackField, string | number | string[]>>;

// what the linked routes fill: the fields of propagateRoutePropertiesToOutingProperties(), the activities, the title
// (of the first locale) and the location point (geometry.geom)
export const ROUTE_HEIGHTS = [
  'elevation_min',
  'elevation_max',
  'height_diff_down',
  'height_diff_up',
  'height_diff_difficulties',
];
export const ROUTE_RATINGS = [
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

// the distance and elevation gain of a track (geom_detail: GeoJSON in EPSG:3857), in metres: the key figures of the
// statistics page of the outing (track-statistics.ts). No gain without elevations (0, as a GPS gives them, is none)
export function trackFigures(
  geomDetail: string | null | undefined
): Pick<TrackFacts, 'length_total' | 'height_diff_up'> {
  const lines = geomDetail ? lineCoordinates(JSON.parse(geomDetail) as { type: string }) : [];
  if (!lines.some((line) => line.length > 1)) {
    return {};
  }
  const { distance, heightDiffUp } = computeKeyFigures(computeProfile(lines, SMOOTHING_RADIUS, { pauses: false }));
  const figures: Pick<TrackFacts, 'length_total' | 'height_diff_up'> = {};
  const length = Math.round(distance * 1000);
  if (length) {
    figures.length_total = length;
  }
  if (lines.some((line) => line.filter((coord) => elevationOf(coord) !== null).length > 1)) {
    figures.height_diff_up = Math.round(heightDiffUp);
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
// the title and location of the first one, and the activity they all share, if only one. Only the figures the outing
// shows for its activities (`activities`, else the one the routes share): a rating of another activity (the
// engagement of a mountain route on a rock climbing outing) would be stored, hidden, and found by the searches
export function routeFacts(
  routes: C2cDocument[],
  title: (route: C2cDocument) => string,
  activities: string[] | null = null
): Facts {
  const facts: Facts = {};
  if (!routes.length) {
    return facts;
  }
  const shared = routes
    .map((route) => route.activities ?? [])
    .reduce((common, routeActivities) => common.filter((activity) => routeActivities.includes(activity)));
  if (shared.length === 1) {
    facts.activities = shared;
  }
  const outingActivities = activities?.length ? activities : (facts.activities as string[] | undefined);
  const shown = (field: string) =>
    constants.objectDefinitions.outing?.fields[field]?.isVisibleForActivities(outingActivities) ?? true;
  const valuesOf = (field: string) =>
    routes.map((route) => (route as Record<string, unknown>)[field]).filter((value) => !isEmpty(value));
  for (const field of ROUTE_HEIGHTS.filter(shown)) {
    const values = valuesOf(field) as number[];
    if (values.length) {
      facts[field] = field === 'elevation_min' ? Math.min(...values) : Math.max(...values);
    }
  }
  for (const field of ROUTE_RATINGS.filter(shown)) {
    const values = valuesOf(field);
    if (values.length) {
      facts[field] = hardest(field, values);
    }
  }
  facts.title = title(routes[0]) || undefined;
  facts.geom = routes[0].geometry?.geom ?? undefined;
  return facts;
}
