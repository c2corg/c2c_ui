// The readers of the GPS files kept the behaviour of the OpenLayers ones they replaced. The fixtures are files (GPX,
// KML, TCX and FIT, valid and broken, with the habits of the real ones) and expected.json holds what the OpenLayers
// readers (ol 10.11.0 in jsdom, the code of the app before its removal: `GPX`, `KML`, the `TCX` and `FIT` classes with
// the order in which it tried the formats) read from each of them. The expected file of a case is the first format
// that gave a file (gpsFileOf), exactly as the app did.
//
// A difference is a failure, unless it is listed in `deviations` of expected.json with the reason: those are chosen,
// the others would be regressions. A new reader must keep passing this spec, the fixtures are never regenerated from
// the readers they check.
import { describe, expect, it } from 'vitest';

import { type GpsFile, gpsFileOf, type ReadFeature } from './gps-file';
import { readGpsFile } from './gps-file-read';

type Attempt = { format: string; features: ReadFeature[] };
type Case = { fileName: string; file: string; attempts: Attempt[]; deviation?: string };

const files = import.meta.glob('./fixtures/ol-parity/*', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const cases = (JSON.parse(files['./fixtures/ol-parity/expected.json']) as Record<string, Case>) ?? {};

const contentOf = (file: string): string | ArrayBuffer => {
  const content = files[`./fixtures/ol-parity/${file}`];
  if (!file.endsWith('.b64')) return content;
  const bytes = Uint8Array.from(atob(content.trim()), (char) => char.charCodeAt(0));
  return bytes.buffer;
};

// what is compared: the ids, the colours and the date of adding are made at reading
const compared = (file: GpsFile | null) =>
  file && {
    name: file.name,
    tracks: file.tracks.map(({ name, geometry }) => ({ name, geometry })),
    waypoints: file.waypoints,
  };

function expectedOf(item: Case): GpsFile | null {
  for (const { features } of item.attempts) {
    const file = gpsFileOf(item.fileName, features);
    if (file) return file;
  }
  return null;
}

describe('the readers of the GPS files against the OpenLayers ones', () => {
  const entries = Object.entries(cases);

  it('has the cases of every format', () => {
    expect(entries.length).toBeGreaterThanOrEqual(50);
    for (const extension of ['.gpx', '.kml', '.tcx', '.fit.b64']) {
      expect(entries.filter(([, item]) => item.file.endsWith(extension)).length).toBeGreaterThan(3);
    }
    // every fixture is a case and every case has its fixture
    const fixtures = Object.keys(files)
      .map((path) => path.replace('./fixtures/ol-parity/', ''))
      .filter((name) => name !== 'expected.json')
      .sort();
    expect(entries.map(([, item]) => item.file).sort()).toEqual(fixtures);
  });

  describe.each(entries.filter(([, item]) => !item.deviation))('%s', (_name, item) => {
    it('reads what the OpenLayers readers read', () => {
      expect(compared(readGpsFile(item.fileName, contentOf(item.file)))).toEqual(compared(expectedOf(item)));
    });
  });

  describe('chosen differences', () => {
    const deviations = entries.filter(([, item]) => item.deviation);
    const lenient = deviations.filter(([, item]) => !expectedOf(item));
    const inSeconds = deviations.filter(([, item]) => expectedOf(item));

    it('are few, and each has its reason', () => {
      expect(inSeconds.map(([name]) => name)).toEqual([
        'kml-gx-track',
        'kml-gx-multitrack',
        'kml-gx-track-with-a-bad-coordinate',
      ]);
      expect(lenient.map(([name]) => name)).toEqual(['gpx-other-namespace', 'tcx-other-namespace']);
      for (const [, item] of deviations) expect(item.deviation?.length).toBeGreaterThan(20);
    });

    // OpenLayers matched the namespace of the elements: the file is read now
    it.each(lenient)('%s: a file OpenLayers read as empty is read', (_name, item) => {
      const file = readGpsFile(item.fileName, contentOf(item.file));
      expect(file?.tracks.length).toBeGreaterThan(0);
    });

    // the times of a gx:Track were in milliseconds with OpenLayers, in seconds now like everywhere in the app
    it.each(inSeconds)('%s: the same file with its times in seconds', (_name, item) => {
      const times = (file: GpsFile | null) =>
        file?.tracks.map((track) => {
          const { type, coordinates } = track.geometry;
          const lines = type === 'LineString' ? [coordinates] : coordinates;
          return (lines as number[][][]).map((line) => line.map((position) => position[3]));
        });
      const read = readGpsFile(item.fileName, contentOf(item.file));
      const old = expectedOf(item);
      expect(read?.tracks.map((track) => track.name)).toEqual(old?.tracks.map((track) => track.name));
      expect(times(read)).toEqual(
        times(old)?.map((lines) => lines.map((line) => line.map((time) => (time ? time / 1000 : time))))
      );
    });
  });
});
