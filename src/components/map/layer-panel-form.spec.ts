import { describe, expect, it } from 'vitest';

import { columnsToFit, layerPanelLayout, modalLeft, modalWidth, sectionsHeight } from './layer-panel-form';

const desktop = { width: 1408, height: 900 };
const phone = { width: 390, height: 844 };

describe('layerPanelLayout', () => {
  it('opens a dialog over the small map of a document page on a large screen', () => {
    expect(layerPanelLayout({ width: 275, height: 275 }, desktop)).toEqual({ form: 'modal', columns: 4 });
  });

  it('opens the full-screen panel over the small map of a document page on a phone', () => {
    expect(layerPanelLayout({ width: 358, height: 275 }, phone)).toEqual({ form: 'fullscreen' });
    // a phone on its side: no room for a dialog either
    expect(layerPanelLayout({ width: 400, height: 200 }, { width: 844, height: 390 })).toEqual({ form: 'fullscreen' });
  });

  it('opens a drawer on the left of a big landscape map, 4 columns at most', () => {
    expect(layerPanelLayout({ width: 1344, height: 800 }, desktop)).toEqual({ form: 'drawer-left', columns: 4 });
    // half of the width holds 3 columns, 3 rows high: 9 tiles
    expect(layerPanelLayout({ width: 600, height: 300 }, desktop)).toEqual({ form: 'drawer-left', columns: 3 });
  });

  it('opens a drawer at the bottom of a portrait map that shows 5 rows of tiles', () => {
    expect(layerPanelLayout({ width: 768, height: 900 }, { width: 768, height: 1024 })).toEqual({
      form: 'drawer-bottom',
    });
  });

  it('opens the full-screen panel when a bottom drawer shows less than 5 rows', () => {
    expect(layerPanelLayout({ width: 390, height: 600 }, phone)).toEqual({ form: 'fullscreen' });
  });

  it('changes form at the thresholds', () => {
    // 2 columns x 4 rows = 8 tiles: the smallest drawer
    expect(layerPanelLayout({ width: 368, height: 356 }, desktop).form).toBe('drawer-left');
    expect(layerPanelLayout({ width: 366, height: 356 }, desktop).form).toBe('modal');
    expect(layerPanelLayout({ width: 368, height: 354 }, desktop).form).toBe('modal');
  });
});

describe('modalLeft', () => {
  it('pushes the dialog on the right of the map', () => {
    expect(modalWidth(4, desktop)).toBe(356);
    expect(modalLeft({ right: 500 }, 356, desktop)).toBe(516);
  });

  it('keeps it in the window, its width unchanged: over the map when there is no room on its right', () => {
    expect(modalLeft({ right: 1200 }, 356, desktop)).toBe(1408 - 356 - 16);
    expect(modalLeft({ right: -100 }, 356, desktop)).toBe(16);
    // narrower than the dialog: as wide as the window allows, from its left
    expect(modalWidth(4, { width: 300, height: 900 })).toBe(268);
    expect(modalLeft({ right: 200 }, 268, { width: 300, height: 900 })).toBe(16);
  });
});

// the sections of the panel: 14 base layers, 3 slopes, 2 overlays
const sections = [14, 3, 2];

describe('columnsToFit', () => {
  it('keeps 4 columns when the sections fit the height', () => {
    expect(sectionsHeight(sections, 4)).toBe(60 + 3 * 30 + (4 + 1 + 1) * 86 - 3 * 8);
    expect(columnsToFit(sections, 800, 10)).toBe(4);
  });

  it('widens rather than scrolls, as far as the width allows', () => {
    // 6 rows in 4 columns (642 px), 4 in 7 (470 px)
    expect(columnsToFit(sections, 480, 10)).toBe(7);
    expect(columnsToFit(sections, 480, 5)).toBe(5);
    // never wider than the largest section
    expect(columnsToFit(sections, 100, 20)).toBe(14);
  });

  it('is narrower than 4 columns when the width is', () => {
    expect(columnsToFit(sections, 100, 3)).toBe(3);
  });
});

describe('layerPanelLayout, widened', () => {
  it('widens the drawer on the left of a low map, up to 70 % of the map', () => {
    expect(layerPanelLayout({ width: 780, height: 330 }, { width: 844, height: 390 }, sections)).toEqual({
      form: 'drawer-left',
      columns: 6,
    });
    expect(layerPanelLayout({ width: 1344, height: 800 }, desktop, sections)).toEqual({
      form: 'drawer-left',
      columns: 4,
    });
  });

  it('widens the dialog in a low window', () => {
    expect(layerPanelLayout({ width: 275, height: 275 }, { width: 1408, height: 600 }, sections)).toEqual({
      form: 'modal',
      columns: 7,
    });
  });
});
