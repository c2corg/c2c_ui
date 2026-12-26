// What one can click on the CampTopo map (map-camptopo.ts): a peak, a pass, a hut, a spring, a path, a lift... Invisible
// layers with the source and filter of the symbols and lines of its style (as interact.js of the demo of camptopo): a
// label hidden by collision is still clicked. The same layers highlight the feature hovered, or whose sheet is open
// (feature states). What the sheet tells of it (CampTopoFeatureSheet.vue) is read from the vector tiles
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';

import { CAMPTOPO_PREFIX } from './map-camptopo';

export const CAMPTOPO_HIT_PREFIX = 'camptopo-hit:';

// the type of c2c waypoint each kind is the nearest to (its icon in the sheet)
const KINDS = {
  hut: 'hut',
  bivouac: 'bivouac',
  shelter: 'shelter',
  campsite: 'camp_site',
  peak: 'summit',
  saddle: 'pass',
  climbing: 'climbing_outdoor',
  viewpoint: 'misc',
  spring: 'waterpoint',
  water: 'waterpoint',
  cave: 'cave',
  station: 'access',
  guidepost: 'misc',
  rock: 'misc',
  viaFerrata: 'misc',
  path: 'misc',
  track: 'misc',
  lift: 'misc',
} as const;
export type CampTopoKind = keyof typeof KINDS;

export type CampTopoTarget = 'points' | 'lines';

// the layers of the style that can be clicked, and what they draw: the first wins where several are under the pointer
const CLICKABLE: Record<CampTopoTarget, [layer: string, kind: CampTopoKind][]> = {
  points: [
    ['poi-hut', 'hut'],
    ['poi-bivouac', 'bivouac'],
    ['poi-shelter', 'shelter'],
    ['poi-campsite', 'campsite'],
    ['mountain-peak', 'peak'],
    ['mountain-peak-lowzoom', 'peak'],
    ['mountain-saddle', 'saddle'],
    ['poi-mountain-pass', 'saddle'],
    ['poi-climbing', 'climbing'],
    ['poi-viewpoint', 'viewpoint'],
    ['poi-water', 'water'],
    ['poi-cave', 'cave'],
    ['poi-station', 'station'],
    ['guidepost', 'guidepost'],
    ['label-rock', 'rock'],
  ],
  lines: [
    ['via-ferrata', 'viaFerrata'],
    ['path-via-ferrata', 'viaFerrata'],
    ['path', 'path'],
    ['path-steps', 'path'],
    ['track', 'track'],
    ['aerialway', 'lift'],
  ],
};

export const campTopoHitLayerIds = (target: CampTopoTarget) =>
  CLICKABLE[target].map(([layer]) => `${CAMPTOPO_HIT_PREFIX}${layer}`);

// a paint value of the highlighted feature only
const highlighted = (value: number): ExpressionSpecification => [
  'case',
  ['any', ['boolean', ['feature-state', 'hover'], false], ['boolean', ['feature-state', 'selected'], false]],
  value,
  0,
];
const HIGHLIGHT_COLOR = '#e8590c';

/** The hit layers of the layers of the style (prefixed), the lines under the points */
export function campTopoHitLayers(style: LayerSpecification[]): LayerSpecification[] {
  return (['lines', 'points'] as const).flatMap((target) =>
    CLICKABLE[target].flatMap(([name]) => {
      const layer = style.find((item) => item.id === `${CAMPTOPO_PREFIX}${name}`);
      if (!layer || !('source' in layer)) return [];
      const { source, 'source-layer': sourceLayer, minzoom, maxzoom, filter } = layer as Record<string, unknown>;
      const hit = {
        id: `${CAMPTOPO_HIT_PREFIX}${name}`,
        source,
        'source-layer': sourceLayer,
        ...(minzoom !== undefined && { minzoom }),
        ...(maxzoom !== undefined && { maxzoom }),
        ...(filter !== undefined && { filter }),
      };
      return [
        (target === 'points'
          ? {
              ...hit,
              type: 'circle',
              paint: {
                'circle-radius': 9,
                'circle-color': HIGHLIGHT_COLOR,
                'circle-opacity': highlighted(0.2),
                'circle-stroke-color': HIGHLIGHT_COLOR,
                'circle-stroke-width': 2,
                'circle-stroke-opacity': highlighted(1),
              },
            }
          : {
              ...hit,
              type: 'line',
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': HIGHLIGHT_COLOR, 'line-width': 9, 'line-opacity': highlighted(0.5) },
            }) as LayerSpecification,
      ];
    })
  );
}

