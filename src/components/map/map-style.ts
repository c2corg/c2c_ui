// The style of the map: every source and layer the map has from the start, in the order of the stack. The style is made
// once, then changed in place (C2cMap shows and hides the layers)
import type { Feature, FeatureCollection } from 'geojson';
import type { ExpressionSpecification, LayerSpecification, SourceSpecification } from 'maplibre-gl';

import { BIODIV_STATUSES } from './biodiv-areas';
import { DENSITY_TYPES, densityLayers, trackHighlightLayers } from './density-overlays';
import { terrainSource } from './map-3d-terrain';
import {
  documentLayers,
  LINE_CASING_COLOR,
  LINE_CASING_WIDTH,
  LINE_HIGHLIGHTED_CASING_WIDTH,
  LINE_HIGHLIGHTED_WIDTH,
  LINE_WIDTH,
} from './map-documents';
import { type MapAnchors, NAMES_CEILING, NAMES_FLOOR, OVER_NAMES_CEILING } from './map-extension';
import {
  baseLayers,
  expertSlopesLayer,
  type MapLayer,
  mapSlopeLayers,
  PROTECTION_AREAS_MIN_ZOOM,
  rasterBaseLayers,
  rasterSource,
  swissProtectionLayers,
  worldLayer,
} from './map-layers';

// the lines of the 3D view as on the 2D map: yellow on a dark casing, a little wider for the tilted view
export const DOCUMENT_COLOR = '#ffff00';

export const trackLayerIds = DENSITY_TYPES.flatMap((type) => [`tracks-${type}-casing`, `tracks-${type}-line`]);

// the fill of a large area (biodiv-areas.ts), a part of that of the others
export const LARGE_AREA_FILL = 0.3;
// the colour of an area, by its status (biodiv-areas.ts): red, a regulation; yellow, a recommendation; as on the Swiss
// map of the tranquillity zones
const PROTECTION_FILL_COLOR: ExpressionSpecification = [
  'match',
  ['get', 'status'],
  'regulated',
  BIODIV_STATUSES.regulated.color,
  BIODIV_STATUSES.recommended.color,
];

// the base layers with detailed tiles (detailTiles), drawn by a layer of their own: at every zoom in 3D, from
// detailTilesFrom on in 2D
const detailedBaseLayers = baseLayers.filter((layer) => layer.detailTiles);
export const detailLayerId = (layer: MapLayer) => `${layer.title} detail`;
// the last zoom of the style layers of MapLibre
export const LAST_LAYER_ZOOM = 24;
// the source of a base layer in 2D: under the detailed tiles, it stops at its last tiles before them, already in memory
// when zooming in. They are seen enlarged while the detailed ones load, or without a network
const baseSource = (layer: MapLayer) =>
  rasterSource(layer.detailTilesFrom === undefined ? layer : { ...layer, maxzoom: Math.ceil(layer.detailTilesFrom) });

const raster = (layer: MapLayer, id = layer.title): LayerSpecification => ({
  id,
  type: 'raster',
  source: id,
  layout: { visibility: 'none' },
  paint: {
    'raster-opacity': layer.opacity ?? 1,
    // the expert slopes multiplied onto the map, whose lines and shading stay readable under their colours
    ...(layer === expertSlopesLayer && { 'raster-layer-blend': 'multiply' }),
  },
});

const { documents: documentsLayers, waypoints: waypointsLayers } = documentLayers('documents');
export const documentLayerIds = [...documentsLayers, ...waypointsLayers, { id: 'profile' }].map((layer) => layer.id);
// the tracks of the GPS files dropped: in their colour on a dark casing, thicker when highlighted
const userTrackWidth = (normal: number, highlighted: number): ExpressionSpecification => [
  'case',
  ['boolean', ['get', 'highlighted'], false],
  highlighted,
  normal,
];
const userTracksLayers: LayerSpecification[] = [
  {
    id: 'user-tracks-casing',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: {
      'line-color': LINE_CASING_COLOR,
      'line-width': userTrackWidth(LINE_CASING_WIDTH, LINE_HIGHLIGHTED_CASING_WIDTH),
    },
  },
  {
    id: 'user-tracks-line',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: { 'line-color': ['get', 'color'], 'line-width': userTrackWidth(LINE_WIDTH, LINE_HIGHLIGHTED_WIDTH) },
  },
];
export const userTrackLayerIds = userTracksLayers.map((layer) => layer.id);

export const hoverableLayerIds = [...documentsLayers, ...waypointsLayers].map((layer) => layer.id);
export const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] };
const WORLD_POLYGON: Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-180, -85.06],
        [180, -85.06],
        [180, 85.06],
        [-180, 85.06],
        [-180, -85.06],
      ],
    ],
  },
};

