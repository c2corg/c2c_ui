import { describe, expect, it } from 'vitest';

import {
  cleanZeroElevations,
  documentEditGeometry,
  documentGeometryOf,
  editableParts,
  gpsTrackEditGeometry,
  gpsTrackGeometry,
  importedGeometry,
  positionAlong,
  trackTimes,
} from './document-geometry';
import { type EditGeometry, linesGeometry } from './track-ops';

import { readGpsFile } from '@/js/geo/gps-file-read';
import { fromLonLat, toLonLat } from '@/js/geo/projection';

const gpx = (content: string) =>
  `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${content}</gpx>`;
const pt = (tag: string, lat: number, lon: number, ele = 1000, time?: string) =>
  `<${tag} lat="${lat}" lon="${lon}"><ele>${ele}</ele>${time ? `<time>${time}</time>` : ''}</${tag}>`;
const segment = (lat: number) => `<trkseg>${pt('trkpt', lat, 6.8)}${pt('trkpt', lat + 0.01, 6.81)}</trkseg>`;
const timedTrack = (lat: number, day: string) =>
  `<trk><trkseg>${pt('trkpt', lat, 6.8, 1000, `${day}T12:00:00Z`)}${pt('trkpt', lat + 0.01, 6.81, 1100, `${day}T13:00:00Z`)}</trkseg></trk>`;

// what MapInputRow does with a GPS file
const importFile = (content: string, type = 'o', point: number[] | null = null) => {
  const file = readGpsFile('track.gpx', content)!;
  const lines = file.tracks.flatMap((track) =>
    track.geometry.type === 'LineString' ? [track.geometry.coordinates] : track.geometry.coordinates
  );
  return importedGeometry(lines, type, point);
};
const firstLatitudes = ({ lines }: EditGeometry) => lines.map((line) => Math.round(line[0][1] * 100) / 100);

