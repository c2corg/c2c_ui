import type { Polygon } from 'geojson';
import { describe, expect, it } from 'vitest';

import {
  crossedAreas,
  documentFlights,
  documentPoints,
  documentTrack,
  meetingPoint,
  pointsDistance,
  segmentCrossedAreas,
  trackRelation,
} from './protection-crossing';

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
          [6.007, 45.006],
        ]),
      },
    });
    expect(points).toHaveLength(3);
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

  it('reads only the point of a waypoint, an image or an incident, not those of what it is linked to', () => {
    const linked = [{ geometry: { geom: apiGeometry('Point', [[6.1, 45.1]]) } }];
    for (const type of ['w', 'i', 'x']) {
      const points = documentPoints({
        type,
        geometry: { geom: apiGeometry('Point', [[6, 45]]) },
        associations: { waypoints: linked, routes: linked },
      });
      expect(points).toHaveLength(1);
      expect(points[0]![0]).toBeCloseTo(6);
    }
  });

  it('is empty without a geometry', () => {
    expect(documentPoints(null)).toEqual([]);
    expect(documentPoints({ geometry: { geom: 'not json' } })).toEqual([]);
  });
});

describe('documentTrack', () => {
  const track = (...lonLats: number[][]) => ({ geometry: { geom_detail: apiGeometry('LineString', lonLats) } });

  it('is none for a track of two points or of a few metres', () => {
    expect(documentTrack(track([6, 45], [6.02, 45]))).toBeNull();
    expect(documentTrack(track([6, 45], [6.0001, 45], [6.0002, 45]))).toBeNull();
    expect(documentTrack(track([6, 45], [6.01, 45], [6.02, 45]))).toHaveLength(1);
    // tested by its points, with that of the document
    expect(
      documentPoints({ geometry: { ...track([6, 45], [6.02, 45]).geometry, geom: apiGeometry('Point', [[6, 45]]) } })
    ).toHaveLength(3);
  });

  it('keeps the lines apart, and their ends once thinned', () => {
    const line = (lat: number) => Array.from({ length: 3001 }, (_, i) => fromLonLat([6 + i / 1e5, lat]));
    const geom_detail = JSON.stringify({ type: 'MultiLineString', coordinates: [line(45), line(45.1)] });
    const lines = documentTrack({ geometry: { geom_detail } })!;
    expect(lines).toHaveLength(2);
    expect(lines.flat().length).toBeLessThan(2100);
    expect(lines[0]!.at(-1)![0]).toBeCloseTo(6.03, 6);
  });
});

describe('trackRelation', () => {
  it('measures the track inside the area, its points far from the outline', () => {
    const relation = trackRelation(square, [
      [
        [5.98, 45.005],
        [6.02, 45.005],
      ],
    ])!;
    // 0.01° of longitude at 45° N: 786 m
    expect(relation.crossed).toBeGreaterThan(780);
    expect(relation.crossed).toBeLessThan(790);
    expect(relation.distance).toBe(0);
  });

  it('does not take a track along the outline for one that crosses it', () => {
    const along = (lat: number) => trackRelation(square, [[5.99, 6.005, 6.02].map((lon) => [lon, lat])]);
    // 0.0005° of latitude: 56 m
    expect(along(45.0105)!.crossed).toBe(0);
    expect(along(45.0105)!.distance).toBeCloseTo(55.6, 0);
    expect(along(45.02)).toBeNull();
  });

  it('tells where on the track it meets the area, or passes the closest to it', () => {
    const track = (lat: number) => [[5.97, 5.98, 5.99, 6.02, 6.03].map((lon) => [lon, lat])];
    // a third of the way from the third point to the fourth
    expect(trackRelation(square, track(45.005))!.position).toBeCloseTo(3.33, 1);
    const beside = trackRelation(square, track(45.0105))!.position;
    expect(beside).toBeGreaterThan(3.3);
    expect(beside).toBeLessThan(3.7);
    // the other way round
    const back = track(45.005).map((line) => [...line].reverse());
    expect(trackRelation(square, back)!.position).toBeCloseTo(2.33, 1);
    // from inside
    const inside = [
      [6.005, 45.005],
      [6.005, 45.02],
    ];
    expect(trackRelation(square, [inside])!.position).toBe(1);
  });

  it('tells an area crossed from one passed later on the same segment', () => {
    const box = (west: number, south: number, east: number, north: number): Polygon => ({
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    });
    const track = [[6, 6.02, 6.03].map((lon) => [lon, 45])];
    const crossed = trackRelation(box(6.002, 44.999, 6.003, 45.001), track)!;
    const beside = trackRelation(box(6.018, 45.0004, 6.019, 45.0014), track)!;
    expect(crossed.position).toBeCloseTo(1.1);
    expect(beside.crossed).toBe(0);
    expect(beside.position).toBeGreaterThan(1.8);
  });

  it('does not join two lines of the track over the area', () => {
    expect(
      trackRelation(square, [
        [
          [5.97, 45.005],
          [5.98, 45.005],
        ],
        [
          [6.03, 45.005],
          [6.04, 45.005],
        ],
      ])
    ).toBeNull();
  });
});

describe('meetingPoint', () => {
  it('is the middle point in the area, or else one close to it', () => {
    const [far, near, a, b, c] = [
      [5.9, 45.005],
      [6.0105, 45.005],
      [6.002, 45.005],
      [6.004, 45.005],
      [6.006, 45.005],
    ];
    expect(meetingPoint([square], [[far!], [near!], [a!], [b!], [c!]])).toBe(b);
    expect(meetingPoint([square], [[far!], [near!]])).toBe(near);
    expect(meetingPoint([square], [[far!]])).toBeNull();
  });

  it('is on the track that crosses the area between two of its points', () => {
    const track = [
      [5.98, 45.002],
      [6.03, 45.002],
    ];
    const [lon, lat] = meetingPoint([square], [track])!;
    expect(lon).toBeCloseTo(6.005, 2);
    expect(lat).toBeCloseTo(45.002);
  });
});

describe('pointsDistance', () => {
  it('is 0 in the area, else the distance to its outline', () => {
    expect(pointsDistance(square, [[6.005, 45.005]])).toBe(0);
    expect(
      pointsDistance(square, [
        [6.0105, 45.005],
        [7, 46],
      ])
    ).toBeCloseTo(39.3, 0);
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
            [6.01, 45.0],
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
