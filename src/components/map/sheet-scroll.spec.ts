import { describe, expect, it } from 'vitest';

import { sheetScrollDelta } from './sheet-scroll';

// a window of 800px under a navigation of 52px
describe('sheetScrollDelta', () => {
  it('does not scroll when the sheet shows whole', () => {
    expect(sheetScrollDelta(700, 300, 800, 52)).toBe(0);
  });

  it('scrolls to the whole sheet, with some room under it', () => {
    expect(sheetScrollDelta(900, 400, 800, 52)).toBe(112);
  });

  it('stops where the map reaches the navigation, even if the sheet is not whole', () => {
    expect(sheetScrollDelta(1500, 300, 800, 52)).toBe(248);
  });

  it('does not scroll up when the map is already under the navigation', () => {
    expect(sheetScrollDelta(1500, 20, 800, 52)).toBe(0);
  });
});