describe('importedGeometry', () => {
  it('keeps both tracks of a file, and both segments of a track, in order', () => {
    const tracks = importFile(gpx(`<trk>${segment(45.9)}</trk><trk>${segment(46.1)}</trk>`));
    const segments = importFile(gpx(`<trk>${segment(45.9)}${segment(46.1)}</trk>`));
    const several = importFile(gpx(`<trk>${segment(45.9)}${segment(46.0)}</trk><trk>${segment(46.1)}</trk>`));

    expect(firstLatitudes(tracks.geometry)).toEqual([45.9, 46.1]);
    expect(firstLatitudes(segments.geometry)).toEqual([45.9, 46.1]);
    expect(firstLatitudes(several.geometry)).toEqual([45.9, 46.0, 46.1]);
  });

  it('reads a route', () => {
    const { geometry } = importFile(gpx(`<rte>${pt('rtept', 45.9, 6.8)}${pt('rtept', 45.91, 6.81)}</rte>`));

    expect(geometry.lines).toHaveLength(1);
    expect(geometry.lines[0]).toHaveLength(2);
  });

  it('keeps the given point', () => {
    const { geometry } = importFile(gpx(`<trk>${segment(45.9)}</trk>`), 'r', [6, 45]);

    expect(geometry.point).toEqual([6, 45]);
  });

  describe('the order of the tracks', () => {
    it('follows the times, when all the tracks have times', () => {
      const { geometry } = importFile(
        gpx(`${timedTrack(46.1, '2026-01-03')}${timedTrack(45.9, '2026-01-01')}${timedTrack(46.0, '2026-01-02')}`)
      );

      expect(firstLatitudes(geometry)).toEqual([45.9, 46.0, 46.1]);
      // the times are kept in the document
      const detail = linesGeometry(geometry)!.coordinates as number[][][];
      expect(detail.flat().every((position) => position.length === 4)).toBe(true);
    });

    it('follows the times for the segments of a single track', () => {
      const segments = (track: string) => track.replace(/^<trk>(.*)<\/trk>$/s, '$1');
      const { geometry } = importFile(
        gpx(`<trk>${segments(timedTrack(46.1, '2026-01-02'))}${segments(timedTrack(45.9, '2026-01-01'))}</trk>`)
      );

      expect(firstLatitudes(geometry)).toEqual([45.9, 46.1]);
    });

    it('is the order of the file, when a track has no times', () => {
      const { geometry } = importFile(
        gpx(`${timedTrack(46.1, '2026-01-03')}<trk>${segment(45.8)}</trk>${timedTrack(45.9, '2026-01-01')}`)
      );

      expect(firstLatitudes(geometry)).toEqual([46.1, 45.8, 45.9]);
    });
  });

  describe('the times of the track', () => {
    it('come from the timed tracks, when another track has none: the merged track has no times', () => {
      const { geometry, times } = importFile(
        gpx(`<trk>${segment(45.8)}</trk>${timedTrack(45.9, '2026-01-01')}${timedTrack(46.1, '2026-02-01')}`)
      );

      const detail = linesGeometry(geometry)!.coordinates as number[][][];
      expect(detail.flat().every((position) => position.length === 3)).toBe(true);
      expect(times).toEqual({ start: Date.parse('2026-01-01T12:00:00Z'), end: Date.parse('2026-02-01T13:00:00Z') });
    });

    it('start with the earliest track and end with the latest, whatever the order of the file', () => {
      const { times } = importFile(gpx(`${timedTrack(46.1, '2026-02-01')}${timedTrack(45.9, '2026-01-01')}`));

      expect(times).toEqual({ start: Date.parse('2026-01-01T12:00:00Z'), end: Date.parse('2026-02-01T13:00:00Z') });
    });

    it('are none when no track has times', () => {
      expect(importFile(gpx(`<trk>${segment(45.9)}</trk><trk>${segment(46.1)}</trk>`)).times).toEqual({});
    });

    it('are in ms, from lines in seconds', () => {
      expect(
        trackTimes([
          [
            [6, 45, 1000, 1792825200],
            [6, 45, 1100, 1792828800],
          ],
        ])
      ).toEqual({ start: 1792825200 * 1000, end: 1792828800 * 1000 });
      expect(trackTimes([[[6, 45, 1000, NaN]]])).toEqual({});
    });

    it('are in ms, from lines in milliseconds (track-time.ts)', () => {
      expect(
        trackTimes([
          [
            [6, 45, 1000, 1792825200000],
            [6, 45, 1100, 1792828800000],
          ],
        ])
      ).toEqual({ start: 1792825200 * 1000, end: 1792828800 * 1000 });
    });
  });

  describe('the zero elevations', () => {
    // the second point has no elevation (0), 50 m from the first
    const track = gpx(
      `<trk><trkseg>${pt('trkpt', 45.9, 6.8, 1000)}${pt('trkpt', 45.9003, 6.8003, 0)}${pt('trkpt', 45.91, 6.81, 1200)}</trkseg></trk>`
    );
    const elevations = (type: string) => importFile(track, type).geometry.lines[0].map((position) => position[2]);

    it('are fixed for a route, from the nearest point with one', () => {
      expect(elevations('r')).toEqual([1000, 1000, 1200]);
    });

    it('stay as recorded for an outing', () => {
      expect(elevations('o')).toEqual([1000, 0, 1200]);
    });

    it('stay when a point is too far from the others (100 m)', () => {
      const line = [
        [6.8, 45.9, 1000, NaN],
        [6.81, 45.9, 0, NaN],
        [6.82, 45.9, 1200, NaN],
      ];

      expect(cleanZeroElevations(line).map((position) => position[2])).toEqual([1000, 0, 1200]);
      expect(cleanZeroElevations([[6.8, 45.9, 0, NaN]])).toEqual([[6.8, 45.9, 0, NaN]]);
    });
  });

  describe('of an area', () => {
    // a closed square of 0.01°, its south west corner at lat, lon
    const square = (lat: number, lon: number) =>
      `<trk><trkseg>${[
        [lat, lon],
        [lat, lon + 0.01],
        [lat + 0.01, lon + 0.01],
        [lat + 0.01, lon],
        [lat, lon],
      ]
        .map(([la, lo]) => pt('trkpt', la, lo))
        .join('')}</trkseg></trk>`;

    it('makes a polygon of each track, not holes of the first one, closed and in 2D', () => {
      const { geometry } = importFile(gpx(`${square(45.9, 6.8)}${square(46.1, 7.0)}`), 'a');
      const result = linesGeometry(geometry)!;
      const polygons = result.coordinates as number[][][][];

      expect(geometry.polygons).toEqual([0, 1]);
      expect(result.type).toBe('MultiPolygon');
      expect(polygons).toHaveLength(2);
      polygons.forEach((polygon) => {
        expect(polygon).toHaveLength(1);
        expect(polygon[0]).toHaveLength(5);
        expect(polygon[0][0]).toEqual(polygon[0][4]);
        expect(polygon[0][0]).toHaveLength(2);
      });
      expect(firstLatitudes(geometry)).toEqual([45.9, 46.1]);
    });

    it('closes the tracks that are not closed', () => {
      const open = `<trk><trkseg>${pt('trkpt', 46.1, 7.0)}${pt('trkpt', 46.1, 7.01)}${pt('trkpt', 46.11, 7.01)}</trkseg></trk>`;
      const { geometry } = importFile(gpx(`${square(45.9, 6.8)}${open}`), 'a');
      const ring = (linesGeometry(geometry)!.coordinates as number[][][][])[1][0];

      expect(ring).toHaveLength(4);
      expect(ring[0]).toEqual(ring[3]);
    });

    it('still makes a polygon of a single track', () => {
      expect(linesGeometry(importFile(gpx(square(45.9, 6.8)), 'a').geometry)!.type).toBe('Polygon');
    });

    it('has no geometry when the lines are empty', () => {
      expect(importedGeometry([[], []], 'a', null).geometry.lines).toEqual([]);
      expect(linesGeometry(importedGeometry([[], []], 'a', null).geometry)).toBeNull();
    });
  });
});

