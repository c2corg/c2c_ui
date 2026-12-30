// Which airspaces a paragliding document crosses (c2corg/c2c_ui#5359): those its track crosses, segment by segment, or
// else those its points are in and its flights from take-off to landing cross, as for the sensitive areas
// (protection-crossing.ts). Only those whose floor is under FL 115: higher, a paraglider rarely reaches them
import { type AirspaceProperties, airspacesUnder, isFloorBelow } from './airspaces';
import {
  crossedAreas,
  documentFlights,
  documentPoints,
  documentTrack,
  type LocatedDocument,
  segmentCrossedAreas,
  trackRelation,
} from './protection-crossing';

import type { AirspaceFeature } from '@/js/apis/airspaces-service';

export const MAX_FLOOR_FLIGHT_LEVEL = 115;

type Position = number[];
type Extent = [number, number, number, number];

// a document of the API, as far as the notice goes
export interface FlownDocument extends LocatedDocument {
  activities?: string[] | null;
}

/** Is it a document of paragliding: an outing or a route of the activity, a take-off or a landing? */
export function isParaglidingDocument(document: FlownDocument | null | undefined): boolean {
  if (!document) return false;
  if (document.type === 'w') {
    return document.waypoint_type === 'paragliding_takeoff' || document.waypoint_type === 'paragliding_landing';
  }
  return (document.type === 'r' || document.type === 'o') && !!document.activities?.includes('paragliding');
}

// what of a document is tested against the airspaces
export interface FlownGeometry {
  // its track (its lines), null without one
  track: Position[][] | null;
  // its track as points, or else its point and those of its waypoints and routes
  points: Position[];
  // from take-off to landing, without a track
  flights: Position[][];
}

/** The track, the points and the flights of a document, to test against the airspaces (see protection-crossing.ts). */
export function flownGeometry(document: FlownDocument | null | undefined): FlownGeometry {
  return { track: documentTrack(document), points: documentPoints(document), flights: documentFlights(document) };
}

/** The box of the points (longitude, latitude), null without any. */
export function pointsExtent(points: Position[]): Extent | null {
  if (!points.length) return null;
  const extent: Extent = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    extent[0] = Math.min(extent[0], x!);
    extent[1] = Math.min(extent[1], y!);
    extent[2] = Math.max(extent[2], x!);
    extent[3] = Math.max(extent[3], y!);
  }
  return extent;
}

/**
 * The airspaces under FL 115 that the track crosses (between two of its points too), or else that one of the points is
 * in or one of the flights crosses the outline of; each once, the lowest first: those a pilot meets first.
 */
export function crossedAirspaces(
  airspaces: AirspaceFeature[],
  { track, points, flights }: FlownGeometry
): AirspaceProperties[] {
  const low = airspaces.filter((airspace) => isFloorBelow(airspace.properties, MAX_FLOOR_FLIGHT_LEVEL));
  // in it, not near it: an airspace is a line in the sky, not a crag on a map
  const crossed = new Set(
    track
      ? low.filter((airspace) => trackRelation(airspace.geometry, track, 0) !== null)
      : [...crossedAreas(low, points, 0), ...segmentCrossedAreas(low, flights)]
  );
  return airspacesUnder(low.filter((airspace) => crossed.has(airspace)));
}
