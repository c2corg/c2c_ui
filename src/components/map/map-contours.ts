// The contour lines of CampTopo (map-camptopo.ts), whose style leaves them out: computed in the browser by
// maplibre-contour, in its worker, from our terrain tiles, and added at the anchor the style has for them
import { addProtocol, type LayerSpecification, type SourceSpecification } from 'maplibre-gl';

import { terrainSource } from './map-3d-terrain';
import { CAMPTOPO_PREFIX, type CampTopo } from './map-camptopo';

export const CONTOURS_ANCHOR = `${CAMPTOPO_PREFIX}c2c-contours`;
export const CONTOURS_SOURCE = `${CAMPTOPO_PREFIX}contours`;

const MIN_ZOOM = 11;
// the minor and major intervals in metres, from each zoom on (those of the demo of camptopo): the minor lines are
// 13 px apart or more on a 30° slope, airy, and close up above 50° only
const INTERVALS = { 11: [200, 1000], 12: [100, 500], 14: [40, 200], 15: [20, 100] };

// thin and faint, to give the shape of the ground without competing with the paths and the names: a light grey once
// over the map, which a paler colour would not show on its shaded relief
const LINE_COLOR = '#555555';
const source = { source: CONTOURS_SOURCE, 'source-layer': 'contours' };
const LAYERS: LayerSpecification[] = [
  {
    ...source,
    id: `${CAMPTOPO_PREFIX}contour-minor`,
    type: 'line',
    minzoom: MIN_ZOOM,
    filter: ['==', ['get', 'level'], 0],
    paint: {
      'line-color': LINE_COLOR,
      'line-width': 0.6,
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.3, 13, 0.4],
    },
  },
  {
    ...source,
    id: `${CAMPTOPO_PREFIX}contour-major`,
    type: 'line',
    minzoom: MIN_ZOOM,
    filter: ['==', ['get', 'level'], 1],
    paint: {
      'line-color': LINE_COLOR,
      'line-width': 1.2,
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.45, 13, 0.6],
    },
  },
  {
    ...source,
    id: `${CAMPTOPO_PREFIX}contour-label`,
    type: 'symbol',
    minzoom: 12,
    filter: ['==', ['get', 'level'], 1],
    // not one of the names of the map (isCampTopoName): it stays under them, with its line
    metadata: { 'c2c:contour': true },
    layout: {
      'symbol-placement': 'line',
      'text-field': ['to-string', ['get', 'ele']],
      'text-font': ['RobotoRegular-NotoSansRegular'],
      'text-size': 9.5,
      // contour lines bend: with less, few of them take their elevation
      'text-max-angle': 60,
      'symbol-spacing': 200,
    },
    paint: { 'text-color': '#555555', 'text-halo-color': 'rgba(255, 255, 255, 0.75)', 'text-halo-width': 1.2 },
  },
];

let tilesUrl: Promise<string> | undefined;

// the protocol of the contour tiles, and its worker: once, when CampTopo is first drawn (the library is loaded then)
async function createContourTiles(): Promise<string> {
  const { default: maplibreContour } = await import('maplibre-contour');
  const dem = new maplibreContour.DemSource({
    url: terrainSource.tiles[0],
    encoding: terrainSource.encoding,
    maxzoom: terrainSource.maxzoom,
    // the finest zooms are not everywhere: drawn from the zoom below there
    sparse: true,
  });
  dem.setupMaplibre({ addProtocol });
  // from the terrain a zoom coarser: smoother lines, which the elevations can follow
  return dem.contourProtocolUrl({ thresholds: INTERVALS, contourLayer: 'contours', overzoom: 1 });
}

/** The CampTopo map with its contour lines; as it is when its style has no anchor for them, or they cannot be drawn */
export async function withContours(campTopo: CampTopo): Promise<CampTopo> {
  const at = campTopo.layers.findIndex((layer) => layer.id === CONTOURS_ANCHOR);
  if (at < 0) return campTopo;
  try {
    const tiles = await (tilesUrl ??= createContourTiles());
    const contours: SourceSpecification = { type: 'vector', tiles: [tiles], minzoom: MIN_ZOOM, maxzoom: 15 };
    return {
      ...campTopo,
      sources: { ...campTopo.sources, [CONTOURS_SOURCE]: contours },
      // not toSpliced(), newer than the oldest browsers of .browserslistrc
      layers: [...campTopo.layers.slice(0, at), ...LAYERS, ...campTopo.layers.slice(at)],
    };
  } catch (error) {
    // an older browser, or the library not downloaded: the map without them, tried again when it is next drawn
    tilesUrl = undefined;
    console.warn(error);
    return campTopo;
  }
}