describe('documentEditGeometry and documentGeometryOf', () => {
  const pointText = (lon: number, lat: number) =>
    JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });
  const detailText = (...lonLats: number[][]) =>
    JSON.stringify({ type: 'LineString', coordinates: lonLats.map((lonLat) => fromLonLat(lonLat)) });

  it('reads the point and the lines of a document in longitude and latitude', () => {
    const geometry = documentEditGeometry({
      type: 'r',
      geometry: { geom: pointText(6, 45), geom_detail: detailText([6, 45, 1000], [6.1, 45.1, 1100]) },
    });

    expect(geometry.point![0]).toBeCloseTo(6, 6);
    expect(geometry.point![1]).toBeCloseTo(45, 6);
    expect(geometry.lines).toHaveLength(1);
    expect(geometry.lines[0][1][0]).toBeCloseTo(6.1, 6);
    expect(geometry.lines[0][1][2]).toBeCloseTo(1100, 6);
    expect(geometry.polygons).toBeUndefined();
  });

  it('reads a document without geometry', () => {
    expect(documentEditGeometry({ type: 'w' })).toEqual({ point: null, lines: [] });
    expect(documentEditGeometry({ type: 'w', geometry: { geom: null, geom_detail: null } })).toEqual({
      point: null,
      lines: [],
    });
  });

  it('gives an area without polygon its rings to draw', () => {
    expect(documentEditGeometry({ type: 'a', geometry: {} })).toEqual({ point: null, lines: [], polygons: [] });
  });

  it('says what can be edited', () => {
    expect(editableParts({ type: 'w' }, false)).toEqual({
      pointEditable: true,
      pointRequired: false,
      linesEditable: false,
    });
    // the georef of an outing is moved, but always there
    expect(editableParts({ type: 'o' }, true)).toEqual({
      pointEditable: true,
      pointRequired: true,
      linesEditable: true,
    });
    expect(editableParts({ type: 'a' }, true).pointEditable).toBe(false);
  });

  it('round trips the geometry of a document through EPSG:3857', () => {
    const document = {
      type: 'r',
      geometry: { geom: pointText(6, 45), geom_detail: detailText([6, 45, 1000], [6.1, 45.1, 1100]) },
    };

    const { geom, geom_detail: detail } = documentGeometryOf(documentEditGeometry(document));

    const [x, y] = JSON.parse(geom!).coordinates as number[];
    expect(toLonLat([x, y])[0]).toBeCloseTo(6, 6);
    expect(JSON.parse(geom!).coordinates).toHaveLength(2);
    const coordinates = JSON.parse(detail!).coordinates as number[][];
    expect(coordinates).toHaveLength(2);
    expect(toLonLat(coordinates[1])[0]).toBeCloseTo(6.1, 6);
    expect(coordinates[1][2]).toBeCloseTo(1100, 6);
  });

  it('gives the middle of the first line to a document with a line and no point', () => {
    const geometry: EditGeometry = {
      point: null,
      lines: [
        [
          [6, 45, NaN, NaN],
          [6.2, 45, NaN, NaN],
        ],
      ],
    };

    const { geom } = documentGeometryOf(geometry);

    expect(toLonLat(JSON.parse(geom!).coordinates as number[])[0]).toBeCloseTo(6.1, 4);
  });

  it('gives no point to a document without any', () => {
    expect(documentGeometryOf({ point: null, lines: [] })).toEqual({ geom: null, geom_detail: null });
  });

  it('does not edit the point of an outing: it is the middle of its line when missing only', () => {
    const geometry: EditGeometry = {
      point: [6, 45],
      lines: [
        [
          [6, 45, NaN, NaN],
          [6.2, 45, NaN, NaN],
        ],
      ],
    };

    const missing = documentGeometryOf(geometry, { pointEditable: false });
    const present = documentGeometryOf(geometry, { pointEditable: false, currentPoint: pointText(7, 46) });

    expect(toLonLat(JSON.parse(missing.geom!).coordinates as number[])[0]).toBeCloseTo(6.1, 4);
    expect('geom' in present).toBe(false);
    expect(present.geom_detail).not.toBeNull();
  });

  it('keeps the georef of an outing the editor has no point for', () => {
    const none: EditGeometry = { point: null, lines: [] };

    const kept = documentGeometryOf(none, { pointRequired: true, currentPoint: pointText(7, 46) });

    expect('geom' in kept).toBe(false);
    expect(documentGeometryOf(none, { pointRequired: true }).geom).toBeNull();
  });

  it('keeps the point of a waypoint alone', () => {
    const { geom, geom_detail: detail } = documentGeometryOf({ point: [6, 45], lines: [] });

    expect(JSON.parse(geom!).type).toBe('Point');
    expect(detail).toBeNull();
  });

  it('drops the times with times: false', () => {
    const geometry: EditGeometry = {
      point: null,
      lines: [
        [
          [6, 45, 1000, 100],
          [6.1, 45, 1100, 200],
        ],
      ],
    };

    const kept = JSON.parse(documentGeometryOf(geometry).geom_detail!).coordinates as number[][];
    const dropped = JSON.parse(documentGeometryOf(geometry, { times: false }).geom_detail!).coordinates as number[][];

    expect(kept[0]).toHaveLength(4);
    expect(dropped[0]).toHaveLength(3);
  });
});

