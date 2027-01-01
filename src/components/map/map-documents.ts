// The documents on the MapLibre map: each one gives GeoJSON features (longitude, latitude) that carry how they are
// drawn (the styles of the former OpenLayers map) as properties, read by the layers of documentLayers().
import type { Feature, Geometry, Position } from 'geojson';
import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

import { geometryToLonLat } from '@/js/geo/projection';
import { iconSvg } from '@/js/icons';
import { isApproximateQuality, isOtherSite, sourceColor } from '@/js/partner-sources';
import utils from '@/js/utils';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the drawing properties given by other services: transport lines and stops, start points, areas
export type FeatureProperties = {
  color?: string;
  strokeColor?: string;
  border_color?: string;
  border_width?: number;
  radius?: number;
  image_url?: string;
  name?: string;
  isWalking?: boolean;
  /** Its name always shown, not only when highlighted: the times of a journey (itinevert-journey.ts) */
  alwaysLabel?: boolean;
  // a waypoint numbered as in the list next to the map, instead of its icon
  number?: number;
};

const customIconSvg = (prefix: string, iconName: string) => iconSvg({ prefix, iconName });

// built on first use: icons are only registered when the font-awesome plugin is installed,
// which happens after this module is evaluated
let svgSrcByDocumentTypeCache: Record<string, string> | undefined;
export const getSvgSrcByDocumentType = function () {
  svgSrcByDocumentTypeCache ??= {
    i: iconSvg({ prefix: 'fas', iconName: 'image' }),
    o: customIconSvg('document-type', 'outing'),
    r: iconSvg({ prefix: 'fas', iconName: 'route' }),
    u: iconSvg({ prefix: 'fas', iconName: 'user' }),
    x: iconSvg({ prefix: 'fas', iconName: 'flag-checkered' }),
    s: iconSvg({ prefix: 'fas', iconName: 'bus' }),
    z: customIconSvg('waypoint', 'access'),
  };
  return svgSrcByDocumentTypeCache;
};

const colorByConditionRating: Record<string, string> = {
  excellent: '#008000',
  good: '#9ACD32',
  average: '#FFFF00',
  poor: '#FF0000',
  awful: '#8B0000',
};

/** The icon of a document marker and its colour (condition, public transport), when it has a plain one */
export const getDocumentIcon = function (document: C2cDocument): { svgSrc: string; color: string } | null {
  const type = document.type;
  let color = document.condition_rating ? colorByConditionRating[document.condition_rating] : '#F93';

  if (type === 'i' || type === 'u' || type === 'x' || type === 'o' || type === 'r' || type === 's') {
    return { svgSrc: getSvgSrcByDocumentType()[type], color };
  }
  if (type === 'w') {
    if (
      (document.waypoint_type === 'access' &&
        document.public_transportation_rating &&
        document.public_transportation_rating !== 'no service') ||
      (document.properties && document.properties!.color === 'green')
    ) {
      color = '#4baf50';
    }
    return { svgSrc: customIconSvg('waypoint', document.waypoint_type || 'misc'), color };
  }
  return null;
};

// One width scale for every line of the map (documents, overlays tracks): a line on a wider casing, so that it reads on
// any background. Under the pointer, the documents mostly change colour (red) and grow a little; the tracks of the
// overlays grow more, to be followed among many others. The public transport lines are wider, in their own colours on
// a wide white casing: a journey reads on the topographic maps and among the orange markers of the routes.
export const LINE_WIDTH = 2.5;
export const LINE_CASING_WIDTH = 4.5;
export const LINE_HIGHLIGHTED_WIDTH = 4.5;
export const LINE_HIGHLIGHTED_CASING_WIDTH = 7.5;
export const DOCUMENT_HIGHLIGHTED_EXTRA_WIDTH = 0.5;
// the casing of the documents lines, dark enough for the yellow to read on light rock and snow (also in 3D)
export const LINE_CASING_COLOR = '#404040';
export const PUBLIC_TRANSPORT_EXTRA_WIDTH = 2;
export const PUBLIC_TRANSPORT_CASING_EXTRA_WIDTH = 4;

