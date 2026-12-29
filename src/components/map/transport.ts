// The public transport lines and stops of the map: vector tiles made twice a year from OpenStreetMap, with the ids of
// the timetables of Navitia (transport_tiles/ in the API repository). Their schema, how they are drawn, and what a click on
// them gives. The timetables are asked to the API (transport-service.ts)
import type { ExpressionSpecification, MapGeoJSONFeature } from 'maplibre-gl';

import config from '@/js/config';
import { normalizeColour } from '@/js/transport-utils';

export const TRANSPORT_LINES_LAYER = 'lines';
export const TRANSPORT_STOPS_LAYER = 'stops';

// the zooms of the tiles (the map overzooms them)
export const TRANSPORT_MIN_ZOOM = 5;
export const TRANSPORT_MAX_ZOOM = 14;

/** Where the tiles are; without a server for them, the layer is not offered */
export const transportTilesUrl = () =>
  config.urls.transportTiles ? `${config.urls.transportTiles.replace(/\/$/, '')}/{z}/{x}/{y}.mvt` : null;

export const TRANSPORT_ATTRIBUTIONS = [
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  '<a href="https://www.navitia.io" target="_blank" rel="noopener">Navitia</a>',
];

const MODE_COLOURS: Record<string, string> = {
  train: '#4a5568',
  subway: '#7a49c9',
  tram: '#cf3a3a',
  light_rail: '#cf3a3a',
  monorail: '#7a49c9',
  funicular: '#d9730d',
  aerialway: '#d9730d',
  ferry: '#1f9bd1',
};
export const TRANSPORT_COLOUR = '#1f6fd1';

/** Colour of a line: the one of its OpenStreetMap tags, or one by mode */
export const transportLineColour = ({ colour, mode }: { colour?: string; mode?: string }) =>
  normalizeColour(colour, MODE_COLOURS[mode ?? ''] ?? TRANSPORT_COLOUR);

// the same on the map: `to-color` takes the first of its values that is a colour
export const transportColourExpression = [
  'to-color',
  ['get', 'colour'],
  ['match', ['get', 'mode'], ...Object.entries(MODE_COLOURS).flat(), TRANSPORT_COLOUR],
] as unknown as ExpressionSpecification;

// in widths of the line
export const transportDashExpression: ExpressionSpecification = [
  'match',
  ['get', 'mode'],
  ['train', 'funicular'],
  ['literal', [3.5, 1.5]],
  'aerialway',
  ['literal', [1, 2]],
  'ferry',
  ['literal', [2, 2]],
  ['literal', [1, 0]],
];

/** A line or a stop that was clicked: the properties of the tiles (those without value are left out), and where */
export type TransportFeature = {
  kind: 'line' | 'stop';
  // the stop itself, or the place clicked on the line
  lon: number;
  lat: number;
  name?: string;
  // of a line; `rels`: its relations in OpenStreetMap
  ref?: string;
  network?: string;
  operator?: string;
  colour?: string;
  // its page on the site of its operator, and the site of its network
  website?: string;
  network_website?: string;
  from?: string;
  to?: string;
  mode?: string;
  rels?: string;
  opening_hours?: string;
  seasonal?: string;
  interval?: string;
  service?: string;
  // of a stop
  lines?: string;
  modes?: string;
  // its id in the timetables of Navitia; without id, its timetable is unknown
  navitia_id?: string;
};

export function describeTransportFeature(
  { sourceLayer, properties, geometry }: Pick<MapGeoJSONFeature, 'sourceLayer' | 'properties' | 'geometry'>,
  clicked: { lng: number; lat: number }
): TransportFeature {
  const kind = sourceLayer === TRANSPORT_STOPS_LAYER ? 'stop' : 'line';
  const [lon, lat] = kind === 'stop' && geometry.type === 'Point' ? geometry.coordinates : [clicked.lng, clicked.lat];
  return { ...properties, kind, lon, lat };
}
