// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  documentGpsFile,
  documentSource,
  hasGpsTrack,
  winterRouteGpsFile,
  winterRouteSource,
} from './document-gps-file';
import { fromLonLat } from './projection';

// a track in EPSG:3857 with elevations, as `geom_detail` of the full document
const detail = JSON.stringify({
  type: 'LineString',
  coordinates: [
    [...fromLonLat([5.78, 45.3]), 800],
    [...fromLonLat([5.8, 45.32]), 1500],
  ],
});
const route = { type: 'r', document_id: 123, geometry: { geom_detail: detail } };

describe('documentGpsFile', () => {
  it('makes the file of a track, in longitude and latitude, named after the document', () => {
    const file = documentGpsFile(route, 'Charmant Som : 1.2 km')!;
    expect(file.name).toBe('Charmant Som : 1.2 km');
    expect(file.source).toBe('r123');
    expect(file.waypoints).toEqual([]);
    expect(file.tracks).toHaveLength(1);
    expect(file.tracks[0].name).toBe('Charmant Som : 1.2 km');
    const [first, last] = (file.tracks[0].geometry as { coordinates: number[][] }).coordinates;
    expect(first[0]).toBeCloseTo(5.78, 5);
    expect(first[1]).toBeCloseTo(45.3, 5);
    expect(first[2]).toBe(800);
    expect(last[2]).toBe(1500);
  });

  it('has no elevation where the document has none', () => {
    const flat = JSON.stringify({
      type: 'LineString',
      coordinates: [fromLonLat([5.78, 45.3]), fromLonLat([5.8, 45.32])],
    });
    const file = documentGpsFile({ ...route, geometry: { geom_detail: flat } }, 'Drawn')!;
    expect((file.tracks[0].geometry as { coordinates: number[][] }).coordinates.map((p) => p[2])).toEqual([0, 0]);
  });

  it('is null without a track, or with one that cannot be read', () => {
    expect(documentGpsFile({ type: 'r', document_id: 1, geometry: {} }, 'x')).toBeNull();
    expect(documentGpsFile({ type: 'r', document_id: 1, geometry: { geom_detail: 'not json' } }, 'x')).toBeNull();
    expect(documentGpsFile({ type: 'r', document_id: 1, geometry: { geom_detail: 'null' } }, 'x')).toBeNull();
    expect(hasGpsTrack(null)).toBe(false);
    expect(hasGpsTrack(route)).toBe(true);
  });

  it('names its source after the type and the id', () => {
    expect(documentSource({ type: 'o', document_id: 456 })).toBe('o456');
  });
});

describe('winterRouteGpsFile', () => {
  const skiRoute = (coordinates: number[][]) => ({
    type: 'Feature' as const,
    geometry: { type: 'LineString' as const, coordinates },
    properties: { id: 12, name: 'Haute Route' },
  });

  it('makes a track of the line, without elevations, named as told, with a source of its own', () => {
    const file = winterRouteGpsFile(
      skiRoute([
        [6.8, 45.9],
        [6.81, 45.91],
      ]),
      'From A to B. 1.2 km'
    )!;
    expect(file.source).toBe(winterRouteSource(skiRoute([])));
    expect(file.source).toBe('winter-route-12');
    expect(file.waypoints).toEqual([]);
    expect(file.tracks.map((track) => track.name)).toEqual(['From A to B. 1.2 km']);
    const [first] = (file.tracks[0].geometry as { coordinates: number[][] }).coordinates;
    expect(first.slice(0, 2)).toEqual([6.8, 45.9]);
  });

  it('is null without a line', () => {
    expect(winterRouteGpsFile(skiRoute([]), 'Nothing')).toBeNull();
  });
});
