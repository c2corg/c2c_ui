import { describe, expect, it } from 'vitest';

import {
  documentFeatures,
  documentLayers,
  featureStyle,
  markerLook,
  toGeoJson,
  waypointMarkerScale,
} from './map-documents';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

describe('documentLayers', () => {
  it('draws the highlighted points last, out of the layers of their group', () => {
    const { documents, waypoints } = documentLayers('documents');
    const ids = [...documents, ...waypoints].map((layer) => layer.id);

    // the icon of a neighbour, in the icon layer of its group, would be drawn on the circle of the highlighted point
    expect(ids.slice(-4, -2)).toEqual(['highlighted-circle', 'highlighted-icon']);
    const filterOf = (id: string) =>
      JSON.stringify((waypoints.find((layer) => layer.id === id) as { filter: unknown }).filter);
    expect(filterOf('waypoints-circle')).toContain('["!",["has","highlight"]]');
    expect(filterOf('highlighted-icon')).toContain('["has","highlight"]');
    expect(filterOf('highlighted-icon')).not.toContain('"group"');
  });

  it('draws the highlighted lines (the hovered track, red) above all the markers', () => {
    const { documents, waypoints } = documentLayers('documents');
    const layers = [...documents, ...waypoints];
    expect(layers.slice(-2).map((layer) => layer.id)).toEqual(['highlighted-casing', 'highlighted-stroke']);
    const filterOf = (id: string) =>
      JSON.stringify((layers.find((layer) => layer.id === id) as { filter: unknown }).filter);
    for (const id of ['documents-casing', 'documents-stroke'])
      expect(filterOf(id)).toContain('["!",["has","highlight"]]');
    expect(filterOf('highlighted-stroke')).toContain('["has","highlight"]');
  });

  it('draws the markers of the waypoints smaller zoomed out, their discs translucent, not the other points', () => {
    const { waypoints } = documentLayers('documents');
    type Layer = { paint?: Record<string, unknown>; layout: Record<string, unknown> };
    const layer = (id: string) => waypoints.find((layer) => layer.id === id) as unknown as Layer;
    const circle = layer('waypoints-circle').paint!;
    const marker = (value: unknown) => ['case', ['has', 'zoomScaled'], ['*', 9 / 14, value], value];

    // a radius of 9 px up to zoom 11 of OpenLayers (10 of MapLibre), the whole one (14 px) from zoom 13 (12)
    expect(circle['circle-radius']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      10,
      marker(['get', 'circleRadius']),
      12,
      ['get', 'circleRadius'],
    ]);
    expect(layer('waypoints-icon').layout['icon-size']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      10,
      marker(1),
      12,
      1,
    ]);
    expect(circle['circle-opacity']).toEqual(['case', ['has', 'marker'], 0.65, 1]);
    expect(layer('waypoints-icon').paint).toBeUndefined();
  });
});

describe('the waypoints of the "Waypoints" overlay', () => {
  const waypoint = {
    document_id: 1,
    type: 'w',
    waypoint_type: 'hut',
    geometry: { geom: '{"type":"Point","coordinates":[700000,5700000]}' },
  } as unknown as C2cDocument;

  it('are drawn in their own layers, under the documents of the page', () => {
    const { documents } = documentLayers('documents');
    const ids = documents.map((layer) => layer.id);
    expect(ids.slice(0, 2)).toEqual(['nearby-circle', 'nearby-icon']);
    expect(ids.indexOf('nearby-icon')).toBeLessThan(ids.indexOf('documents-circle'));
  });

  it('look like the markers of /map, in the colour of their category even on a monochrome map', () => {
    const [nearby] = documentFeatures(waypoint, 'nearby');
    const [own] = documentFeatures(waypoint, 'waypoints');
    for (const highlight of [false, true]) {
      expect(featureStyle(nearby, 'Hut', highlight, { monochrome: true })).toEqual(featureStyle(own, 'Hut', highlight));
    }
    expect(toGeoJson(nearby, featureStyle(nearby, 'Hut', false).style!).properties).toMatchObject({ group: 'nearby' });
  });
});

describe('the outings of c2c on the map of /metaskirando', () => {
  const outing = {
    document_id: 7,
    type: 'o',
    source: 'c2c',
    geometry: { geom: '{"type":"Point","coordinates":[700000,5700000]}', quality: 'exact' },
  } as unknown as C2cDocument;

  it('are the dots of their source, as the other sites, with sourceDots', () => {
    const [feature] = documentFeatures(outing, 'waypoints');
    const dot = featureStyle(feature, 'Outing', false, { sourceDots: true }).style!;
    expect(dot).toMatchObject({ circleRadius: 6, circleFill: '#f93' });
  });

  it('keep the standard marker of the map without sourceDots', () => {
    const [feature] = documentFeatures(outing, 'waypoints');
    const standard = featureStyle(feature, 'Outing', false).style!;
    expect(standard).not.toMatchObject({ circleFill: '#f93' });
  });
});

describe('the look of the markers, shared with the 3D view', () => {
  const hut = { document_id: 1, type: 'w', waypoint_type: 'hut', hut_category: 'wardened' } as unknown as C2cDocument;

  it('colours a waypoint by its category, unless monochrome', () => {
    expect(markerLook(hut, false)?.color).toBe('#d32f2f');
    expect(markerLook(hut, true)?.color).toBe('#F93');
    const summit = { document_id: 2, type: 'w', waypoint_type: 'summit' } as unknown as C2cDocument;
    expect(markerLook(summit, false)?.color).toBe('#008000');
  });

  it('colours the other documents as getDocumentIcon', () => {
    const route = { document_id: 3, type: 'r' } as unknown as C2cDocument;
    expect(markerLook(route, false)?.color).toBe('#F93');
    expect(markerLook({ document_id: 4, type: 'a' } as unknown as C2cDocument, false)).toBeNull();
  });

  it('scales the waypoints as the layers do: 9 px of 14 up to zoom 10, whole from zoom 12', () => {
    expect(waypointMarkerScale(8)).toBeCloseTo(9 / 14);
    expect(waypointMarkerScale(10)).toBeCloseTo(9 / 14);
    expect(waypointMarkerScale(11)).toBeCloseTo((9 / 14 + 1) / 2);
    expect(waypointMarkerScale(12)).toBe(1);
    expect(waypointMarkerScale(15)).toBe(1);
  });
});

describe('documentFeatures of a document with a track', () => {
  const point = '{"type":"Point","coordinates":[700000,5700000]}';
  const track = '{"type":"LineString","coordinates":[[700000,5700000],[700100,5700100]]}';
  const document = (type: string, geometry: { geom?: string; geom_detail?: string }) =>
    ({ document_id: 1, type, geometry }) as unknown as C2cDocument;
  const parts = (features: { part: string }[]) => features.map((feature) => feature.part);

  it.each(['o', 'r'])('draws the track alone, without the single point, of a document of type %s', (type) => {
    expect(parts(documentFeatures(document(type, { geom: point, geom_detail: track }), 'documents'))).toEqual([
      'detail',
    ]);
  });

  it.each(['o', 'r'])('draws the point of a document of type %s without a track', (type) => {
    expect(parts(documentFeatures(document(type, { geom: point }), 'documents'))).toEqual(['point']);
  });

  it('keeps the point of both versions in the diff view', () => {
    const route = document('r', { geom: point, geom_detail: track });
    expect(parts(documentFeatures(route, 'documents', 'old'))).toEqual(['point', 'detail']);
  });
});
