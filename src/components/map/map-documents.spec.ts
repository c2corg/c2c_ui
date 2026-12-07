import { describe, expect, it } from 'vitest';

import { documentLayers } from './map-documents';

describe('documentLayers', () => {
  it('draws the highlighted points last, out of the layers of their group', () => {
    const { documents, waypoints } = documentLayers('documents');
    const ids = [...documents, ...waypoints].map((layer) => layer.id);

    // the icon of a neighbour, in the icon layer of its group, would be drawn on the circle of the highlighted point
    expect(ids.slice(-2)).toEqual(['highlighted-circle', 'highlighted-icon']);
    const filterOf = (id: string) =>
      JSON.stringify((waypoints.find((layer) => layer.id === id) as { filter: unknown }).filter);
    expect(filterOf('waypoints-circle')).toContain('["!",["has","highlight"]]');
    expect(filterOf('highlighted-icon')).toContain('["has","highlight"]');
    expect(filterOf('highlighted-icon')).not.toContain('"group"');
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
