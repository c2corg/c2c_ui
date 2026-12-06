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
// the columns of the drawer on the left and of the dialog, more only when its sections are higher than the room
// (wider rather than scrolled, a phone on its side)
export const PREFERRED_COLUMNS = 4;
// the part of the map a drawer on the left covers to be offered, and the most it covers when widened: the map stays
// visible beside it
export const DRAWER_MAX_WIDTH_RATIO = 0.5;
export const DRAWER_WIDENED_WIDTH_RATIO = 0.7;
// a drawer at the bottom shows at least this many rows of tiles in this part of the map, else the panel takes the
// whole screen; it is then as high as its tiles (the whole map at most)
export const DRAWER_MAX_HEIGHT_RATIO = 0.65;
export const BOTTOM_DRAWER_MIN_ROWS = 5;
// under this height (a phone on its side), a dialog over the page has no room either: the full-screen panel
export const MODAL_MIN_HEIGHT = 500;
// the distance of the dialog from the map and from the edges of the window
export const MODAL_MARGIN = 16;

export type LayerPanelForm = 'drawer-left' | 'drawer-bottom' | 'modal' | 'fullscreen';

export interface Size {
  width: number;
  height: number;
}

// the tiles in a length of the panel, its padding left out
const tilesIn = (length: number) =>
  Math.max(0, Math.floor((length - 2 * LAYER_PANEL_PADDING + LAYER_TILE_GAP) / LAYER_TILE_SLOT));

// the height of the sections of the panel (their heading, their rows of tiles) and of the room under them for the
// close button, estimated: the font sizes of the headings are those of LayerSwitcher's styles in C2cMap.vue
export const SECTION_HEADING = 30;
export const CLOSE_ROOM = 60;
// the title bar of the dialog
export const MODAL_TITLE = 46;
export const sectionsHeight = (sections: number[], columns: number) =>
  sections.reduce(
    (height, tiles) => height + SECTION_HEADING + Math.ceil(tiles / columns) * LAYER_TILE_SLOT - LAYER_TILE_GAP,
    CLOSE_ROOM
  );

// the columns of the panel: the preferred ones, more while its sections are higher than the room and the width allows,
// never more than the tiles of its largest section
export function columnsToFit(sections: number[], height: number, maxColumns: number, preferred = PREFERRED_COLUMNS) {
  const most = Math.min(maxColumns, Math.max(preferred, ...sections));
  let columns = Math.min(preferred, maxColumns);
  while (columns < most && sectionsHeight(sections, columns) > height) columns++;
  return Math.max(1, columns);
}

export interface LayerPanelLayout {
  form: LayerPanelForm;
  // the columns of the drawer on the left and of the dialog; the other forms fill their width
  columns?: number;
}

// sections: the tiles in each section of the panel
export function layerPanelLayout(map: Size, viewport: Size, sections: number[] = []): LayerPanelLayout {
  if (map.width >= map.height) {
    const columns = Math.min(PREFERRED_COLUMNS, tilesIn(map.width * DRAWER_MAX_WIDTH_RATIO));
    const rows = tilesIn(map.height);
    if (columns * rows >= DRAWER_MIN_TILES) {
      const widest = Math.max(columns, tilesIn(map.width * DRAWER_WIDENED_WIDTH_RATIO));
      return { form: 'drawer-left', columns: columnsToFit(sections, map.height, widest, columns) };
    }
  } else {
    const columns = tilesIn(map.width);
    const rows = tilesIn(map.height * DRAWER_MAX_HEIGHT_RATIO);
    if (rows >= BOTTOM_DRAWER_MIN_ROWS && columns * rows >= DRAWER_MIN_TILES) return { form: 'drawer-bottom' };
  }
  const phone = viewport.width < PHONE_BREAKPOINT || viewport.height < MODAL_MIN_HEIGHT;
  if (phone) return { form: 'fullscreen' };
  const room = viewport.height - 2 * MODAL_MARGIN - MODAL_TITLE;
  return { form: 'modal', columns: columnsToFit(sections, room, tilesIn(viewport.width - 2 * MODAL_MARGIN)) };
}

// the drawer is in the map; the dialog and the full-screen panel over the page
export const isDrawer = (form: LayerPanelForm) => form === 'drawer-left' || form === 'drawer-bottom';

// the width of the dialog: its columns, narrower on a narrow window
export const modalWidth = (columns: number, viewport: Size) =>
  Math.min(viewport.width - 2 * MODAL_MARGIN, columns * LAYER_TILE_SLOT - LAYER_TILE_GAP + 2 * LAYER_PANEL_PADDING);

// the left of the dialog, in the window: pushed on the right of the map so that the layers chosen are seen on it, as
// far as the window allows (never resized: against the right edge of the window, over the map when there is no room)
export function modalLeft(map: { right: number }, width: number, viewport: Size) {
  return Math.max(MODAL_MARGIN, Math.min(map.right + MODAL_MARGIN, viewport.width - width - MODAL_MARGIN));
}
