import type { LayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';

import {
  campTopoHitLayerIds,
  campTopoHitLayers,
  type CampTopoHit,
  campTopoStateTarget,
  describeCampTopoFeature,
  pickCampTopoHit,
} from './map-camptopo-features';

const hit = (
  layer: string,
  properties: Record<string, unknown> = {},
  more: Partial<CampTopoHit> = {}
): CampTopoHit => ({
  layer: { id: `camptopo-hit:${layer}` },
  source: 'camptopo:planet',
  sourceLayer: 'poi',
  id: 12,
  properties,
  geometry: { type: 'Point', coordinates: [6.8, 45.9] },
  ...more,
});

describe('the hit layers of CampTopo', () => {
  const symbol = (id: string, more: Record<string, unknown> = {}) =>
    ({
      id: `camptopo:${id}`,
      type: 'symbol',
      source: 'camptopo:planet',
      'source-layer': 'mountain',
      layout: { 'text-field': '{name}' },
      ...more,
    }) as LayerSpecification;
  const filter = ['==', ['get', 'class'], 'peak'];

  it('takes the source, filter and zooms of the layers of the style, lines under points, no other layer', () => {
    const layers = campTopoHitLayers([
      symbol('mountain-peak', { filter, minzoom: 12 }),
      { ...symbol('path', { 'source-layer': 'transportation' }), type: 'line', layout: {} } as LayerSpecification,
      symbol('label-city'),
    ]);

    expect(layers.map(({ id, type }) => [id, type])).toEqual([
      ['camptopo-hit:path', 'line'],
      ['camptopo-hit:mountain-peak', 'circle'],
    ]);
    expect(layers[1]).toMatchObject({ source: 'camptopo:planet', 'source-layer': 'mountain', filter, minzoom: 12 });
    expect(layers[1]).not.toHaveProperty('maxzoom');
    expect(layers[1]).not.toHaveProperty('layout');
    // the layers of the hits of each target
    expect(campTopoHitLayerIds('points')).toContain('camptopo-hit:mountain-peak');
    expect(campTopoHitLayerIds('lines')).toContain('camptopo-hit:path');
  });
  it('takes the nearest point, the kind that comes first of those at the same place', () => {
    const near = hit('mountain-peak', {}, { id: 1, geometry: { type: 'Point', coordinates: [1, 1] } });
    const far = hit('mountain-peak', {}, { id: 2, geometry: { type: 'Point', coordinates: [5, 5] } });
    const hut = hit('poi-hut', {}, { id: 3, geometry: { type: 'Point', coordinates: [9, 9] } });
    const distance = ([x]: [number, number]) => x;

    // the hut far from the peak under the pointer
    expect(pickCampTopoHit([hut, far, near], 'points', distance)).toEqual({ hit: near, kind: 'peak' });
    // at the same place as the peak, within a few pixels
    const beside = hit('poi-hut', {}, { id: 4, geometry: { type: 'Point', coordinates: [3, 3] } });
    expect(pickCampTopoHit([near, beside], 'points', distance)).toEqual({ hit: beside, kind: 'hut' });
    expect(pickCampTopoHit([near], 'lines', distance)).toBeNull();
    // a layer that is not a hit layer
    expect(pickCampTopoHit([{ ...near, layer: { id: 'documents-icon' } }], 'points', distance)).toBeNull();
  });
  it('highlights the features the tiles give an id', () => {
    expect(campTopoStateTarget(hit('mountain-peak'))).toEqual({
      source: 'camptopo:planet',
      sourceLayer: 'poi',
      id: 12,
    });
    expect(campTopoStateTarget(hit('mountain-peak', {}, { id: 0 }))).toBeNull();
    expect(campTopoStateTarget(hit('mountain-peak', {}, { id: undefined }))).toBeNull();
  });
});

describe('what the sheet of a feature tells', () => {
  it('its names, elevation, waypoint type and page in OpenStreetMap', () => {
    const feature = describeCampTopoFeature(
      hit('mountain-peak', { name: 'Aiguille', 'name:de': 'Nadel', ele: 2589.4, nwr: 'n', access: '' }),
      'peak'
    );
    expect(feature).toEqual({
      kind: 'peak',
      waypointType: 'summit',
      names: { name: 'Aiguille', 'name:de': 'Nadel' },
      elevation: 2589,
      sacScale: null,
      ref: null,
      private: false,
      osmUrl: 'https://www.openstreetmap.org/node/12',
      lonLat: [6.8, 45.9],
    });
  });
  it('a spring apart from the drinking water', () => {
    expect(describeCampTopoFeature(hit('poi-water', { subclass: 'spring' }), 'water').kind).toBe('spring');
    expect(describeCampTopoFeature(hit('poi-water', { subclass: 'drinking_water' }), 'water').kind).toBe('water');
  });
  it('the name of a line from the tiles of names, and the page of its way', () => {
    const path = hit('path', { sac_scale: 'T2', access: 'private' }, { sourceLayer: 'transportation' });

    expect(describeCampTopoFeature(path, 'path')).toMatchObject({
      names: {},
      sacScale: 'T2',
      private: true,
      osmUrl: 'https://www.openstreetmap.org/way/12',
    });
    expect(describeCampTopoFeature(path, 'path', { name: 'Grand Balcon', nwr: 'w' }).names).toEqual({
      name: 'Grand Balcon',
    });
  });
  it('no link without the type of the OpenStreetMap object, nor for a name point, tagged as a way', () => {
    expect(describeCampTopoFeature(hit('poi-hut'), 'hut').osmUrl).toBeNull();
    expect(describeCampTopoFeature(hit('poi-bivouac', { name: 'Bivouac', nwr: 'w' }), 'bivouac').osmUrl).toBeNull();
    expect(describeCampTopoFeature(hit('poi-hut', { subclass: 'alpine_hut', nwr: 'w' }), 'hut').osmUrl).toBe(
      'https://www.openstreetmap.org/way/12'
    );
  });
});
