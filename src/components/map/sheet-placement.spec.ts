// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { dockedSheetHeight, sheetPlacement } from './sheet-placement';

// a window of 1000px
describe('sheetPlacement', () => {
  it('takes the width of a map that is wide enough, centred on it', () => {
    expect(sheetPlacement(100, 400, 0, 1000)).toEqual({ left: 0, width: 400 });
  });

  it('is wider than a narrow map, centred on it', () => {
    expect(sheetPlacement(400, 200, 0, 1000)).toEqual({ left: -60, width: 320 });
  });

  it('shifts right where the map is at the left of the window', () => {
    // centred: -60 + 20 = -40 from the window; kept 8px from its side
    expect(sheetPlacement(20, 200, 0, 1000)).toEqual({ left: -12, width: 320 });
  });

  it('shifts left where the map is at the right of the window', () => {
    expect(sheetPlacement(780, 200, 0, 1000)).toEqual({ left: -108, width: 320 });
  });

  it('stays off the side menu at the left of the page', () => {
    // the page starts at 64px: the sheet at 72px
    expect(sheetPlacement(100, 150, 64, 1000)).toEqual({ left: -28, width: 320 });
  });

  it('does not go over 600px on a large map', () => {
    expect(sheetPlacement(0, 1000, 0, 1000)).toEqual({ left: 200, width: 600 });
  });

  it('fits a window narrower than the minimum', () => {
    expect(sheetPlacement(0, 300, 0, 300)).toEqual({ left: 8, width: 284 });
  });
});

describe('dockedSheetHeight', () => {
  it('takes the room under the map', () => {
    expect(dockedSheetHeight(300, 52, 713, 780)).toBe(413);
  });
  it('covers the bottom of the map when there is less than about half of the window', () => {
    expect(dockedSheetHeight(700, 52, 713, 780)).toBe(351);
  });
  it('keeps the height of a title and facts in a low window', () => {
    expect(dockedSheetHeight(390, 46, 390, 390)).toBe(220);
  });
  it('stays under the navigation bar of a very low window, its close button in sight', () => {
    expect(dockedSheetHeight(180, 46, 134, 200)).toBe(88);
  });
});