// What a feature is drawn with. Lines and outlines: a casing under a stroke. Points: a circle under an icon, ordered
// by their sort keys (the z-index of the OpenLayers styles).
type Style = {
  fill?: string;
  casing?: string;
  casingWidth?: number;
  stroke?: string;
  strokeWidth?: number;
  dashed?: boolean;
  circleRadius?: number;
  circleFill?: string;
  circleStroke?: string;
  circleStrokeWidth?: number;
  circleSort?: number;
  icon?: string;
  iconSort?: number;
  // a document marker: its disc translucent
  marker?: boolean;
  // the circle and the icon drawn smaller zoomed out (MARKER_ZOOMS): their sizes are the ones zoomed in
  zoomScaled?: boolean;
};

// the name of a highlighted feature, on its right
export type Label = { text: string; publicTransport: boolean };

// the layers the points are drawn in: the waypoints of the "Waypoints" overlay under the images, under the documents,
// under their waypoints
export type Group = 'nearby' | 'images' | 'documents' | 'waypoints';
// a version of a document in the diff view: the old one in red, under the new one in green
export type Diff = 'old' | 'new';

// The icons drawn on the map, by id: the SVG of Font Awesome icons in a colour and a size, or images of a URL at a
// scale. MapLibre needs them as images, added before the features that use them (loadIcons).
type IconSpec = { svg: string; size: number } | { url: string; scale: number };
const iconSpecs = new Map<string, IconSpec>();

function svgIcon(svgSrc: string, color: string, size: number) {
  // the bus is white on its coloured circle
  const svg = svgSrc.replace('fill="currentColor"', `fill="${svgSrc.includes('bus') ? 'white' : color}"`);
  const id = `svg:${size}:${svg}`;
  iconSpecs.set(id, { svg, size });
  return id;
}

function urlIcon(url: string, scale: number) {
  const id = `url:${scale}:${url}`;
  iconSpecs.set(id, { url, scale });
  return id;
}