// a feature of a hit layer, as queryRenderedFeatures gives it
export type CampTopoHit = {
  layer: { id: string };
  source: string;
  sourceLayer?: string;
  id?: number | string;
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates?: unknown };
};

// points this close to the nearest, in pixels, are at the same place: the order of their kinds decides
const SAME_PLACE = 3;

/**
 * The feature to take among those under the pointer, and its kind: the nearest point (`distance`, in pixels), the first
 * kind above for those at the same place and for the lines
 */
export function pickCampTopoHit(
  hits: CampTopoHit[],
  target: CampTopoTarget,
  distance: (lonLat: [number, number]) => number
): { hit: CampTopoHit; kind: CampTopoKind } | null {
  const found = CLICKABLE[target].flatMap(([name, kind], rank) =>
    hits
      .filter((hit) => hit.layer.id === `${CAMPTOPO_HIT_PREFIX}${name}`)
      .map((hit) => ({
        hit,
        kind,
        rank,
        away: hit.geometry.type === 'Point' ? distance(hit.geometry.coordinates as [number, number]) : 0,
      }))
  );
  if (!found.length) return null;
  const nearest = Math.min(...found.map(({ away }) => away));
  const [{ hit, kind }] = found
    .filter(({ away }) => away <= nearest + SAME_PLACE)
    .sort((a, b) => a.rank - b.rank || a.away - b.away);
  return { hit, kind };
}

// --- the highlight ---

// what a feature state is set on: nothing for the features the tiles give no id to
export type CampTopoStateTarget = { source: string; sourceLayer: string; id: number };

export const campTopoStateTarget = ({ source, sourceLayer, id }: CampTopoHit): CampTopoStateTarget | null =>
  sourceLayer && typeof id === 'number' && id > 0 ? { source, sourceLayer, id } : null;

// --- what the sheet tells ---

export type CampTopoFeature = {
  kind: CampTopoKind;
  waypointType: (typeof KINDS)[CampTopoKind];
  // name, name:fr, name:en...
  names: Record<string, string>;
  elevation: number | null;
  sacScale: string | null;
  ref: string | null;
  private: boolean;
  osmUrl: string | null;
  // [longitude, latitude] of a point, null for a line
  lonLat: [number, number] | null;
};

const OSM_TYPES: Record<string, string> = { n: 'node', w: 'way', r: 'relation' };

// the tiles keep the OSM id as the id of the feature, and its type in `nwr`; no link without it, nor for the class-less
// name points, tagged "w" even when they come from a relation
function osmUrl(hit: CampTopoHit, properties: Record<string, unknown>) {
  const { class: cls, subclass } = properties;
  // the lines of the paths, tracks and lifts are ways, and say no `nwr` (their names do, under the same id)
  const nwr = properties.nwr ?? (hit.sourceLayer === 'transportation' ? 'w' : undefined);
  const type = OSM_TYPES[nwr as string];
  if (!type || !Number.isSafeInteger(hit.id) || (hit.id as number) <= 0) return null;
  if (nwr === 'w' && hit.sourceLayer === 'poi' && !cls && !subclass) return null;
  return `https://www.openstreetmap.org/${type}/${hit.id}`;
}

// the source layer of the names of the paths, tracks and lifts, under the same id as their geometry
export const CAMPTOPO_LINE_NAMES = 'transportation_name';

/** What a clicked feature is; `named`: the properties of its name, for a line drawn without one */
export function describeCampTopoFeature(
  hit: CampTopoHit,
  kind: CampTopoKind,
  named?: Record<string, unknown>
): CampTopoFeature {
  const given = Object.fromEntries(Object.entries(hit.properties).filter(([, value]) => value !== ''));
  const properties: Record<string, unknown> = { ...named, ...given };
  const spring = kind === 'water' && properties.subclass === 'spring';
  const actual = spring ? 'spring' : kind;
  const elevation = Number(properties.ele ?? NaN);
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  return {
    kind: actual,
    waypointType: KINDS[actual],
    names: Object.fromEntries(
      Object.entries(properties).filter(
        (entry): entry is [string, string] => /^name(:|$)/.test(entry[0]) && typeof entry[1] === 'string' && !!entry[1]
      )
    ),
    elevation: Number.isFinite(elevation) ? Math.round(elevation) : null,
    sacScale: text(properties.sac_scale),
    ref: text(properties.ref),
    private: properties.access === 'private',
    osmUrl: osmUrl(hit, properties),
    lonLat: hit.geometry.type === 'Point' ? (hit.geometry.coordinates as [number, number]) : null,
  };
}
