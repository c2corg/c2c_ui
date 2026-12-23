import { describe, expect, it } from 'vitest';

import { readKml, writeKml } from './kml';

const T1 = '2026-01-10T08:00:00Z';
const T2 = '2026-01-10T09:30:00.500Z';
const seconds = (date: string) => Date.parse(date) / 1000;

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

describe('writeKml', () => {
  const KML =
    '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"' +
    ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"' +
    ' xsi:schemaLocation="http://www.opengis.net/kml/2.2 https://developers.google.com/kml/schema/kml22gx.xsd"';
  const line = {
    type: 'LineString',
    coordinates: [
      [650000, 5700000, 1200.5, 1600000000],
      [650100, 5700100, 1210, 1600000060],
    ],
  };

  it('writes the names in CDATA only when needed', () => {
    const point = { type: 'Point', coordinates: [0, 0] };
    expect(writeKml([{ name: 'Voie normale > sud', geometry: point }])).toContain('<name>Voie normale &gt; sud</name>');
    expect(writeKml([{ name: 'a  b', geometry: point }])).toContain('<name><![CDATA[a  b]]></name>');
  });

  it('writes KML with the elevations, not the times', () => {
    expect(writeKml([{ name: 'Tour', geometry: line }])).toBe(
      `${KML}><Placemark><name>Tour</name><LineString><coordinates>` +
        '5.839049346776889,45.496330778681,1200.5 5.839947662061008,45.496960453696005,1210' +
        '</coordinates></LineString></Placemark></kml>'
    );
    const polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [650000, 5700000],
          [650100, 5700000],
          [650000, 5700000],
        ],
      ],
    };
    expect(writeKml([{ geometry: polygon }])).toBe(
      `${KML}><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>` +
        '5.839049346776889,45.496330778681 5.839947662061008,45.496330778681 5.839049346776889,45.496330778681' +
        '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>'
    );
  });
});
