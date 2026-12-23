import { describe, expect, it } from 'vitest';

import { type GpsTrack, lonLatExtent, mergeTracks, outingTrackText, trackFigures, tracksToGpx } from './gps-file';
import { readGpsFile } from './gps-file-read';

const gpx = (body: string) =>
  `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;

const t = (iso: string) => Date.parse(iso) / 1000;

const track = (coordinates: number[][], extra: Partial<GpsTrack> = {}): GpsTrack => ({
  id: extra.id ?? 'a',
  name: 'Track',
  geometry: { type: 'LineString', coordinates },
  color: '#e6194b',
  visible: true,
  ...extra,
});

describe('readGpsFile', () => {
  it('reads the tracks, their segments, and the waypoints of a GPX file, in degrees', () => {
    const file = readGpsFile(
      'Grand Veymont.gpx',
      gpx(
        '<wpt lat="44.87" lon="5.52"><ele>2341</ele><name>Summit</name></wpt>' +
          '<trk><name>Ascent</name>' +
          '<trkseg><trkpt lat="44.85" lon="5.50"><ele>1200</ele><time>2026-06-01T07:00:00Z</time></trkpt>' +
          '<trkpt lat="44.86" lon="5.51"><ele>1800</ele><time>2026-06-01T08:00:00Z</time></trkpt></trkseg>' +
          '<trkseg/>' +
          '<trkseg><trkpt lat="44.86" lon="5.51"><ele>1800</ele><time>2026-06-01T08:30:00Z</time></trkpt>' +
          '<trkpt lat="44.87" lon="5.52"><ele>2341</ele><time>2026-06-01T09:30:00Z</time></trkpt></trkseg>' +
          '</trk>'
      )
    )!;

    expect(file.name).toBe('Grand Veymont.gpx');
    expect(file.waypoints).toEqual([{ name: 'Summit', coordinates: [5.52, 44.87, 2341, 0] }]);
    expect(file.tracks).toHaveLength(1);
    expect(file.tracks[0].name).toBe('Ascent');
    // the empty segment is dropped
    expect(file.tracks[0].geometry).toEqual({
      type: 'MultiLineString',
      coordinates: [
        [
          [5.5, 44.85, 1200, t('2026-06-01T07:00:00Z')],
          [5.51, 44.86, 1800, t('2026-06-01T08:00:00Z')],
        ],
        [
          [5.51, 44.86, 1800, t('2026-06-01T08:30:00Z')],
          [5.52, 44.87, 2341, t('2026-06-01T09:30:00Z')],
        ],
      ],
    });
  });

  it('keeps the time of points without elevation (XYM) as the time, not the elevation', () => {
    const file = readGpsFile(
      'no-ele.gpx',
      gpx(
        '<trk><trkseg><trkpt lat="45" lon="6"><time>2026-06-01T07:00:00Z</time></trkpt>' +
          '<trkpt lat="45.01" lon="6.01"><time>2026-06-01T07:10:00Z</time></trkpt></trkseg></trk>'
      )
    )!;

    const line = (file.tracks[0].geometry.coordinates as number[][][])[0];
    expect(line[0]).toEqual([6, 45, 0, t('2026-06-01T07:00:00Z')]);
  });

  it('reads the third value of a point as its time when it is one (a tracker point without elevation)', () => {
    const file = readGpsFile(
      'activity.json',
      JSON.stringify({
        type: 'LineString',
        coordinates: [
          [6, 45, 1792825200],
          [6.01, 45.01, 1792828800],
        ],
      })
    );

    expect(file!.tracks[0].geometry.coordinates).toEqual([
      [6, 45, 0, 1792825200],
      [6.01, 45.01, 0, 1792828800],
    ]);
  });

  it('skips what is not a position, without failing, and keeps the valid features', () => {
    const file = readGpsFile(
      'broken.geojson',
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Point' } },
          { type: 'Feature', geometry: { type: 'LineString', coordinates: [null, null] } },
          { type: 'Feature', geometry: { type: 'LineString', coordinates: 'x' } },
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [
                [6, 45],
                ['a', 1],
                [6.1, 45.1],
              ],
            },
          },
        ],
      })
    );

    expect(file!.tracks).toHaveLength(1);
    expect(file!.tracks[0].geometry.coordinates).toEqual([
      [6, 45, 0, 0],
      [6.1, 45.1, 0, 0],
    ]);
    expect(readGpsFile('broken.geojson', '{"type":"Point"}')).toBeNull();
  });

  it('names a track without a name after its file', () => {
    const file = readGpsFile(
      'my-hike.gpx',
      gpx('<rte><rtept lat="45" lon="6"/><rtept lat="45.01" lon="6.01"/></rte>')
    )!;

    expect(file.tracks[0].name).toBe('my-hike');
    expect(file.tracks[0].geometry.type).toBe('LineString');
  });

  it('reads a GeoJSON file', () => {
    const file = readGpsFile(
      'line.geojson',
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Line' },
            geometry: {
              type: 'LineString',
              coordinates: [
                [6, 45, 1000],
                [6.01, 45.01, 1100],
              ],
            },
          },
        ],
      })
    )!;

    expect(file.tracks[0].name).toBe('Line');
    expect(file.tracks[0].geometry.coordinates).toEqual([
      [6, 45, 1000, 0],
      [6.01, 45.01, 1100, 0],
    ]);
  });

  it('reads a KML file', () => {
    const file = readGpsFile(
      'line.kml',
      '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>K</name><LineString>' +
        '<coordinates>6,45,1000 6.01,45.01,1100</coordinates></LineString></Placemark></kml>'
    )!;

    expect(file.tracks[0].name).toBe('K');
    expect(file.tracks[0].geometry.coordinates).toEqual([
      [6, 45, 1000, 0],
      [6.01, 45.01, 1100, 0],
    ]);
  });

  it('skips the geometry collections and polygons of a GeoJSON file, and a name that is not a text', () => {
    const line = {
      type: 'LineString',
      coordinates: [
        [6, 45],
        [6.01, 45.01],
      ],
    };
    const file = readGpsFile(
      'mixed.geojson',
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: [line] } },
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [6, 45],
                  [6.1, 45],
                  [6, 45.1],
                  [6, 45],
                ],
              ],
            },
          },
          { type: 'Feature', properties: { name: 123 }, geometry: line },
        ],
      })
    )!;

    expect(file.tracks).toHaveLength(1);
    expect(file.tracks[0].name).toBe('mixed (3)');
  });

  it('gives null for a file without tracks nor waypoints', () => {
    expect(readGpsFile('empty.gpx', gpx(''))).toBeNull();
    expect(readGpsFile('notes.txt', 'hello')).toBeNull();
    // bytes too few to be a FIT file
    expect(readGpsFile('ride.fit', new ArrayBuffer(2))).toBeNull();
  });
});

describe('the tracks of the GPS files', () => {
  it('gives the extent of tracks and waypoints', () => {
    expect(
      lonLatExtent(
        [
          track([
            [6, 45],
            [6.1, 45.2],
          ]),
        ],
        [{ name: '', coordinates: [5.9, 45.1, 0, 0] }]
      )
    ).toEqual([5.9, 45, 6.1, 45.2]);
    expect(lonLatExtent([])).toBeNull();
    // more points than a function call takes arguments
    const long = Array.from({ length: 300000 }, (_, i) => [6 + i / 1e6, 45]);
    expect(lonLatExtent([track(long)])).toEqual([6, 45, 6 + 299999 / 1e6, 45]);
  });

  it('merges tracks in the order of their start times', () => {
    const later = track(
      [
        [6.1, 45.1, 0, t('2026-06-01T09:00:00Z')],
        [6.2, 45.2, 0, t('2026-06-01T10:00:00Z')],
      ],
      { id: 'later' }
    );
    // in milliseconds, as some tracks are
    const earlier = track(
      [
        [6, 45, 0, t('2026-06-01T07:00:00Z') * 1000],
        [6.1, 45.1, 0, t('2026-06-01T08:00:00Z') * 1000],
      ],
      { id: 'earlier' }
    );

    const merged = mergeTracks([later, earlier], 'Both');

    expect(merged.name).toBe('Both');
    expect(merged.geometry).toEqual({
      type: 'MultiLineString',
      coordinates: [earlier.geometry.coordinates, later.geometry.coordinates],
    });
  });

  it('merges tracks in their order when one has no time', () => {
    const timed = track([
      [6, 45, 0, t('2026-06-01T07:00:00Z')],
      [6.1, 45.1, 0, t('2026-06-01T08:00:00Z')],
    ]);
    const untimed = track([
      [6.1, 45.1, 0, 0],
      [6.2, 45.2, 0, 0],
    ]);

    expect(mergeTracks([untimed, timed], 'Both').geometry.coordinates).toEqual([
      untimed.geometry.coordinates,
      timed.geometry.coordinates,
    ]);
  });

  it('gives the distance and the climbs of a track', () => {
    const figures = trackFigures(
      track([
        [6, 45, 1000, 0],
        [6, 45.01, 1500, 0],
      ])
    );

    expect(figures.distance).toBeCloseTo(1.11, 2);
    expect(figures.heightDiffUp).toBe(500);
    expect(figures.heightDiffDown).toBe(0);
    expect(figures.totalTime).toBeNull();
  });

  it('writes a GPX file, in degrees', () => {
    const text = tracksToGpx(
      [
        track([
          [6, 45, 1000, 0],
          [6.01, 45.01, 1100, 0],
        ]),
      ],
      [{ name: 'Hut', coordinates: [6, 45, 0, 0] }]
    );

    expect(text).toContain('<wpt lat="45" lon="6"><name>Hut</name></wpt>');
    expect(text).toContain('<trk><name>Track</name><trkseg><trkpt lat="45" lon="6"><ele>1000</ele></trkpt>');
    // and it reads back
    expect(readGpsFile('back.gpx', text)!.tracks[0].geometry.type).toBe('MultiLineString');
  });

  it('writes the track of a new outing as GeoJSON in degrees, rounded', () => {
    expect(
      JSON.parse(
        outingTrackText(
          track([
            [6.123456789, 45.987654321, 1000.04, 0],
            [6.2, 45.1, 1100, 0],
          ])
        )
      )
    ).toEqual({
      type: 'LineString',
      coordinates: [
        [6.123457, 45.987654, 1000, 0],
        [6.2, 45.1, 1100, 0],
      ],
    });
  });
});
