import { describe, expect, it } from 'vitest';

import { isFloorBelow } from './airspaces';
import { crossedAirspaces, isParaglidingDocument, MAX_FLOOR_FLIGHT_LEVEL, pointsExtent } from './airspaces-crossing';

import type { AirspaceFeature } from '@/js/apis/airspaces-service';

// a square around Annecy (WGS84)
const SQUARE = [
  [
    [
      [6.0, 45.8],
      [6.3, 45.8],
      [6.3, 46.0],
      [6.0, 46.0],
      [6.0, 45.8],
    ],
  ],
];

const FEET = 1;
const FLIGHT_LEVEL = 6;
const METER = 0;
const GROUND = 0;
const SEA_LEVEL = 1;

const airspace = (id: string, floor: [number | null, number | null, number | null] = [0, FEET, GROUND]) =>
  ({
    type: 'Feature',
    id,
    geometry: { type: 'MultiPolygon', coordinates: SQUARE },
    properties: {
      openaip_id: id,
      name: id,
      type: 4,
      lower_value: floor[0],
      lower_unit: floor[1],
      lower_datum: floor[2],
      upper_value: 4500,
      upper_unit: FEET,
      upper_datum: SEA_LEVEL,
    },
  }) as AirspaceFeature;

const INSIDE = [6.1, 45.9];
const OUTSIDE = [5.5, 45.9];
const EAST = [6.6, 45.9];

describe('isFloorBelow', () => {
  it('keeps the floors under the flight level, above the ground or unknown', () => {
    const below = (floor: [number | null, number | null, number | null]) =>
      isFloorBelow(airspace('a', floor).properties, MAX_FLOOR_FLIGHT_LEVEL);
    expect(MAX_FLOOR_FLIGHT_LEVEL).toBe(115);
    expect(below([95, FLIGHT_LEVEL, 2])).toBe(true);
    expect(below([115, FLIGHT_LEVEL, 2])).toBe(false);
    expect(below([125, FLIGHT_LEVEL, 2])).toBe(false);
    expect(below([11000, FEET, SEA_LEVEL])).toBe(true);
    expect(below([12000, FEET, SEA_LEVEL])).toBe(false);
    expect(below([3000, METER, SEA_LEVEL])).toBe(true);
    expect(below([4000, METER, SEA_LEVEL])).toBe(false);
    // above the ground: under any flight level a paraglider reaches
    expect(below([300, METER, GROUND])).toBe(true);
    // better shown than missed
    expect(below([null, null, null])).toBe(true);
  });
});

describe('crossedAirspaces', () => {
  const ids = (airspaces: { openaip_id?: unknown }[]) => airspaces.map(({ openaip_id: id }) => id);
  const at = (points: number[][], flights: number[][][] = []) => ({ track: null, points, flights });

  it('lists the airspaces a point is in, not those it is near', () => {
    expect(ids(crossedAirspaces([airspace('ctr')], at([INSIDE])))).toEqual(['ctr']);
    expect(crossedAirspaces([airspace('ctr')], at([OUTSIDE, EAST]))).toEqual([]);
  });

  it('lists the airspaces a flight crosses, from a take-off to a landing both outside', () => {
    expect(ids(crossedAirspaces([airspace('ctr')], at([OUTSIDE, EAST], [[OUTSIDE, EAST]])))).toEqual(['ctr']);
  });

  it('lists the airspaces a track crosses between two of its points, both outside', () => {
    const track = { track: [[OUTSIDE, EAST]], points: [OUTSIDE, EAST], flights: [] };
    expect(ids(crossedAirspaces([airspace('ctr')], track))).toEqual(['ctr']);
    // a track that stays out of it
    const away = [OUTSIDE, [5.5, 46.5], [6.6, 46.5]];
    expect(crossedAirspaces([airspace('ctr')], { track: [away], points: away, flights: [] })).toEqual([]);
    // a track all inside it
    const inside = [INSIDE, [6.2, 45.95]];
    expect(ids(crossedAirspaces([airspace('ctr')], { track: [inside], points: inside, flights: [] }))).toEqual(['ctr']);
  });

  it('leaves out the airspaces whose floor is at FL 115 or higher', () => {
    const airspaces = [airspace('high', [125, FLIGHT_LEVEL, 2]), airspace('low', [5500, FEET, SEA_LEVEL])];
    expect(ids(crossedAirspaces(airspaces, at([INSIDE])))).toEqual(['low']);
  });

  it('lists the lowest first, each once', () => {
    const airspaces = [airspace('tma', [5500, FEET, SEA_LEVEL]), airspace('ctr'), airspace('ctr')];
    expect(ids(crossedAirspaces(airspaces, at([INSIDE])))).toEqual(['ctr', 'tma']);
  });
});

describe('isParaglidingDocument', () => {
  it('is an outing or a route of paragliding, a take-off or a landing', () => {
    expect(isParaglidingDocument({ type: 'o', activities: ['paragliding'] })).toBe(true);
    expect(isParaglidingDocument({ type: 'r', activities: ['hiking', 'paragliding'] })).toBe(true);
    expect(isParaglidingDocument({ type: 'w', waypoint_type: 'paragliding_takeoff' })).toBe(true);
    expect(isParaglidingDocument({ type: 'w', waypoint_type: 'paragliding_landing' })).toBe(true);
  });

  it('is not one of the other activities or waypoints', () => {
    expect(isParaglidingDocument({ type: 'o', activities: ['hiking'] })).toBe(false);
    expect(isParaglidingDocument({ type: 'r', activities: null })).toBe(false);
    expect(isParaglidingDocument({ type: 'w', waypoint_type: 'summit' })).toBe(false);
    expect(isParaglidingDocument({ type: 'i', activities: ['paragliding'] })).toBe(false);
    expect(isParaglidingDocument(null)).toBe(false);
  });
});

describe('pointsExtent', () => {
  it('is the box of the points, or null without any', () => {
    expect(pointsExtent([INSIDE, OUTSIDE, EAST])).toEqual([5.5, 45.9, 6.6, 45.9]);
    expect(pointsExtent([])).toBeNull();
  });
});
