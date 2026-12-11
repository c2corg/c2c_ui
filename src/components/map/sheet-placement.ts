// The sheet below a low map (the box of a document page, often in a narrow column) is not bound to the width of the map:
// as wide as it needs to be, centred on the map as far as the window allows.

// in px: what the sheet needs to be readable, what it is worth on a large map, the room kept at the sides of the window
export const SHEET_MIN_WIDTH = 320;
export const SHEET_MAX_WIDTH = 600;
const WINDOW_MARGIN = 8;

/**
 * The sheet's `left` (from the left of the map) and width, in px. The window is where the page is seen: from
 * `windowLeft` (the side menu is over what is at its left) to `windowRight`.
 */
export function sheetPlacement(mapLeft: number, mapWidth: number, windowLeft: number, windowRight: number) {
  const min = windowLeft + WINDOW_MARGIN;
  const max = windowRight - WINDOW_MARGIN;
  const width = Math.min(Math.max(0, max - min), SHEET_MAX_WIDTH, Math.max(mapWidth, SHEET_MIN_WIDTH));
  const centred = mapLeft + (mapWidth - width) / 2;
  const left = Math.min(Math.max(centred, min), max - width);
  return { left: Math.round(left - mapLeft), width: Math.round(width) };
}
