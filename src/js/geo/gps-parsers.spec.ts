import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readFit, readGpx, readKml, readTcx } from './gps-parsers';

const { extractGeometry } = vi.hoisted(() => ({ extractGeometry: vi.fn() }));
vi.mock('@c2corg/fit-parser-extract-geometry', () => ({ extractGeometry }));

const T1 = '2026-01-10T08:00:00Z';
const T2 = '2026-01-10T09:30:00.500Z';
const seconds = (date: string) => Date.parse(date) / 1000;

describe('readGpx', () => {
  const gpx = (body: string, namespace = ' xmlns="http://www.topografix.com/GPX/1/1"') =>
    `<?xml version="1.0"?><gpx version="1.1"${namespace}>${body}</gpx>`;
  const point = (lat: number, lon: number, ele?: number, time?: string, tag = 'trkpt') =>
    `<${tag} lat="${lat}" lon="${lon}">${ele === undefined ? '' : `<ele>${ele}</ele>`}${time ? `<time>${time}</time>` : ''}</${tag}>`;

  it('reads a track as a line per segment, with the elevation and the time (s) of its points', () => {
    const features = readGpx(
      gpx(
        `<trk><name>Col</name><trkseg>${point(45, 6, 1000, T1)}${point(45.1, 6.1, 1100, T2)}</trkseg>` +
          `<trkseg>${point(46, 7, 5)}${point(46.1, 7.1)}</trkseg></trk>`
      )
    );

    expect(features).toEqual([
      {
        name: 'Col',
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [6, 45, 1000, seconds(T1)],
              [6.1, 45.1, 1100, seconds(T2)],
            ],
            [
              [7, 46, 5, 0],
              [7.1, 46.1, 0, 0],
            ],
          ],
        },
      },
    ]);
  });

  it('reads waypoints and routes, in the order of the file', () => {
    const features = readGpx(
      gpx(
        `<wpt lat="45" lon="6"><ele>1200</ele><name>Refuge</name></wpt>` +
          `<rte><name>R</name>${point(45, 6, 1, undefined, 'rtept')}${point(45.1, 6.1, 2, undefined, 'rtept')}</rte>` +
          `<wpt lat="46" lon="7"/>`
      )
    );

    expect(features).toEqual([
      { name: 'Refuge', geometry: { type: 'Point', coordinates: [6, 45, 1200, 0] } },
      {
        name: 'R',
        geometry: {
          type: 'LineString',
          coordinates: [
            [6, 45, 1, 0],
            [6.1, 45.1, 2, 0],
          ],
        },
      },
      { name: undefined, geometry: { type: 'Point', coordinates: [7, 46, 0, 0] } },
    ]);
  });

  it('reads a file without namespace, and keeps the last name of a track', () => {
    const [feature] = readGpx(gpx(`<trk><name>A</name><name>B</name><trkseg>${point(45, 6)}</trkseg></trk>`, ''));

    expect(feature.name).toBe('B');
  });

  it('takes what is not a number for no elevation and no time', () => {
    const [feature] = readGpx(
      gpx(`<trk><trkseg><trkpt lat="45" lon="6"><ele>abc</ele><time>never</time></trkpt></trkseg></trk>`)
    );

    expect(feature.geometry).toEqual({ type: 'MultiLineString', coordinates: [[[6, 45, 0, 0]]] });
  });

  it('gives nothing for another file, an empty one or XML that is broken', () => {
    expect(readGpx(gpx(''))).toEqual([]);
    expect(readGpx('<kml></kml>')).toEqual([]);
    expect(readGpx('<gpx><not closed')).toEqual([]);
    expect(readGpx('')).toEqual([]);
  });
});

