import type { Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';

import { crossedAreas, documentFlights, documentPoints, segmentCrossedAreas } from './protection-crossing';

import { fromLonLat } from '@/js/geo/projection';

// a square area of about 1.1 km around (6.000-6.010, 45.000-45.010)
const square: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [6.0, 45.0],
      [6.01, 45.0],
      [6.01, 45.01],
      [6.0, 45.01],
      [6.0, 45.0],
    ],
  ],
};
const area = { id: 1, geometry: square };

// a geometry of the API: EPSG:3857, as JSON
const apiGeometry = (type: string, lonLats: number[][]) =>
  JSON.stringify({ type, coordinates: type === 'Point' ? fromLonLat(lonLats[0]!) : lonLats.map((p) => fromLonLat(p)) });

describe('crossedAreas', () => {
  it('keeps an area a point is in', () => {
    expect(crossedAreas([area], [[6.005, 45.005]])).toEqual([area]);
  });

  it('keeps an area a point is a few metres from, not one far away', () => {
    // 0.0005° of longitude at 45° N is about 39 m
    expect(crossedAreas([area], [[6.0105, 45.005]])).toEqual([area]);
    // 0.01° is about 790 m
    expect(crossedAreas([area], [[6.02, 45.005]])).toEqual([]);
  });

  it('leaves out a hole of the area', () => {
    const withHole = {
      id: 2,
      geometry: {
        type: 'Polygon',
        coordinates: [
          square.coordinates[0]!,
          [
            [6.003, 45.003],
            [6.007, 45.003],
            [6.007, 45.007],
            [6.003, 45.007],
            [6.003, 45.003],
          ],
        ],
      } as Polygon,
    };
    expect(crossedAreas([withHole], [[6.005, 45.005]])).toEqual([]);
  });
});

describe('documentPoints', () => {
  it('reads the track first, in longitude and latitude', () => {
    const points = documentPoints({
      geometry: {
        geom: apiGeometry('Point', [[7, 46]]),
        geom_detail: apiGeometry('LineString', [
          [6.005, 45.005],
          [6.006, 45.006],
        ]),
      },
    });
    expect(points).toHaveLength(2);
    expect(points[0]![0]).toBeCloseTo(6.005, 6);
    expect(points[0]![1]).toBeCloseTo(45.005, 6);
  });

  it('reads the point and the waypoints without a track', () => {
    const points = documentPoints({
      geometry: { geom: apiGeometry('Point', [[6, 45]]) },
      associations: { waypoints: [{ geometry: { geom: apiGeometry('Point', [[6.1, 45.1]]) } }] },
    });
    expect(points).toHaveLength(2);
  });

  it('reads the points of the routes of an outing without a track', () => {
    const points = documentPoints({
      geometry: { geom: apiGeometry('Point', [[6, 45]]) },
      associations: { routes: [{ geometry: { geom: apiGeometry('Point', [[6.1, 45.1]]) } }] },
    });
    expect(points).toHaveLength(2);
    expect(points[1]![0]).toBeCloseTo(6.1);
  });

  it('is empty without a geometry', () => {
    expect(documentPoints(null)).toEqual([]);
    expect(documentPoints({ geometry: { geom: 'not json' } })).toEqual([]);
  });
});

describe('segmentCrossedAreas', () => {
  it('keeps an area a flight passes over, neither of its ends in it', () => {
    expect(
      segmentCrossedAreas(
        [area],
        [
          [
            [5.99, 45.005],
            [6.02, 45.005],
          ],
        ]
      )
    ).toEqual([area]);
  });

  it('leaves out an area beside the flight', () => {
    expect(
      segmentCrossedAreas(
        [area],
        [
          [
            [5.99, 45.02],
            [6.02, 45.02],
          ],
        ]
      )
    ).toEqual([]);
  });
});

describe('documentFlights', () => {
  const waypoint = (type: string, lonLat: number[]) => ({
    waypoint_type: type,
    geometry: { geom: apiGeometry('Point', [lonLat]) },
  });

  it('goes from each take-off to each landing of a route without track', () => {
    const flights = documentFlights({
      geometry: { geom: apiGeometry('Point', [[6.0, 45.0]]) },
      associations: {
        waypoints: [
          waypoint('paragliding_takeoff', [6.0, 45.0]),
          waypoint('summit', [6.1, 45.1]),
          waypoint('paragliding_landing', [6.02, 45.0]),
        ],
      },
    });
    expect(flights).toHaveLength(1);
    expect(flights[0]![0]![0]).toBeCloseTo(6.0);
    expect(flights[0]![1]![0]).toBeCloseTo(6.02);
  });

  it('is empty with a track: the track is tested', () => {
    expect(
      documentFlights({
        geometry: {
          geom_detail: apiGeometry('LineString', [
            [6.0, 45.0],
            [6.02, 45.0],
          ]),
        },
        associations: {
          waypoints: [waypoint('paragliding_takeoff', [6.0, 45.0]), waypoint('paragliding_landing', [6.02, 45.0])],
        },
      })
    ).toEqual([]);
  });
});
