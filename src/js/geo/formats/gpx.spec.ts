import { describe, expect, it } from 'vitest';

import { readGpx, writeGpx } from './gpx';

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

describe('writeGpx', () => {
  const GPX =
    '<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"' +
    ' xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd"' +
    ' version="1.1" creator="camptocamp.org"';
  const line = {
    type: 'LineString',
    coordinates: [
      [650000, 5700000, 1200.5, 1600000000],
      [650100, 5700100, 1210, 1600000060],
    ],
  };

  it('writes a line as a route, with its elevations and times', () => {
    expect(writeGpx([{ name: 'Tour <& "x">', geometry: line }])).toBe(
      `${GPX}><rte><name><![CDATA[Tour <& "x">]]></name>` +
        '<rtept lat="45.496330778681" lon="5.839049346776889"><ele>1200.5</ele><time>2020-09-13T12:26:40Z</time></rtept>' +
        '<rtept lat="45.496960453696005" lon="5.839947662061008"><ele>1210</ele><time>2020-09-13T12:27:40Z</time></rtept>' +
        '</rte></gpx>'
    );
    expect(writeGpx([{ geometry: line }], { decimals: 7 })).toContain('<rtept lat="45.4963308" lon="5.8390493">');
  });

  it('writes lines as a track, a point as a waypoint, and no polygon', () => {
    const multi = { type: 'MultiLineString', coordinates: [[[650000, 5700000]], [[650100, 5700100]]] };
    expect(writeGpx([{ geometry: multi }])).toBe(
      `${GPX}><trk><trkseg><trkpt lat="45.496330778681" lon="5.839049346776889"/></trkseg>` +
        '<trkseg><trkpt lat="45.496960453696005" lon="5.839947662061008"/></trkseg></trk></gpx>'
    );
    expect(writeGpx([{ name: 'P', geometry: { type: 'Point', coordinates: [650000, 5700000] } }])).toBe(
      `${GPX}><wpt lat="45.496330778681" lon="5.839049346776889"><name>P</name></wpt></gpx>`
    );
    expect(writeGpx([{ geometry: { type: 'Polygon', coordinates: [] } }])).toBe(`${GPX}/>`);
  });
});