describe('positionAlong', () => {
  const line = [
    [6, 45, NaN, NaN],
    [6.1, 45, NaN, NaN],
    [6.1, 45.1, NaN, NaN],
  ];

  it('gives a position at a fraction of the length of a line', () => {
    expect(positionAlong(line, 0)).toEqual([6, 45]);
    expect(positionAlong(line, 1)[1]).toBeCloseTo(45.1, 6);
    // the second segment is longer than the first (a degree of longitude is shorter)
    expect(positionAlong(line, 0.5)[0]).toBeCloseTo(6.1, 1);
  });
});

describe('the tracks of the GPS files, edited', () => {
  it('are their lines to edit, without a point, NaN where unknown', () => {
    expect(
      gpsTrackEditGeometry({
        type: 'LineString',
        coordinates: [
          [6, 45, 1000, 0],
          [6.01, 45.01, 0, 1792825200],
        ],
      })
    ).toEqual({
      point: null,
      lines: [
        [
          [6, 45, 1000, NaN],
          [6.01, 45.01, 0, 1792825200],
        ],
      ],
    });
  });

  it('come back as the geometry of a track, 0 where unknown, the times kept even when some are missing', () => {
    const geometry: EditGeometry = {
      point: null,
      lines: [
        [
          [6, 45, 1000, 1792825200],
          [6.01, 45.01, NaN, NaN],
        ],
        // a line of a single position: left out
        [[6.1, 45.1, NaN, NaN]],
      ],
    };

    expect(gpsTrackGeometry(geometry)).toEqual({
      type: 'LineString',
      coordinates: [
        [6, 45, 1000, 1792825200],
        [6.01, 45.01, 1000, 0],
      ],
    });
    expect(gpsTrackGeometry({ point: null, lines: [[[6, 45, NaN, NaN]]] })).toBeNull();
  });
});
