// CampTopo, the map of camptocamp.org (https://github.com/c2corg/camptopo), drawn by MapLibre from the vector tiles of
// cartes.app: the vector base layer of the 2D map. Its style is taken whole, its layers in their order under a prefix,
// with the anchors where the app slots its own layers in (the relief, under the water, the paths and the names). The
// settings of the map (Base, Ski, Hike, MTB) and the language of its names are changes of some of its properties
import type { AllLayoutProperties, AllPaintProperties } from '@maplibre/maplibre-gl-style-spec';
import type { LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';

import { fetchStyle, sprites } from './map-3d-vector';

export const CAMPTOPO_PREFIX = 'camptopo:';
// where the relief goes: the hillshade and the slopes are moved under it
export const CAMPTOPO_RELIEF = `${CAMPTOPO_PREFIX}c2c-relief`;
export const CAMPTOPO_BACKGROUND = `${CAMPTOPO_PREFIX}background`;

// a layer which writes names (with their icon): the map draws them over its own layers, the rest of the style under them
export const isCampTopoName = (layer: LayerSpecification) =>
  layer.type === 'symbol' &&
  layer.layout?.['text-field'] !== undefined &&
  // the elevations of the contour lines (map-contours.ts)
  !(layer.metadata as Record<string, unknown> | undefined)?.['c2c:contour'];

// the tile server the published style points at
const STYLE_TILES = 'https://serveur.cartes.app/zxy';

export const CAMPTOPO_MODES = ['base', 'ski', 'hike', 'mtb'] as const;
export type CampTopoMode = (typeof CAMPTOPO_MODES)[number];

export type CampTopo = {
  sources: Record<string, SourceSpecification>;
  layers: LayerSpecification[];
  glyphs?: string;
  sprites: { id: string; url: string }[];
};

/** The sources and layers of the style under the prefix, its tiles from `tilesUrl` when given */
export function prepareCampTopo(style: StyleSpecification, tilesUrl?: string): CampTopo {
  const rewrite = (url: string) =>
    tilesUrl && url.startsWith(`${STYLE_TILES}/`) ? tilesUrl.replace(/\/$/, '') + url.slice(STYLE_TILES.length) : url;
  const sources = Object.fromEntries(
    Object.entries(style.sources).map(([id, source]) => [
      `${CAMPTOPO_PREFIX}${id}`,
      'tiles' in source && source.tiles ? { ...source, tiles: source.tiles.map(rewrite) } : source,
    ])
  );
  const layers = style.layers.map(
    (layer) =>
      ({
        ...layer,
        id: `${CAMPTOPO_PREFIX}${layer.id}`,
        ...('source' in layer ? { source: `${CAMPTOPO_PREFIX}${layer.source}` } : {}),
      }) as LayerSpecification
  );
  return { sources, layers, glyphs: style.glyphs, sprites: sprites(style.sprite) };
}

/** The CampTopo map, its style fetched once (a failure is tried again) */
export const fetchCampTopo = async (styleUrl: string, tilesUrl?: string) =>
  prepareCampTopo(await fetchStyle(styleUrl), tilesUrl);

// --- the names, in the language of the UI (as language.js of the demo of camptopo) ---

const isGet = (expression: unknown, test: (key: string) => boolean) =>
  Array.isArray(expression) && expression[0] === 'get' && typeof expression[1] === 'string' && test(expression[1]);
// the name as the style picks it: the local one, or the English one for a name in another script
const isLocalName = (expression: unknown): boolean =>
  Array.isArray(expression) &&
  expression[0] === 'case' &&
  isGet(expression[2], (key) => key === 'name') &&
  isGet(expression[3], (key) => key === 'name:en');
// the same, after the name of a language
const isTranslatedName = (expression: unknown): expression is unknown[] =>
  Array.isArray(expression) &&
  expression[0] === 'coalesce' &&
  isGet(expression[1], (key) => key.startsWith('name:')) &&
  isLocalName(expression[2]);

// the expression of a text with the names in `lang`, its own name where it has none
function translate(expression: unknown, lang: string): unknown {
  if (!Array.isArray(expression)) return expression;
  if (isLocalName(expression) || isTranslatedName(expression)) {
    const local = isTranslatedName(expression) ? expression[2] : expression;
    return ['coalesce', ['get', `name:${lang}`], local];
  }
  return expression.map((item) => translate(item, lang));
}

// --- the settings ---

// the routes shown by a setting (c2c:group): hidden in the style
const GROUPS: Partial<Record<CampTopoMode, string>> = { ski: 'ski', hike: 'hiking', mtb: 'mtb' };
// hidden under the snow: the rock and scree, and the difficulty of the paths
const HIDDEN_IN_WINTER = ['landcover-rock', 'landcover-rock-pattern', 'label-path-sac'];
// the other layers of summer (tracks, paths) in winter: thin and grey
const WINTER_LINE_COLOR = '#8c8c8c';
const WINTER_LINE_WIDTH = ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 1.1, 20, 2];

type Properties = Record<string, unknown>;

// the stops of the style, hidden under those of the public transport overlay (transport-overlay.ts)
const TRANSPORT_STOPS = ['poi-bus', 'poi-station'];
/** Whether the overlay of the public transport draws what a layer of the style does */
export const isCampTopoStop = (id: string) => TRANSPORT_STOPS.includes(id.slice(id.indexOf(':') + 1));

/**
 * A layer of the style as a setting draws it, its names in the language `language` of the UI; without the stops when
 * the overlay of the public transport draws them
 */
export function campTopoLayer(
  layer: LayerSpecification,
  mode: CampTopoMode,
  language: string,
  transportShown = false
): LayerSpecification {
  const name = layer.id.slice(CAMPTOPO_PREFIX.length);
  const metadata = (layer.metadata ?? {}) as Properties;
  const layout: Properties = { ...(layer.layout as Properties | undefined) };
  const paint: Properties = { ...(layer.paint as Properties | undefined) };

  const group = metadata['c2c:group'];
  if (group && group === GROUPS[mode]) layout.visibility = 'visible';
  if (mode === 'ski') {
    if (HIDDEN_IN_WINTER.includes(name)) layout.visibility = 'none';
    else if (metadata['c2c:season'] === 'summer' && layer.type === 'line') {
      // the casings would keep the paths wide
      if (name.endsWith('-casing')) layout.visibility = 'none';
      else {
        paint['line-color'] = WINTER_LINE_COLOR;
        paint['line-width'] = WINTER_LINE_WIDTH;
        // the two sides of a track, drawn apart
        if ('line-gap-width' in paint) paint['line-gap-width'] = 0;
      }
    }
  }
  if (transportShown && isCampTopoStop(layer.id)) layout.visibility = 'none';
  if (layout['text-field'] !== undefined) {
    layout['text-field'] = translate(layout['text-field'], language === 'zh_CN' ? 'zh' : language);
  }

  return { ...layer, layout, paint } as LayerSpecification;
}

/** The properties that differ between two drawings of a layer: what to set on the map, undefined for the default */
export function campTopoChanges(from: LayerSpecification, to: LayerSpecification) {
  const changes = <Name extends string>(kind: 'layout' | 'paint') => {
    const before = (from[kind] ?? {}) as Properties;
    const after = (to[kind] ?? {}) as Properties;
    return Object.keys({ ...before, ...after })
      .filter((name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]))
      .map((name): [Name, unknown] => [name as Name, after[name]]);
  };
  return {
    layout: changes<keyof AllLayoutProperties>('layout'),
    paint: changes<keyof AllPaintProperties>('paint'),
  };
}