async function iconImage(spec: IconSpec, pixelRatio: number): Promise<ImageData> {
  const image = new Image();
  if ('svg' in spec) {
    // the size of the icon, in device pixels: sharp on any screen
    const size = Math.round(spec.size * pixelRatio);
    image.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(spec.svg.replace('<svg ', `<svg width="${size}px" height="${size}px" `));
  } else {
    image.src = spec.url;
  }
  await image.decode();
  const scale = 'svg' in spec ? 1 : spec.scale * pixelRatio;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = new OffscreenCanvas(width, height).getContext('2d')!;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** Adds to the map the icons of the features it does not have yet */
export async function loadIcons(map: MapLibreMap, features: Feature[]): Promise<void> {
  const ids = new Set(features.map((feature) => feature.properties?.icon as string | undefined));
  const pixelRatio = map.getPixelRatio();
  await Promise.all(
    [...ids].map(async (id) => {
      const spec = id && iconSpecs.get(id);
      if (!spec || map.hasImage(id)) return;
      const image = await iconImage(spec, pixelRatio).catch(() => null);
      if (image && !map.hasImage(id)) map.addImage(id, image, { pixelRatio });
    })
  );
}

// The circle radius of MapLibre does not include the stroke, the OpenLayers one includes half of it
const circle = (radius: number, fill: string, stroke?: string, strokeWidth = 0) => ({
  circleRadius: radius - strokeWidth / 2,
  circleFill: fill,
  ...(stroke ? { circleStroke: stroke, circleStrokeWidth: strokeWidth } : {}),
});

const label = (text: string | undefined, highlight: boolean, publicTransport = false): Label | undefined =>
  highlight && text ? { text: utils.stringDivider(text, 30, '\n'), publicTransport } : undefined;

// The waypoints in the colour of their category, after the points of interest of gpx.studio: green for the mountain
// (summits, climbing), blue for the water, yellow to sleep, coral to eat, dark blue for the public transport, pink for
// the air sports, dark grey for the others. The accesses without public transport are dark grey, as the car parks there.
const CATEGORY_COLORS = {
  mountain: '#008000',
  water: '#00bfff',
  // darker than the one of gpx.studio: its white icon reads
  sleep: '#c99700',
  wardened: '#d32f2f',
  food: '#ff7f50',
  transport: '#00008b',
  air: '#ff69b4',
  other: '#444444',
};
const WAYPOINT_CATEGORIES: Record<string, keyof typeof CATEGORY_COLORS> = {
  summit: 'mountain',
  pass: 'mountain',
  climbing_outdoor: 'mountain',
  climbing_indoor: 'mountain',
  slackline_spot: 'mountain',
  lake: 'water',
  waterfall: 'water',
  waterpoint: 'water',
  bisse: 'water',
  canyon: 'water',
  hut: 'sleep',
  gite: 'sleep',
  shelter: 'sleep',
  bivouac: 'sleep',
  camp_site: 'sleep',
  base_camp: 'sleep',
  local_product: 'food',
  paragliding_takeoff: 'air',
  paragliding_landing: 'air',
};

/** The colour of the category of a waypoint (monochrome off) */
export function waypointCategoryColor(document: C2cDocument): string {
  if (document.waypoint_type === 'access') {
    const served = !!document.public_transportation_rating && document.public_transportation_rating !== 'no service';
    return CATEGORY_COLORS[served ? 'transport' : 'other'];
  }
  return CATEGORY_COLORS[WAYPOINT_CATEGORIES[String(document.waypoint_type)] ?? 'other'];
}

// The places to sleep by what they offer: red for the huts and gîtes with beds, their own icon when wardened, the one
// of the shelters when not; yellow for a roof only, or a key to fetch. The hut_category of the huts comes with the
// listings (API): without it (an older API), a hut keeps the yellow of its category.
const ROOF = { prefix: 'fas', iconName: 'angle-up' } as const;
const SHELTER = { prefix: 'waypoint', iconName: 'shelter' } as const;
const SLEEP_LOOKS: Record<string, { color: string; icon?: { prefix: string; iconName: string } }> = {
  wardened: { color: CATEGORY_COLORS.wardened },
  no_warden: { color: CATEGORY_COLORS.wardened, icon: SHELTER },
  always_accessible: { color: CATEGORY_COLORS.wardened, icon: SHELTER },
  key_needed: { color: CATEGORY_COLORS.sleep, icon: { prefix: 'fas', iconName: 'key' } },
  shelter: { color: CATEGORY_COLORS.sleep, icon: ROOF },
};

/** The colour of a waypoint, and the icon that replaces its own (monochrome off) */
export function waypointCategoryLook(document: C2cDocument): { color: string; svgSrc?: string } {
  const look =
    document.waypoint_type === 'hut'
      ? SLEEP_LOOKS[String(document.hut_category)]
      : document.waypoint_type === 'shelter'
        ? SLEEP_LOOKS.shelter
        : document.waypoint_type === 'gite'
          ? { color: CATEGORY_COLORS.wardened, icon: { prefix: 'fas', iconName: 'house-flag' } }
          : undefined;
  if (!look) return { color: waypointCategoryColor(document) };
  return { color: look.color, ...(look.icon ? { svgSrc: iconSvg(look.icon) } : {}) };
}

// the number of a marker, drawn as its icon
const NUMBER_COLOR = '#337ab7';
const numberSvg = (number: number) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><text fill="currentColor" x="8" y="13.5" ' +
  `text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700">${number}</text></svg>`;

/**
 * The icon of a document marker and the colour of its disc: its number when it has one; a waypoint in the colour of its
 * category (with the icon of what a place to sleep offers), unless monochrome; the other documents in the colour of
 * getDocumentIcon. The 2D markers (pointStyle) and the 3D ones (map-3d-markers.ts).
 */
export function markerLook(document: C2cDocument, monochrome: boolean): { svgSrc: string; color: string } | null {
  if (document.properties?.number) {
    return { svgSrc: numberSvg(document.properties.number), color: NUMBER_COLOR };
  }
  const icon = getDocumentIcon(document);
  if (!icon || monochrome || document.type !== 'w') return icon;
  const look = waypointCategoryLook(document);
  return { svgSrc: look.svgSrc ?? icon.svgSrc, color: look.color };
}

// A document marker: a disc of the colour of its icon, translucent, the icon in white on it, bigger when highlighted (by
// a third). It reads on any background and hides little of the map. The radius of a waypoint grows with the zoom
// (MARKER_ZOOMS): this one is its radius zoomed in. The other documents (outings, routes...) have a fixed one, as
// their lists show the map zoomed out
export const WAYPOINT_MARKER_RADIUS = 14;
export const MARKER_RADIUS = 15;
export const MARKER_ICON_RATIO = 0.6;
export const MARKER_HIGHLIGHT_SCALE = 4 / 3;
const markerRadius = (highlight: boolean, zoomScaled = false) => {
  const radius = zoomScaled ? WAYPOINT_MARKER_RADIUS : MARKER_RADIUS;
  return highlight ? radius * MARKER_HIGHLIGHT_SCALE : radius;
};
function markerStyle(svgSrc: string, color: string, highlight: boolean, zoomScaled: boolean): Style {
  const bus = svgSrc.includes('bus');
  const zIndex = highlight ? 101 : 1;
  const busFill = highlight ? '#4baf50' : '#337ab7';
  const radius = markerRadius(highlight, zoomScaled);
  return {
    ...circle(radius, bus ? busFill : color),
    circleSort: zIndex,
    icon: svgIcon(svgSrc, 'white', Math.round(2 * radius * MARKER_ICON_RATIO)),
    iconSort: zIndex + 1,
    marker: true,
    ...(zoomScaled ? { zoomScaled } : {}),
  };
}

// a colour of the form #rgb or #rrggbb, mixed with white: `ratio` of the colour
function lighten(hex: string, ratio: number) {
  const digits = hex.length === 4 ? [...hex.slice(1)].map((d) => d + d).join('') : hex.slice(1);
  const channel = (i: number) =>
    Math.round(parseInt(digits.slice(2 * i, 2 * i + 2), 16) * ratio + 255 * (1 - ratio))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * An outing of another site (a partner outing): a disc in the colour of its site, smaller and lighter when its place is
 * rough (the centre of its area, its summit); its track in the same colour, on white
 */
function otherSiteStyle(
  document: C2cDocument,
  part: Part,
  title: string,
  highlight: boolean
): { style: Style; label?: Label } {
  const color = sourceColor(document.source!);
  if (part === 'detail') {
    return { style: casedLine(highlight ? 'red' : color, 'white', highlight), label: lineLabel(title, highlight) };
  }
  const sort = highlight ? 101 : 40;
  const stroke = highlight ? 'red' : 'white';
  const style = isApproximateQuality(document.geometry?.quality)
    ? circle(highlight ? 8 : 5, lighten(color, 0.55), stroke, 1)
    : circle(highlight ? 10 : 7, color, stroke, 2);
  return { style: { ...style, circleSort: sort }, label: label(title, highlight) };
}

function pointStyle(document: C2cDocument, highlight: boolean, monochrome: boolean): Style | null {
  const properties = (document.properties ?? {}) as FeatureProperties;
  const type = document.type as string;

  if (type === 'start') {
    return {
      ...circle(properties.radius || 10, properties.color || '#4CAF50', 'white', 2),
      circleSort: highlight ? 101 : 60,
      ...(properties.image_url ? { icon: urlIcon(properties.image_url, 0.8), iconSort: highlight ? 102 : 61 } : {}),
    };
  }
  if (type === 'p') {
    return {
      ...circle(
        properties.radius || 5,
        properties.color || '#ffffff',
        properties.border_color || '#000000',
        properties.border_width || 1
      ),
      circleSort: highlight ? 101 : 50,
    };
  }
  const look = markerLook(document, monochrome);
  if (look) {
    return markerStyle(look.svgSrc, look.color, highlight, type === 'w');
  }
  if (type === 'z') {
    // a stop area: the icon in its colour on a white disc ringed with green
    const color =
      document.public_transportation_rating && document.public_transportation_rating !== 'no service'
        ? '#4baf50'
        : '#F93';
    const radius = markerRadius(highlight);
    return {
      ...circle(radius, 'white', '#4baf50', 2),
      circleSort: highlight ? 101 : 50,
      icon: svgIcon(getSvgSrcByDocumentType()['z'], color, Math.round(2 * radius * MARKER_ICON_RATIO)),
      iconSort: highlight ? 102 : 51,
      marker: true,
    };
  }
  if (type === 'a') {
    return null;
  }
  throw new Error('Wrong document specification');
}

// a line on a wider casing, a little wider under the pointer
function casedLine(
  stroke: string,
  casing: string,
  highlight: boolean,
  extra = 0,
  dashed = false,
  casingExtra = extra
): Style {
  const width = extra + (highlight ? DOCUMENT_HIGHLIGHTED_EXTRA_WIDTH : 0);
  return {
    casing,
    casingWidth: LINE_CASING_WIDTH + casingExtra + (highlight ? DOCUMENT_HIGHLIGHTED_EXTRA_WIDTH : 0),
    stroke,
    strokeWidth: LINE_WIDTH + width,
    ...(dashed ? { dashed } : {}),
  };
}

function lineStyle(highlight: boolean, properties?: FeatureProperties | null): Style {
  if (properties?.color) {
    // public transport: its colour on white, red under the pointer
    const dashed = !highlight && !!properties.isWalking;
    return casedLine(
      highlight ? 'red' : `#${properties.color}`,
      'white',
      highlight,
      PUBLIC_TRANSPORT_EXTRA_WIDTH,
      dashed,
      PUBLIC_TRANSPORT_CASING_EXTRA_WIDTH
    );
  }
  // the documents: yellow on dark grey, red under the pointer
  return casedLine(highlight ? 'red' : 'yellow', LINE_CASING_COLOR, highlight);
}

const lineLabel = (title: string, highlight: boolean, properties?: FeatureProperties | null) =>
  properties?.color ? label(properties.name, highlight, true) : label(title, highlight);

function polygonStyle(highlight: boolean, properties?: FeatureProperties | null): Style {
  if (properties) {
    return { fill: properties.color, stroke: properties.strokeColor, strokeWidth: highlight ? 4 : 2 };
  }
  // no properties (regular area documents): outline only, like other documents, with a transparent fill that makes
  // the inside of the area hit by the pointer
  return { ...lineStyle(highlight), fill: 'rgba(0, 0, 0, 0)' };
}

// the diff view: the old version in red, wider, under the new one in green
const diffStyle = (old: boolean): Style => ({
  stroke: old ? 'red' : 'green',
  strokeWidth: old ? 5 : 3,
  ...circle(old ? 10 : 5, old ? 'rgba(255, 0, 0, 0.5)' : 'rgba(0, 255, 0, 0.9)'),
  circleSort: old ? 0 : 1,
});

// what part of a document a feature is: its point, or its line (or polygon)
export type Part = 'point' | 'detail';

export type DocumentFeatureProperties = Style & { key: string; group: Group };

/** The key of the feature of a part of a document, in a group */
// a document of another site has no document_id: its id there (partner-outings-service.ts)
export const featureKey = (group: Group | Diff, document: C2cDocument, part: Part) =>
  `${group}:${document.type}:${isOtherSite(document) ? document.id : document.document_id}:${part}`;

export type DocumentFeature = {
  key: string;
  document: C2cDocument;
  group: Group;
  part: Part;
  // in longitude, latitude
  geometry: Geometry;
  diff?: Diff;
};

/**
 * The features of a document: outside edition and diffs, the point marker of a document with a line adds nothing to the
 * line: the line alone is shown. The polygon of an area.
 */
export function documentFeatures(document: C2cDocument | null, group: Group, diff?: Diff): DocumentFeature[] {
  const geometry = document?.geometry;
  if (!geometry) {
    return [];
  }
  const feature = (part: Part, json: string): DocumentFeature => ({
    key: featureKey(diff ?? group, document, part),
    document,
    group,
    part,
    geometry: geometryToLonLat(JSON.parse(json) as Geometry & { coordinates: Position[] }),
    ...(diff ? { diff } : {}),
  });
  if (document.type === 'a') {
    return geometry.geom_detail ? [feature('detail', geometry.geom_detail)] : [];
  }
  const lineOnly = !!geometry.geom_detail && !diff;
  return [
    ...(geometry.geom && !lineOnly ? [feature('point', geometry.geom)] : []),
    ...(geometry.geom_detail ? [feature('detail', geometry.geom_detail)] : []),
  ];
}

/**
 * How a feature is drawn, and its label when highlighted. Monochrome: the waypoints all in the colour of the site, not
 * in the one of their category. The waypoints of the "Waypoints" overlay (group nearby): always in the colour of their
 * category, as on /map. Source dots: the outings of c2c as the dots of the other sites (the map of /metaskirando)
 */
export function featureStyle(
  { document, part, geometry, diff, group }: DocumentFeature,
  title: string,
  highlight: boolean,
  { monochrome = false, sourceDots = false }: { monochrome?: boolean; sourceDots?: boolean } = {}
): { style: Style | null; label?: Label } {
  if (diff) {
    return { style: diffStyle(diff === 'old') };
  }
  const properties = document.properties as FeatureProperties | null | undefined;
  // the outings of another site, and with `sourceDots` (the map of /metaskirando) those of c2c too: a dot of their source
  if (isOtherSite(document) || (sourceDots && document.type === 'o')) {
    return otherSiteStyle(document, part, title, highlight);
  }
  if (part === 'point') {
    return {
      style: pointStyle(document, highlight, monochrome && group !== 'nearby'),
      label:
        properties?.alwaysLabel && properties.name
          ? { text: properties.name, publicTransport: true }
          : label(title, highlight),
    };
  }
  if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
    return {
      style: polygonStyle(highlight, properties),
      label: properties ? label(properties.name || title, highlight, true) : lineLabel(title, highlight),
    };
  }
  return { style: lineStyle(highlight, properties), label: lineLabel(title, highlight, properties) };
}

/** The GeoJSON feature drawn for a document feature. Highlighted: its point drawn above all the others */
export const toGeoJson = (feature: DocumentFeature, style: Style, highlight = false): Feature => ({
  type: 'Feature',
  geometry: feature.geometry,
  // without the undefined values: they would pass the has filters of the layers
  properties: {
    ...Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined)),
    key: feature.key,
    group: feature.group,
    ...(highlight ? { highlight: true } : {}),
  },
});

