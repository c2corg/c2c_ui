// The form of the layer panel of the map (C2cMap.vue), from the size of the map, not of the device
// (c2corg/c2c_ui#5429):
// - a drawer inside the map when it holds enough tiles while the map stays visible beside it: on the left of a
//   landscape map, at the bottom of a portrait one, the layers chosen shown live on the map;
// - else a dialog over the page (modal), every section visible at once, or a full-screen panel on a phone.

import { PHONE_BREAKPOINT } from '@/stores/screen';

// a tile slot: the 78px LayerButton and the gap between tiles
export const LAYER_TILE = 78;
export const LAYER_TILE_GAP = 8;
export const LAYER_TILE_SLOT = LAYER_TILE + LAYER_TILE_GAP;
// the padding of the panel around its tiles
export const LAYER_PANEL_PADDING = 10;

// a drawer is offered when it holds this many tiles
export const DRAWER_MIN_TILES = 8;
// the most columns of the drawer on the left: the map keeps most of its width
export const DRAWER_MAX_COLUMNS = 5;
// the part of the map a drawer may cover: the map stays visible beside it
export const DRAWER_MAX_WIDTH_RATIO = 0.5;
export const DRAWER_MAX_HEIGHT_RATIO = 0.65;
// a drawer at the bottom shows at least this many rows of tiles, else the panel takes the whole screen
export const BOTTOM_DRAWER_MIN_ROWS = 5;
// under this height (a phone on its side), a dialog over the page has no room either: the full-screen panel
export const MODAL_MIN_HEIGHT = 500;

export type LayerPanelForm = 'drawer-left' | 'drawer-bottom' | 'modal' | 'fullscreen';

export interface Size {
  width: number;
  height: number;
}

// the tiles in a length of the panel, its padding left out
const tilesIn = (length: number) =>
  Math.max(0, Math.floor((length - 2 * LAYER_PANEL_PADDING + LAYER_TILE_GAP) / LAYER_TILE_SLOT));

export interface LayerPanelLayout {
  form: LayerPanelForm;
  // the columns of the drawer on the left; the other forms fill their width
  columns?: number;
}

export function layerPanelLayout(map: Size, viewport: Size): LayerPanelLayout {
  if (map.width >= map.height) {
    const columns = Math.min(DRAWER_MAX_COLUMNS, tilesIn(map.width * DRAWER_MAX_WIDTH_RATIO));
    const rows = tilesIn(map.height);
    if (columns * rows >= DRAWER_MIN_TILES) return { form: 'drawer-left', columns };
  } else {
    const columns = tilesIn(map.width);
    const rows = tilesIn(map.height * DRAWER_MAX_HEIGHT_RATIO);
    if (rows >= BOTTOM_DRAWER_MIN_ROWS && columns * rows >= DRAWER_MIN_TILES) return { form: 'drawer-bottom' };
  }
  const phone = viewport.width < PHONE_BREAKPOINT || viewport.height < MODAL_MIN_HEIGHT;
  return { form: phone ? 'fullscreen' : 'modal' };
}

// the drawer is in the map; the dialog and the full-screen panel over the page
export const isDrawer = (form: LayerPanelForm) => form === 'drawer-left' || form === 'drawer-bottom';

// the dialog: 6 columns, narrower on a narrow window, the same width as the CSS gives it
export const MODAL_COLUMNS = 6;
// its distance from the map and from the edges of the window
export const MODAL_MARGIN = 16;
export const modalWidth = (viewport: Size) =>
  Math.min(
    viewport.width - 2 * MODAL_MARGIN,
    MODAL_COLUMNS * LAYER_TILE_SLOT - LAYER_TILE_GAP + 2 * LAYER_PANEL_PADDING
  );

// the left of the dialog, in the window: pushed on the right of the map so that the layers chosen are seen on it, as
// far as the window allows (never resized: against the right edge of the window, over the map when there is no room)
export function modalLeft(map: { right: number }, viewport: Size) {
  const width = modalWidth(viewport);
  return Math.max(MODAL_MARGIN, Math.min(map.right + MODAL_MARGIN, viewport.width - width - MODAL_MARGIN));
}
