// the document markers of the 3D view (waypoints): the look of the 2D ones (map-documents.ts), a translucent disc of
// the colour of their category (or of the site, monochrome) with a white icon, of the same size, bigger by a third with
// their name when hovered or highlighted, but on a pin whose tip is the place: in a tilted view a disc does not show
// which spot it marks (styles in C2cMap). HTML elements placed by MapLibre on the terrain: a document has a handful of
// them. A click does what a click on a 2D marker does (C2cMap): the sheet of the document, another tab with Ctrl, Cmd,
// Shift or the middle button.
import { MARKER_DISC_OPACITY, MARKER_ICON_RATIO } from './map-documents';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export type Marker3d = {
  lonLat: [number, number];
  title: string;
  // the icon SVG (currentColor), drawn white, and the colour of the disc, from map-documents markerLook
  svgSrc: string;
  color: string;
  // the diameter of the disc zoomed in, in pixels: a waypoint grows with the zoom as in 2D (zoomScaled)
  size: number;
  zoomScaled: boolean;
  // the key of its feature: highlighted as the 2D one (hovered in the list, sheet open)
  key: string;
  // what a click opens, null for the document of the page
  document: C2cDocument | null;
};

/** A colour #rgb or #rrggbb with an opacity */
export function translucent(hex: string, opacity: number): string {
  const digits = hex.length === 4 ? [...hex.slice(1)].map((d) => d + d).join('') : hex.slice(1, 7);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

export function markerElement(marker: Marker3d): HTMLElement {
  // MapLibre places the root with a transform: the shape is drawn by an inner element
  const element = document.createElement('div');
  element.className =
    'map-3d-marker' +
    (marker.document ? ' map-3d-marker-link' : '') +
    (marker.zoomScaled ? ' map-3d-marker-zoom-scaled' : '');
  element.dataset.key = marker.key;
  element.style.setProperty('--marker-size', `${marker.size}px`);
  element.style.setProperty('--marker-icon-ratio', String(MARKER_ICON_RATIO));
  const body = document.createElement('div');
  body.className = 'map-3d-marker-body';
  body.style.backgroundColor = translucent(marker.color, MARKER_DISC_OPACITY);
  const icon = document.createElement('img');
  icon.className = 'map-3d-marker-icon';
  icon.alt = '';
  icon.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(marker.svgSrc.replace('fill="currentColor"', 'fill="white"'));
  const label = document.createElement('span');
  label.className = 'map-3d-marker-label';
  label.textContent = marker.title;
  body.append(icon);
  element.append(body, label);
  return element;
}