/** Where the label of a feature goes: the point, the middle of the (first) line, the middle of the polygon */
export function labelAnchor(geometry: Geometry): [number, number] {
  switch (geometry.type) {
    case 'Point': {
      // a point can have an elevation and a time too: a marker takes the longitude and the latitude only
      const [lon, lat] = geometry.coordinates;
      return [lon, lat];
    }
    case 'LineString':
    case 'MultiLineString': {
      const line = geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates[0];
      const lengths = line.slice(1).map((point, i) => Math.hypot(point[0] - line[i][0], point[1] - line[i][1]));
      let half = lengths.reduce((sum, length) => sum + length, 0) / 2;
      for (let i = 0; i < lengths.length; i++) {
        if (half <= lengths[i]) {
          const t = lengths[i] ? half / lengths[i] : 0;
          return [line[i][0] + t * (line[i + 1][0] - line[i][0]), line[i][1] + t * (line[i + 1][1] - line[i][1])];
        }
        half -= lengths[i];
      }
      return line[0] as [number, number];
    }
    default: {
      const ring =
        geometry.type === 'Polygon'
          ? geometry.coordinates[0]
          : geometry.type === 'MultiPolygon'
            ? geometry.coordinates[0][0]
            : [];
      const xs = ring.map((point) => point[0]);
      const ys = ring.map((point) => point[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
  }
}

const has = (property: string): ExpressionSpecification => ['has', property];
const get = (property: string): ExpressionSpecification => ['get', property];
const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;

const WALK_WIDTHS = {
  casing: LINE_CASING_WIDTH + PUBLIC_TRANSPORT_CASING_EXTRA_WIDTH,
  stroke: LINE_WIDTH + PUBLIC_TRANSPORT_EXTRA_WIDTH,
};

// the lines of the documents: a casing and a stroke, dashed (8 px dashes) or not
function lineLayers(prefix: 'casing' | 'stroke', source: string): LayerSpecification[] {
  const width = prefix === 'casing' ? 'casingWidth' : 'strokeWidth';
  const paint = { 'line-color': get(prefix), 'line-width': get(width) };
  return [
    {
      id: `documents-${prefix}`,
      type: 'line',
      source,
      filter: ['all', has(prefix), ['!', has('dashed')], ['!', has('highlight')]],
      layout: lineLayout,
      paint,
    },
    {
      id: `documents-${prefix}-dashed`,
      type: 'line',
      source,
      filter: ['all', has(prefix), has('dashed')],
      layout: lineLayout,
      // in line widths: 8 px dashes for the casing and the line of the walks (public transport, not highlighted)
      paint: { ...paint, 'line-dasharray': [8 / WALK_WIDTHS[prefix], 8 / WALK_WIDTHS[prefix]] },
    },
  ] as LayerSpecification[];
}

// the highlighted lines (red, never dashed): above all the markers, the track hovered is seen whole
const highlightedLineLayers = (source: string): LayerSpecification[] =>
  (['casing', 'stroke'] as const).map((prefix) => ({
    id: `highlighted-${prefix}`,
    type: 'line',
    source,
    filter: ['all', has(prefix), has('highlight')],
    layout: lineLayout,
    paint: { 'line-color': get(prefix), 'line-width': get(prefix === 'casing' ? 'casingWidth' : 'strokeWidth') },
  }));

// The markers of the waypoints drawn smaller zoomed out: a radius of 9 px up to the first zoom (where the waypoints appear on the map of
// the waypoints), the whole one from the second, in between in proportion. MapLibre zooms, the ones of OpenLayers (the
// URL, the levels of the map) minus one: 11 and 13.
const MARKER_ZOOMS = [10, 12];
const MARKER_ZOOMED_OUT = 9 / WAYPOINT_MARKER_RADIUS;
// the discs of the markers translucent: the map shows through them, their icon does not
export const MARKER_DISC_OPACITY = 0.65;

/** The scale of the waypoint markers at a MapLibre zoom, as the layers draw them (zoomScaled): for the 3D markers */
export function waypointMarkerScale(zoom: number): number {
  const [from, to] = MARKER_ZOOMS;
  const t = Math.min(1, Math.max(0, (zoom - from) / (to - from)));
  return MARKER_ZOOMED_OUT + t * (1 - MARKER_ZOOMED_OUT);
}
const zoomScaled = (value: number | ExpressionSpecification): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  MARKER_ZOOMS[0],
  ['case', has('zoomScaled'), ['*', MARKER_ZOOMED_OUT, value], value],
  MARKER_ZOOMS[1],
  value,
];

// The circles of the points are drawn in one layer, their icons in the next one: the icon of a point is above the circle
// of any other. The highlighted points have their own layers, above all the others: the icon of a neighbour would
// otherwise be drawn on the bigger circle of the highlighted point.
function pointLayers(id: Group | 'highlighted', source: string): LayerSpecification[] {
  // only points: on a line, MapLibre would draw them at every vertex
  const inGroup: ExpressionSpecification = [
    'all',
    ['==', ['geometry-type'], 'Point'],
    id === 'highlighted' ? has('highlight') : ['all', ['==', get('group'), id], ['!', has('highlight')]],
  ];
  return [
    {
      id: `${id}-circle`,
      type: 'circle',
      source,
      filter: ['all', inGroup, has('circleRadius')],
      layout: { 'circle-sort-key': get('circleSort') },
      paint: {
        'circle-radius': zoomScaled(get('circleRadius')),
        'circle-color': get('circleFill'),
        'circle-stroke-color': ['coalesce', get('circleStroke'), 'transparent'],
        'circle-stroke-width': ['coalesce', get('circleStrokeWidth'), 0],
        'circle-opacity': ['case', has('marker'), MARKER_DISC_OPACITY, 1],
      },
    },
    {
      id: `${id}-icon`,
      type: 'symbol',
      source,
      filter: ['all', inGroup, has('icon')],
      layout: {
        'icon-image': get('icon'),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'symbol-sort-key': get('iconSort'),
        'icon-size': zoomScaled(1),
      },
    },
  ] as LayerSpecification[];
}

/**
 * The layers of the documents, bottom to top (the waypoints of the "Waypoints" overlay first, under all that is about
 * the page), then the ones of the waypoints, of the highlighted points and of the highlighted lines (above all the
 * markers)
 */
export function documentLayers(source: string): { documents: LayerSpecification[]; waypoints: LayerSpecification[] } {
  return {
    documents: [
      ...pointLayers('nearby', source),
      ...pointLayers('images', source),
      { id: 'documents-fill', type: 'fill', source, filter: has('fill'), paint: { 'fill-color': get('fill') } },
      ...lineLayers('casing', source),
      ...lineLayers('stroke', source),
      ...pointLayers('documents', source),
    ] as LayerSpecification[],
    waypoints: [
      ...pointLayers('waypoints', source),
      ...pointLayers('highlighted', source),
      ...highlightedLineLayers(source),
    ],
  };
}
