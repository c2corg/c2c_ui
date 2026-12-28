// The airspaces of openAIP (c2corg/c2c_ui#5359), harvested by the API every week and served as vector tiles: what their
// properties mean, their colours, and how their limits read. Informative only: never for navigation
import type { ExpressionSpecification } from 'maplibre-gl';

import config from '@/js/config';

// the layer of the tiles, and what each feature has (the codes of openAIP, Core API airspace-schema.json); a vector
// tile leaves out the attributes that have no value
export const AIRSPACES_SOURCE_LAYER = 'airspaces';
export interface AirspaceProperties {
  openaip_id: string;
  name?: string;
  type: number;
  icao_class?: number | null;
  lower_value?: number | null;
  lower_unit?: number | null;
  lower_datum?: number | null;
  upper_value?: number | null;
  upper_unit?: number | null;
  upper_datum?: number | null;
}

// the API has tiles from zoom 5 (empty below) to 12 (the map overzooms them)
export const AIRSPACES_MIN_ZOOM = 5;
export const AIRSPACES_MAX_ZOOM = 12;
export const airspacesTilesUrl = () => `${config.urls.api}/airspaces/tiles/{z}/{x}/{y}.mvt`;

// CC BY-NC 4.0: openAIP is credited wherever the layer is shown
export const AIRSPACES_ATTRIBUTION = '<a href="https://www.openaip.net" target="_blank" rel="noopener">© openAIP</a>';

// The families of the map: the areas closed or dangerous when active (restricted, danger, prohibited, military), the
// controlled ones (a clearance to enter), and the others (radio or transponder mandatory, gliders, air sports)
export type AirspaceFamily = 'restricted' | 'controlled' | 'other';
const FAMILIES: Record<Exclude<AirspaceFamily, 'other'>, number[]> = {
  // R, D, P, TRA, TSA, MTA, low altitude overflight restriction
  restricted: [1, 2, 3, 8, 9, 25, 29],
  // CTR, TMA, ATZ, MATZ, CTA, LTA, MCTR
  controlled: [4, 7, 13, 14, 26, 34, 36],
};
export const AIRSPACE_COLORS: Record<AirspaceFamily, string> = {
  restricted: 'rgb(210, 40, 40)',
  controlled: 'rgb(30, 90, 200)',
  other: 'rgb(220, 120, 0)',
};

export function airspaceFamily(type: number): AirspaceFamily {
  if (FAMILIES.restricted.includes(type)) return 'restricted';
  if (FAMILIES.controlled.includes(type)) return 'controlled';
  return 'other';
}

// the colour of a feature, for the paint of the layers
export const airspaceColorExpression: ExpressionSpecification = [
  'match',
  ['get', 'type'],
  FAMILIES.restricted,
  AIRSPACE_COLORS.restricted,
  FAMILIES.controlled,
  AIRSPACE_COLORS.controlled,
  AIRSPACE_COLORS.other,
];

// The name of each type the API keeps, in English: the acronyms are those of aviation in every language. The card
// translates them ($gettext, listed in its template for the extraction)
const TYPE_NAMES: Record<number, string> = {
  1: 'Restricted area',
  2: 'Danger area',
  3: 'Prohibited area',
  4: 'CTR',
  5: 'TMZ',
  6: 'RMZ',
  7: 'TMA',
  8: 'TRA',
  9: 'TSA',
  13: 'ATZ',
  14: 'MATZ',
  21: 'Gliding sector',
  25: 'MTA',
  26: 'CTA',
  28: 'Air sports or recreational activity',
  29: 'Low altitude overflight restriction',
  34: 'LTA',
  36: 'MCTR',
};
export const airspaceTypeName = (type: number) => TYPE_NAMES[type] ?? 'Airspace';

// the ICAO class: 0 A to 6 G; 8 is none (the special use airspaces)
export const icaoClassLetter = (icaoClass: number | null | undefined) =>
  typeof icaoClass === 'number' && icaoClass >= 0 && icaoClass <= 6 ? 'ABCDEFG'[icaoClass] : null;

// the units and the references of a limit
const METER = 0;
const FEET = 1;
const FLIGHT_LEVEL = 6;
const GROUND = 0;
const SEA_LEVEL = 1;
const FEET_IN_METERS = 0.3048;

// A limit as pilots read it (FL 115, 4500 ft AMSL, 300 m AGL, GND), and in metres when it is not (about: a flight level
// is a pressure). An unknown one is a question mark
export function formatAirspaceLimit(
  value: number | null | undefined,
  unit: number | null | undefined,
  datum: number | null | undefined,
  groundLabel: string
): string {
  if (typeof value !== 'number' || typeof unit !== 'number') return '?';
  if (unit === FLIGHT_LEVEL) return `FL ${value} (≈ ${Math.round(value * 100 * FEET_IN_METERS)} m)`;
  if (value === 0 && datum === GROUND) return groundLabel;
  const reference = datum === GROUND ? ' AGL' : datum === SEA_LEVEL ? ' AMSL' : '';
  if (unit === FEET) return `${value} ft${reference} (≈ ${Math.round(value * FEET_IN_METERS)} m)`;
  if (unit === METER) return `${value} m${reference}`;
  return '?';
}

// The order of the floors: those above the ground first (they cannot be compared with the others without the elevation
// of the ground, and the ground is the lowest), then those above the sea and the flight levels, in feet; an unknown
// floor last
function floorOrder(airspace: AirspaceProperties): [number, number] {
  const { lower_value: value, lower_unit: unit, lower_datum: datum } = airspace;
  if (typeof value !== 'number' || typeof unit !== 'number') return [2, 0];
  const feet = unit === FLIGHT_LEVEL ? value * 100 : unit === METER ? value / FEET_IN_METERS : value;
  return [datum === GROUND ? 0 : 1, feet];
}

/**
 * Is the floor of an airspace under a flight level? A floor above the ground is (the height of a free flight above the
 * ground is far under FL 115), and an unknown one too: better shown than missed
 */
export function isFloorBelow(airspace: AirspaceProperties, flightLevel: number): boolean {
  const [group, feet] = floorOrder(airspace);
  return group !== 1 || feet < flightLevel * 100;
}

// The airspaces under a click, once each (a polygon is in every tile it crosses), the lowest first: the one a pilot
// meets first
export function airspacesUnder(features: { properties: object }[]): AirspaceProperties[] {
  const byId = new Map<string, AirspaceProperties>();
  for (const { properties } of features) {
    const airspace = properties as unknown as AirspaceProperties;
    if (airspace.openaip_id && !byId.has(airspace.openaip_id)) byId.set(airspace.openaip_id, airspace);
  }
  return [...byId.values()].sort((a, b) => {
    const [groupA, feetA] = floorOrder(a);
    const [groupB, feetB] = floorOrder(b);
    return groupA - groupB || feetA - feetB;
  });
}
