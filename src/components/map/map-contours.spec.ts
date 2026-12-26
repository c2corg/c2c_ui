// The contour lines of CampTopo (map-contours.ts): where they go in its style
import { describe, expect, it, vi } from 'vitest';

import { isCampTopoName, prepareCampTopo } from './map-camptopo';
import { CONTOURS_SOURCE, withContours } from './map-contours';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));
const library = vi.hoisted(() => ({ fails: false }));
vi.mock('maplibre-contour', () => ({
  default: {
    DemSource: class {
      constructor() {
        if (library.fails) throw new Error('not in this browser');
      }
      setupMaplibre() {}
      contourProtocolUrl = () => 'dem-contour://{z}/{x}/{y}';
    },
  },
}));

const campTopo = (...ids: string[]) =>
  prepareCampTopo({ version: 8, sources: {}, layers: ids.map((id) => ({ id, type: 'background' })) });

describe('withContours', () => {
  // first: the protocol is set up once, then kept
  it('leaves the map as it is where the lines cannot be drawn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    library.fails = true;
    const style = campTopo('c2c-contours');

    expect(await withContours(style)).toBe(style);
    expect(warn).toHaveBeenCalledOnce();
    library.fails = false;
    warn.mockRestore();
  });

  it('adds the lines and their elevations at the anchor of the style', async () => {
    const { layers, sources } = await withContours(campTopo('water', 'c2c-contours', 'road'));

    expect(layers.map((layer) => layer.id)).toEqual([
      'camptopo:water',
      'camptopo:contour-minor',
      'camptopo:contour-major',
      'camptopo:contour-label',
      'camptopo:c2c-contours',
      'camptopo:road',
    ]);
    expect(sources[CONTOURS_SOURCE]).toMatchObject({ type: 'vector', minzoom: 11 });
  });

  it('keeps the elevations with their lines, not over the map as its names', async () => {
    const { layers } = await withContours(campTopo('c2c-contours'));

    expect(layers.filter(isCampTopoName)).toEqual([]);
  });

  it('leaves a style without the anchor as it is', async () => {
    const style = campTopo('water');

    expect(await withContours(style)).toBe(style);
  });
});
