// The small icons of the overlays in the layer panel (OverlayChip.vue): SVG, 24 pixels wide. The icons of the overlays of
// points are those of the map, so that a chip looks like what it shows
import { dataAvalancheIcon, ffvlIcon, letterIcon, weatherStationIcon } from '@/components/yeti/maplibre/overlay-icons';

// a track: its colour on a white tile
export const lineGlyph = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><path d="M2 15 8 6l4 5 6-8" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// a waypoint
export const dotGlyph = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="6" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="10" cy="10" r="7" fill="none" stroke="rgba(0,0,0,.3)"/></svg>`;

// the airspaces: an area of each family, as the map draws them (airspaces.ts)
export const airspaceGlyph = (controlled: string, restricted: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><path d="M2 4h11v9H2z" fill="${controlled}" fill-opacity=".15" stroke="${controlled}" stroke-width="1.5"/><path d="M8 9h10v8H8z" fill="${restricted}" fill-opacity=".15" stroke="${restricted}" stroke-width="1.5"/></svg>`;

export {
  dataAvalancheIcon as dataAvalancheGlyph,
  ffvlIcon as ffvlGlyph,
  letterIcon as letterGlyph,
  weatherStationIcon as weatherStationGlyph,
};
