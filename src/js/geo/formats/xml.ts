// What the formats of the GPS files (gpx.ts, kml.ts, tcx.ts) share: reading an XML document with the DOM of the
// browser, and writing one as OpenLayers wrote it (the files downloaded do not change).
import { mapPositions, toLonLat } from '../projection';

type Positions = number[] | Positions[];
/** A geometry of the API (GeoJSON in EPSG:3857) to write */
export type ExportedFeature = { name?: string; geometry: { type: string; coordinates: Positions } };
// the number of decimals of the coordinates, all of them by default
export type WriteOptions = { decimals?: number };

// ------------------------------------------------------------------------------------------------------------ reading

export const parseXml = (text: string): Element | null => {
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  return root ?? null;
};

export const children = (node: Element, name: string): Element[] =>
  Array.from(node.children).filter((n) => n.localName === name);

// the text of the last child of that name (the last one wins, as in the readers of OpenLayers)
export const childText = (node: Element, name: string): string | undefined =>
  children(node, name).at(-1)?.textContent ?? undefined;

// seconds since the Unix epoch of a date, 0 when it is none
export const seconds = (date: string | undefined) => {
  const time = Date.parse(date ?? '') / 1000;
  return Number.isNaN(time) ? 0 : time;
};

// ------------------------------------------------------------------------------------------------------------ writing

// in CDATA when it has to be, as OpenLayers did; else a text with its > escaped
const text = (value: string) =>
  /^\s|\s$|\n|\t|\r|<|&| {2}/.test(value)
    ? `<![CDATA[${value.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`
    : value.replaceAll('>', '&gt;');
export const nameElement = (feature: ExportedFeature) => (feature.name ? `<name>${text(feature.name)}</name>` : '');
export const element = (tag: string, attributes: string, content: string) =>
  content ? `<${tag}${attributes}>${content}</${tag}>` : `<${tag}${attributes}/>`;

// longitude, latitude, then the elevation and the time if any
export function lonLat<T extends Positions>(coordinates: T, { decimals }: WriteOptions): T {
  const power = 10 ** (decimals ?? 0);
  return mapPositions(coordinates, (position) => {
    const transformed = toLonLat(position);
    return decimals === undefined ? transformed : transformed.map((value) => Math.round(value * power) / power);
  });
}
