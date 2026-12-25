import { describe, expect, it } from 'vitest';

import {
  baseLayerOf,
  baseLayers,
  categoryOf,
  COUNTRY_COVERAGE,
  countriesAt,
  countriesOfAreas,
  countryOfAreas,
  inPanelOrder,
  layerCovers,
  orthoLayers,
  rasterBaseLayers,
  slopeLayers,
  swissExtent,
  swissProtectionLayers,
  worldLayer,
} from './map-layers';

import { extentFromLonLat } from '@/js/geo/projection';

// the layers of the catalogue the maps draw
const catalogue = [...baseLayers, ...slopeLayers, ...swissProtectionLayers];

// the links of the attribution of a layer
const attributionLinks = (attribution: string) => [
  ...new DOMParser().parseFromString(attribution, 'text/html').querySelectorAll('a'),
];

describe('map-layers', () => {
  it('lists CampTopo first where the app is tried, second on camptocamp.org, the others in their order', () => {
    const titles = (testEnvironment: boolean) => inPanelOrder(baseLayers, testEnvironment).map((layer) => layer.title);

    expect(titles(true).slice(0, 3)).toEqual(['CampTopo', 'OpenTopoMap', 'ESRI World Imagery']);
    expect(titles(false).slice(0, 3)).toEqual(['OpenTopoMap', 'CampTopo', 'ESRI World Imagery']);
    expect(titles(false)).toHaveLength(baseLayers.length);
    // none to move
    expect(inPanelOrder(orthoLayers, true)).toBe(orthoLayers);
  });

  it('limits the swisstopo layers to Switzerland', () => {
    // the protection areas layers are visible on every map: without bounds, they load tiles everywhere
    const layers = catalogue.filter((layer) => layer.tiles.some((url) => url.includes('.geo.admin.ch/')));

    expect(layers.map((layer) => layer.title)).toEqual([
      'SwissTopo',
      'SwissTopo ortho',
      'SwissTopo Slopes',
      'Swiss tranquility zones',
      'Swiss fauna protection zones',
    ]);
    layers.forEach((layer) => expect(extentFromLonLat(layer.bounds!)).toEqual(swissExtent));
  });

  it('opens the attribution links in a new tab, without referrer', () => {
    const links = catalogue.flatMap((layer) => attributionLinks(layer.attribution));

    expect(links.length).toBeGreaterThan(10);
    for (const link of links) {
      expect([link.textContent, link.target, link.rel]).toEqual([link.textContent, '_blank', 'noreferrer noopener']);
    }
  });

  it('offers CampTopo, the vector base layer, last, apart from the raster ones', () => {
    expect(baseLayers.at(-1)).toMatchObject({ title: 'CampTopo', category: 'camptopo', vector: true });
    expect(rasterBaseLayers).toEqual(baseLayers.slice(0, -1));
    expect(categoryOf('CampTopo')).toBe('camptopo');
    // a document page keeps the category, and no other map is in it
    expect(baseLayerOf('camptopo', 'ch')).toBe('CampTopo');
  });

  it('offers the public transport map as a base layer, after the first two', () => {
    expect(baseLayers.slice(0, 3).map((layer) => layer.title)).toEqual([
      'OpenTopoMap',
      'ESRI World Imagery',
      'Public transport',
    ]);
    expect(baseLayers[2].tiles).toEqual(['https://media.camptocamp.org/public-transport/tiles/{z}/{x}/{y}.png']);
  });

  it('offers the public transport map in 3D without making it the default one', () => {
    expect(orthoLayers.map((layer) => layer.title)).toContain('Public transport');
    // the 3D view opens on the orthophoto of a country, which this layer has none of
    expect(orthoLayers.find((layer) => layer.title === 'Public transport')!.country).toBeUndefined();
  });

  it('loads the basemap.at tiles from mapsneu only, maps1-4 no longer resolve', () => {
    const tiles = [...baseLayers, ...orthoLayers]
      .filter((layer) => layer.country === 'at')
      .flatMap((layer) => layer.tiles);

    expect(tiles).toEqual([
      'https://mapsneu.wien.gv.at/basemap/bmapgrau/normal/google3857/{z}/{y}/{x}.png',
      'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
    ]);
  });
});

