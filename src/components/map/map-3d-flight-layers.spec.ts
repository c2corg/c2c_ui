// @vitest-environment node
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';

import { type DeckTransform, exposeTransform } from './map-3d-flight-layers';

const asMap = (value: object) => value as unknown as MapLibreMap;

// a MapLibre 6.19+ map, as far as the shim reads it: the public API only, no transform anywhere
function mapLibre6(elevation: number, height: number) {
  const state = { elevation, height };
  const map = {
    getCenterElevation: () => state.elevation,
    getCanvas: () => ({ clientHeight: state.height }),
    _camera: {},
  };
  return { map, state };
}

describe('exposeTransform (deck.gl 9.4 reads map.transform)', () => {
  it('leaves a map that has it', () => {
    const transform = {};
    const map = { transform };
    expect(exposeTransform(asMap(map))).toBe(true);
    expect(map.transform).toBe(transform);
  });

  it('gives deck.gl the elevation and the height of a MapLibre 6 map, kept up to date', () => {
    const { map, state } = mapLibre6(1520, 600);
    expect(exposeTransform(asMap(map))).toBe(true);
    const transform = (map as unknown as { transform: DeckTransform }).transform;
    expect(transform.elevation).toBe(1520);
    expect(transform.height).toBe(600);
    state.elevation = 2100;
    state.height = 400;
    expect(transform.elevation).toBe(2100);
    expect(transform.height).toBe(400);
  });

  it('does not depend on the inside of MapLibre (its camera lost its transform in 6.19)', () => {
    const { map } = mapLibre6(0, 300);
    expect(exposeTransform(asMap({ ...map, _camera: undefined }))).toBe(true);
  });

  it('refuses a map without that API: the flights then stay draped', () => {
    expect(exposeTransform(asMap({}))).toBe(false);
    expect(exposeTransform(asMap({ _camera: { transform: {} } }))).toBe(false);
  });
});