// the style of the map, made once: then changed in place
export function mapStyle(backgroundColor: string) {
  const sources: Record<string, SourceSpecification> = {
    // a second source for the shading: sharing the terrain one makes MapLibre warn and render it at a lower zoom
    terrain: terrainSource,
    shading: terrainSource,
    world: rasterSource(worldLayer),
    ...Object.fromEntries(
      [...rasterBaseLayers, ...mapSlopeLayers, ...swissProtectionLayers].map((layer) => [
        layer.title,
        baseSource(layer),
      ])
    ),
    ...Object.fromEntries(
      detailedBaseLayers.map((layer) => [detailLayerId(layer), rasterSource({ ...layer, ...layer.detailTiles! })])
    ),
    protection: { type: 'geojson', data: EMPTY_COLLECTION },
    'protection-shown': { type: 'geojson', data: EMPTY_COLLECTION },
    'grey-map': { type: 'geojson', data: WORLD_POLYGON },
    documents: { type: 'geojson', data: EMPTY_COLLECTION },
    profile: { type: 'geojson', data: EMPTY_COLLECTION },
    'documents-3d': { type: 'geojson', data: EMPTY_COLLECTION },
    'flight-shadows': { type: 'geojson', data: EMPTY_COLLECTION },
    'track-highlight': { type: 'geojson', data: EMPTY_COLLECTION },
    'user-tracks': { type: 'geojson', data: EMPTY_COLLECTION },
    'filter-outline': { type: 'geojson', data: EMPTY_COLLECTION },
    ...Object.fromEntries(
      DENSITY_TYPES.flatMap((type) => [
        [`heatmap-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
        [`tracks-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
      ])
    ),
  };
  const hidden = { visibility: 'none' as const };
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': backgroundColor } },
    raster(worldLayer, 'world'),
    ...rasterBaseLayers.map((layer) => raster(layer)),
    ...detailedBaseLayers.map((layer) => raster(layer, detailLayerId(layer))),
    // over the base map (raster or vector, map-3d-vector.ts), white in 'color' blending: its luminosity, no colour
    {
      id: 'grey-map',
      type: 'fill',
      source: 'grey-map',
      layout: { visibility: 'none' },
      paint: { 'fill-color': 'white', 'fill-layer-blend': 'color' },
    },
    {
      id: 'shading',
      type: 'hillshade',
      source: 'shading',
      layout: { visibility: 'none' },
      // igor: the softest method, the closest to the swisstopo relief shading; its strength in showLayers()
      paint: { 'hillshade-method': 'igor' },
    },
    ...mapSlopeLayers.map((layer) => raster(layer)),
    ...swissProtectionLayers.map((layer) => raster(layer)),
    {
      id: 'protection-fill',
      type: 'fill',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      layout: { visibility: 'none' },
      paint: { 'fill-color': PROTECTION_FILL_COLOR },
    },
    {
      id: 'protection-line',
      type: 'line',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      filter: ['!=', ['get', 'aerial'], true],
      layout: { visibility: 'none' },
      paint: { 'line-width': 1.5 },
    },
    // the areas that concern flying: a thicker dark outline
    {
      id: 'protection-line-aerial',
      type: 'line',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      filter: ['==', ['get', 'aerial'], true],
      layout: { visibility: 'none' },
      paint: { 'line-color': 'rgb(30, 30, 30)', 'line-width': 2.5 },
    },
    // the outline of the area that the page asked to show (showProtectionAreas), on a white casing
    {
      id: 'protection-shown-casing',
      type: 'line',
      source: 'protection-shown',
      paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.8 },
    },
    {
      id: 'protection-shown-line',
      type: 'line',
      source: 'protection-shown',
      paint: { 'line-color': '#0a58ca', 'line-width': 4 },
    },
    {
      id: 'filter-outline',
      type: 'line',
      source: 'filter-outline',
      paint: { 'line-color': '#3e8ed0', 'line-width': 2.5, 'line-dasharray': [3, 2] },
    },
    ...DENSITY_TYPES.flatMap(densityLayers),
    ...documentsLayers,
    ...userTracksLayers,
    // over the lines, under the waypoints
    ...trackHighlightLayers(),
    ...waypointsLayers,
    // the point of the elevation profile under its cursor
    {
      id: 'profile',
      type: 'circle',
      source: 'profile',
      paint: {
        'circle-radius': 4.75,
        'circle-color': 'yellow',
        'circle-stroke-color': LINE_CASING_COLOR,
        'circle-stroke-width': 0.5,
      },
    },
    // the 3D view: the lines of the documents, and the shadow of the flights drawn in the air (paragliding)
    {
      id: 'documents-3d-casing',
      type: 'line',
      source: 'documents-3d',
      filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': LINE_CASING_COLOR, 'line-width': 7 },
    },
    {
      id: 'documents-3d',
      type: 'line',
      source: 'documents-3d',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': DOCUMENT_COLOR, 'line-width': 4 },
    },
    {
      id: 'flight-shadows',
      type: 'line',
      source: 'flight-shadows',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#222', 'line-opacity': 0.6, 'line-width': 2.5, 'line-dasharray': [2, 2] },
    },
    // the places of the names of CampTopo and of what goes over them (map-extension.ts)
    ...[NAMES_FLOOR, NAMES_CEILING, OVER_NAMES_CEILING].map((id) => ({
      id,
      type: 'background' as const,
      layout: hidden,
    })),
  ];
  return { version: 8 as const, sources, layers };
}

// The owner of the map adds its layers when the style is loaded, once: the style is made once and then changed in place.
// The base layer, 2D and 3D, the slopes and the overlays show and hide layers, and the vector map of the 3D view adds its
// own under the names (showVectorMap): the layers of the owner stay, in their place
export const MAP_STYLE_ANCHORS: MapAnchors = {
  overlays: 'filter-outline',
  lines: documentsLayers[0].id,
  points: waypointsLayers[0].id,
  top: NAMES_FLOOR,
};