describe('layer categories', () => {
  it('gives every base layer a category, in 2D and in 3D', () => {
    expect([...baseLayers, worldLayer].filter((layer) => !layer.category)).toEqual([]);
    expect(categoryOf('Sentinel-2')).toBe('ortho');
    expect(categoryOf('Unknown')).toBeUndefined();
  });

  it('picks the national map or orthophoto of the country, else OpenTopoMap or ESRI', () => {
    expect(baseLayerOf('national', 'fr')).toBe('IGN maps');
    expect(baseLayerOf('national', 'ch')).toBe('SwissTopo');
    expect(baseLayerOf('national', 'gb')).toBe('Ordnance Survey (uk)');
    expect(baseLayerOf('national', undefined)).toBe('OpenTopoMap');
    expect(baseLayerOf('ortho', 'ch')).toBe('SwissTopo ortho');
    expect(baseLayerOf('ortho', 'at')).toBe('Basemap ortho (at)');
    // no orthophoto of the Ordnance Survey
    expect(baseLayerOf('ortho', 'gb')).toBe('ESRI World Imagery');
    expect(baseLayerOf('topo', 'ch')).toBe('OpenTopoMap');
    expect(baseLayerOf('transport', 'fr')).toBe('Public transport');
  });

  it('finds Catalonia by its provinces, over Spain, whatever the order of the areas', () => {
    // Spain, Lleida
    expect(countryOfAreas([14267, 279949])).toBe('catalonia');
    expect(countryOfAreas([279930, 14267])).toBe('catalonia');
    // Spain, Zaragoza: not in Catalonia
    expect(countryOfAreas([14267, 279959])).toBe('es');
    expect(countryOfAreas([14270])).toBeUndefined();
    expect(baseLayerOf('national', 'catalonia')).toBe('ICGC raster (ca)');
    expect(baseLayerOf('ortho', 'catalonia')).toBe('ICGC ortho (ca)');
  });

  it('finds every country of a document on a border, Catalonia instead of Spain', () => {
    // France, Switzerland
    expect(countriesOfAreas([14274, 14067])).toEqual(new Set(['fr', 'ch']));
    // France, Spain, Girona
    expect(countriesOfAreas([14274, 14267, 279939])).toEqual(new Set(['catalonia', 'fr']));
    // Spain, Zaragoza; Liechtenstein
    expect(countriesOfAreas([14267, 279959])).toEqual(new Set(['es']));
    expect(countriesOfAreas([14381])).toEqual(new Set(['ch']));
    expect(countriesOfAreas([])).toEqual(new Set());
  });
});

describe('coverage of the national layers', () => {
  it('knows where every national layer has tiles', () => {
    for (const layer of baseLayers.filter((layer) => layer.country)) {
      expect(COUNTRY_COVERAGE[layer.country!], layer.title).toBeDefined();
    }
  });

  it('applies a national layer in its country and near it, not far away, the world layers everywhere', () => {
    const swisstopo = { country: 'ch' };
    // Zermatt; Chamonix, 15 km from the border; Grenoble, 90 km; Kathmandu
    expect(layerCovers(swisstopo, [7.75, 46.02])).toBe(true);
    expect(layerCovers(swisstopo, [6.87, 45.92])).toBe(true);
    expect(layerCovers(swisstopo, [5.72, 45.19])).toBe(false);
    expect(layerCovers({}, [85.32, 27.71])).toBe(true);
    // a view that reaches the country
    expect(layerCovers(swisstopo, [4, 44, 5.6, 45.5])).toBe(true);
    expect(layerCovers(swisstopo, [4, 44, 5, 45])).toBe(false);
  });

  it('gives the countries of a point, the smaller ones first', () => {
    expect(countriesAt(7.75, 46.02)).toEqual(['ch', 'fr']);
    expect(countriesAt(2.17, 41.39)).toEqual(['catalonia', 'es']);
    expect(countriesAt(-15.6, 28.1)).toEqual(['es']);
    expect(countriesAt(85.32, 27.71)).toEqual([]);
  });
});
