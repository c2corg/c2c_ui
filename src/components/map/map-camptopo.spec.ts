import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';

import { campTopoChanges, campTopoLayer, prepareCampTopo } from './map-camptopo';

const local = ['case', ['has', 'name:en'], ['get', 'name'], ['get', 'name:en']];
const style = (glyphs = 'https://fonts.example/{fontstack}/{range}.pbf') =>
  ({
    version: 8,
    glyphs,
    sprite: 'https://sprites.example/camptopo',
    sources: {
      planet: { type: 'vector', tiles: ['https://serveur.cartes.app/zxy/planet/{z}/{x}/{y}.mlt'] },
      'c2c-anchors': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'background', type: 'background' },
      { id: 'c2c-relief', type: 'symbol', source: 'c2c-anchors' },
    ],
  }) as StyleSpecification;
const text = (field: unknown) =>
  ({ id: 'camptopo:label', type: 'symbol', source: 'planet', layout: { 'text-field': field } }) as LayerSpecification;
const textField = (field: unknown, language: string) =>
  (campTopoLayer(text(field), 'base', language) as { layout: Record<string, unknown> }).layout['text-field'];

describe('map-camptopo', () => {
  it('prefixes the sources and the layers, the anchors kept', () => {
    const { sources, layers, sprites } = prepareCampTopo(style());

    expect(Object.keys(sources)).toEqual(['camptopo:planet', 'camptopo:c2c-anchors']);
    expect(layers).toEqual([
      { id: 'camptopo:background', type: 'background' },
      { id: 'camptopo:c2c-relief', type: 'symbol', source: 'camptopo:c2c-anchors' },
    ]);
    expect(sprites).toEqual([{ id: 'default', url: 'https://sprites.example/camptopo' }]);
  });

  it('takes the tiles of the style from the server configured', () => {
    const tiles = (url?: string) =>
      (prepareCampTopo(style(), url).sources['camptopo:planet'] as { tiles: string[] }).tiles;

    expect(tiles('https://cache.example/zxy/')).toEqual(['https://cache.example/zxy/planet/{z}/{x}/{y}.mlt']);
    expect(tiles()).toEqual(['https://serveur.cartes.app/zxy/planet/{z}/{x}/{y}.mlt']);
  });

  it('writes the names in a language, their own one where there is none, also inside other expressions', () => {
    const translated = ['coalesce', ['get', 'name:de'], local];

    expect(textField(local, 'de')).toEqual(translated);
    expect(textField(['concat', local, ' m'], 'de')).toEqual(['concat', translated, ' m']);
    // a style already translated
    expect(textField(['coalesce', ['get', 'name:fr'], local], 'de')).toEqual(translated);
    // Chinese has one name in the tiles
    expect(textField(local, 'zh_CN')).toEqual(['coalesce', ['get', 'name:zh'], local]);
    expect(textField(['get', 'ele'], 'de')).toEqual(['get', 'ele']);
  });

  it('tells what to set from a drawing of a layer to another, undefined for the default', () => {
    const track = {
      id: 'camptopo:track',
      type: 'line',
      source: 'planet',
      metadata: { 'c2c:season': 'summer' },
      paint: { 'line-color': '#7d5f3d' },
    } as unknown as LayerSpecification;
    const summer = campTopoLayer(track, 'base', 'fr');
    const winter = campTopoLayer(track, 'ski', 'fr');

    expect(campTopoChanges(summer, winter).paint.map(([name]) => name)).toEqual(['line-color', 'line-width']);
    // no gap to close where the style draws none
    expect(campTopoChanges(winter, summer).paint).toEqual([
      ['line-color', '#7d5f3d'],
      ['line-width', undefined],
    ]);
  });

  it('hides its bus stops and stations while the public transport overlay draws them', () => {
    const visibility = (id: string, transportShown: boolean) =>
      campTopoLayer({ id: `camptopo:${id}`, type: 'symbol', source: 'planet' } as never, 'base', 'fr', transportShown)
        .layout?.visibility;
    expect(visibility('poi-station', true)).toBe('none');
    expect(visibility('poi-bus', true)).toBe('none');
    expect(visibility('poi-hut', true)).toBeUndefined();
    expect(visibility('poi-station', false)).toBeUndefined();
  });
});
