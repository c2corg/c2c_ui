// The answer of the YETI service (a WPS Execute response, XML): the image of the risk, where it goes, and its legend
import type { YetiLegend } from '@/components/yeti/yetix-types';

// west, south, east, north, in degrees
export type LonLatBbox = [number, number, number, number];

export type YetiResult = {
  // the PNG as a data URL: it is in the response, there is no URL to load
  image: string;
  bbox: LonLatBbox;
  legend: YetiLegend;
  // the sources of the data, one each
  attributions: string[];
};

// The extent as the service writes it, west, south, east, north in degrees: the first four numbers, as the OpenLayers map
// read it. Spaces, new lines and what follows the four (a comma at the end, more values) do not matter. The text is in the
// error, to tell what the service answered when it is not one
function parseBbox(text: string): LonLatBbox {
  const values = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(Number);
  const bbox = values.slice(0, 4);
  if (bbox.length !== 4 || bbox.some((value) => !Number.isFinite(value)))
    throw new Error(`No extent in the answer: "${text.slice(0, 200)}"`);
  return bbox as LonLatBbox;
}

export function parseYetiResult(xmlText: string): YetiResult {
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  const data = xml.getElementsByTagName('wps:ComplexData');
  if (data.length < 3) throw new Error('Unexpected answer of the YETI service');
  const bbox = parseBbox(data[1].textContent ?? '');
  const legend = JSON.parse(data[2].textContent!) as YetiLegend;
  legend.items.forEach((item) => {
    // [r, g, b] in the answer
    const [r, g, b] = item.color as unknown as number[];
    item.color = `rgb(${r}, ${g}, ${b})`;
  });
  return {
    image: 'data:image/png;base64,' + data[0].textContent,
    bbox,
    legend,
    attributions: legend.attributions ?? [],
  };
}

// the corners of an image source, clockwise from the north west
export const imageCoordinates = ([west, south, east, north]: LonLatBbox) =>
  [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ] as [[number, number], [number, number], [number, number], [number, number]];
