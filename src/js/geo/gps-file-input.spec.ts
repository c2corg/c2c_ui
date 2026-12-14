import { afterEach, describe, expect, it, vi } from 'vitest';

import { gpsFileAccept, isFitFile, loadGpsFile, readFileContent, readGpsInput } from './gps-file-input';
import { readGpsFile } from './gps-file-read';

// OpenLayers only for the formats that need it: the spy tells when it reads
vi.mock('./gps-file-read', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./gps-file-read')>();
  return { readGpsFile: vi.fn(actual.readGpsFile) };
});

const gpx =
  '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' +
  '<trkpt lat="45" lon="6"><ele>1000</ele></trkpt><trkpt lat="45.01" lon="6.01"><ele>1100</ele></trkpt>' +
  '</trkseg></trk></gpx>';
const line = {
  type: 'LineString',
  coordinates: [
    [6, 45, 1000],
    [6.01, 45.01, 1100, 1792825200],
  ],
};

afterEach(() => {
  vi.mocked(readGpsFile).mockClear();
  vi.unstubAllGlobals();
});

describe('the GPS files given by the user', () => {
  it('tell a FIT file by its type or its extension, read as bytes, the others as text', async () => {
    const fit = new File([new Uint8Array([1, 2])], 'ride.FIT');

    expect(isFitFile(fit)).toBe(true);
    expect(isFitFile(new File([''], 'ride', { type: 'application/vnd.ant.fit' }))).toBe(true);
    expect(isFitFile(new File([''], 'hike.gpx'))).toBe(false);
    expect(await readFileContent(fit)).toBeInstanceOf(ArrayBuffer);
    expect(await readFileContent(new File([gpx], 'hike.gpx'))).toBe(gpx);
  });

  it('read a GPX file with OpenLayers, named after the file', async () => {
    const file = await loadGpsFile(new File([gpx], 'my-hike.gpx'));

    expect(file!.name).toBe('my-hike.gpx');
    expect(file!.tracks[0].name).toBe('my-hike');
    expect(readGpsFile).toHaveBeenCalledWith('my-hike.gpx', gpx);
  });

  it('read GeoJSON without OpenLayers: a file, a text, a tracker activity', async () => {
    const collection = JSON.stringify({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { name: 'Line' }, geometry: line }],
    });

    const file = await loadGpsFile(new File([collection], 'line.geojson'));
    const text = await readGpsInput({ text: JSON.stringify(line) });
    const activity = await readGpsInput({ geojson: { type: 'Feature', properties: null, geometry: line } });

    expect(file!.tracks[0].name).toBe('Line');
    for (const read of [file, text, activity]) {
      expect(read!.tracks[0].geometry).toEqual({
        type: 'LineString',
        coordinates: [
          [6, 45, 1000, 0],
          [6.01, 45.01, 1100, 1792825200],
        ],
      });
    }
    expect(readGpsFile).not.toHaveBeenCalled();
  });

  it('give null for a file without data, or that cannot be read', async () => {
    const unreadable = new File([''], 'hike.gpx');
    vi.spyOn(unreadable, 'text').mockRejectedValue(new Error('gone'));

    expect(await loadGpsFile(new File(['hello'], 'notes.txt'))).toBeNull();
    expect(await loadGpsFile(new File(['{"type": "Point"'], 'broken.json'))).toBeNull();
    expect(await loadGpsFile(unreadable)).toBeNull();
    expect(await readGpsInput({ geojson: null })).toBeNull();
  });

  it('are chosen among the GPS files, any file on iOS, which has no file type for GPX', () => {
    expect(gpsFileAccept()).toContain('.gpx');
    expect(gpsFileAccept()).toContain('.geojson');

    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: '' });
    expect(gpsFileAccept()).toBeUndefined();
  });
});