describe('readKml', () => {
  const kml = (body: string) =>
    `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">${body}</kml>`;
  const line = (coordinates: string) => `<LineString><coordinates>${coordinates}</coordinates></LineString>`;

  it('reads the points and lines of the placemarks, in their documents and folders', () => {
    const features = readKml(
      kml(
        `<Document><Folder><Placemark><name>P</name><Point><coordinates>6,45</coordinates></Point></Placemark>` +
          `<Placemark>${line('\n 6,45\n 6.1,45.1,20\n')}</Placemark></Folder></Document>`
      )
    );

    expect(features).toEqual([
      { name: 'P', geometry: { type: 'Point', coordinates: [6, 45, 0, 0] } },
      {
        name: undefined,
        geometry: {
          type: 'LineString',
          coordinates: [
            [6, 45, 0, 0],
            [6.1, 45.1, 20, 0],
          ],
        },
      },
    ]);
  });

  it('reads coordinates with spaces around their commas, and exponents', () => {
    const geometries = readKml(
      kml(
        `<Placemark>${line('6, 45, 10 6.5 , 45.5 , 20')}</Placemark><Placemark>${line('1e1,4.5e1,0 2e1,5e1,3')}</Placemark>`
      )
    ).map(({ geometry }) => (geometry as { coordinates: number[][] }).coordinates);

    expect(geometries).toEqual([
      [
        [6, 45, 10, 0],
        [6.5, 45.5, 20, 0],
      ],
      [
        [10, 45, 0, 0],
        [20, 50, 3, 0],
      ],
    ]);
  });

  it('has no geometry for coordinates that are not, for a polygon, nor for mixed geometries', () => {
    const features = readKml(
      kml(
        `<Placemark>${line('6,45 garbage')}</Placemark>` +
          `<Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>6,45 6.1,45.1 6,45.2 6,45</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>` +
          `<Placemark><MultiGeometry>${line('6,45 6.1,45.1')}<Point><coordinates>7,46</coordinates></Point></MultiGeometry></Placemark>`
      )
    );

    expect(features.map(({ geometry }) => geometry)).toEqual([undefined, undefined, undefined]);
  });

  it('reads a multi geometry of lines as a line per part', () => {
    const [feature] = readKml(
      kml(`<Placemark><MultiGeometry>${line('6,45 6.1,45.1')}${line('7,46 7.1,46.1')}</MultiGeometry></Placemark>`)
    );

    expect(feature.geometry).toEqual({
      type: 'MultiLineString',
      coordinates: [
        [
          [6, 45, 0, 0],
          [6.1, 45.1, 0, 0],
        ],
        [
          [7, 46, 0, 0],
          [7.1, 46.1, 0, 0],
        ],
      ],
    });
  });

  it('keeps the last geometry of a placemark', () => {
    const [feature] = readKml(
      kml(`<Placemark><Point><coordinates>6,45</coordinates></Point>${line('6,45 6.1,45.1')}</Placemark>`)
    );

    expect(feature.geometry?.type).toBe('LineString');
  });

  it('reads a gx:Track with the time (s) of its points, and a gx:MultiTrack', () => {
    const track = `<gx:Track><when>${T1}</when><when>${T2}</when><gx:coord>6 45 1000</gx:coord><gx:coord>6.1 45.1 1100</gx:coord></gx:Track>`;
    const [single, multi] = readKml(
      kml(
        `<Placemark><name>Trk</name>${track}</Placemark>` +
          `<Placemark><gx:MultiTrack>${track}<gx:Track><when>${T1}</when><gx:coord>7 46 1</gx:coord></gx:Track></gx:MultiTrack></Placemark>`
      )
    );

    const points = [
      [6, 45, 1000, seconds(T1)],
      [6.1, 45.1, 1100, seconds(T2)],
    ];
    expect(single).toEqual({ name: 'Trk', geometry: { type: 'LineString', coordinates: points } });
    expect(multi.geometry).toEqual({ type: 'MultiLineString', coordinates: [points, [[7, 46, 1, seconds(T1)]]] });
  });

  it('gives nothing for another file', () => {
    expect(readKml(kml(''))).toEqual([]);
    expect(readKml('<gpx></gpx>')).toEqual([]);
    expect(readKml('')).toEqual([]);
  });
});

describe('readTcx', () => {
  const trackpoint = (lat: number, lon: number, alt?: number, time?: string) =>
    `<Trackpoint>${time ? `<Time>${time}</Time>` : ''}<Position><LatitudeDegrees>${lat}</LatitudeDegrees>` +
    `<LongitudeDegrees>${lon}</LongitudeDegrees></Position>${alt === undefined ? '' : `<AltitudeMeters>${alt}</AltitudeMeters>`}</Trackpoint>`;

  const tcx = (body: string) =>
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">${body}</TrainingCenterDatabase>`;

  const coordinatesOf = (source: string) =>
    readTcx(source).map((feature) => (feature.geometry as { coordinates: unknown }).coordinates);

  it('reads the track of a lap: longitude, latitude, altitude and time', () => {
    const source = tcx(
      `<Activities><Activity><Lap><Track>` +
        trackpoint(45.1, 5.7, 1200, T1) +
        trackpoint(45.2, 5.8, 1300, T2) +
        `</Track></Lap></Activity></Activities>`
    );

    expect(coordinatesOf(source)).toEqual([
      [
        [5.7, 45.1, 1200, seconds(T1)],
        [5.8, 45.2, 1300, seconds(T2)],
      ],
    ]);
  });

  it('reads several tracks of a lap as a multi line, and a course too', () => {
    const track = `<Track>${trackpoint(45.1, 5.7)}${trackpoint(45.2, 5.8)}</Track>`;
    const source = tcx(
      `<Activities><Activity><Lap>${track}${track}</Lap></Activity></Activities>` +
        `<Courses><Course>${track}</Course></Courses>`
    );

    expect(readTcx(source).map((feature) => feature.geometry?.type)).toEqual(['MultiLineString', 'LineString']);
  });

  it('skips the tracks with less than two points or without position, and other XML', () => {
    expect(
      coordinatesOf(
        tcx(`<Activities><Activity><Lap><Track>${trackpoint(45.1, 5.7)}</Track></Lap></Activity></Activities>`)
      )
    ).toEqual([]);
    expect(
      coordinatesOf(
        tcx(
          `<Activities><Activity><Lap><Track>${trackpoint(45.1, 5.7)}<Trackpoint></Trackpoint></Track></Lap></Activity></Activities>`
        )
      )
    ).toEqual([]);
    expect(coordinatesOf('<gpx></gpx>')).toEqual([]);
    expect(coordinatesOf('')).toEqual([]);
  });
});

describe('readFit', () => {
  beforeEach(() => extractGeometry.mockReset());

  it('gives the points of the track of the bytes, as one line', () => {
    const points = [
      [6, 45, 1000, 1700000000],
      [6.1, 45.1, 1100, 1700000060],
    ];
    extractGeometry.mockReturnValue(points);
    const bytes = new Uint8Array([14, 16, 1, 2]).buffer;

    expect(readFit(bytes)).toEqual([{ geometry: { type: 'LineString', coordinates: points } }]);
    expect(extractGeometry).toHaveBeenCalledWith(new Uint8Array(bytes));
  });
});
