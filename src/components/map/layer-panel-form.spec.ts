import { describe, expect, it } from 'vitest';

import { layerPanelLayout, modalLeft, modalWidth } from './layer-panel-form';

const desktop = { width: 1408, height: 900 };
const phone = { width: 390, height: 844 };

describe('layerPanelLayout', () => {
  it('opens a dialog over the small map of a document page on a large screen', () => {
    expect(layerPanelLayout({ width: 275, height: 275 }, desktop)).toEqual({ form: 'modal' });
  });

  it('opens the full-screen panel over the small map of a document page on a phone', () => {
    expect(layerPanelLayout({ width: 358, height: 275 }, phone)).toEqual({ form: 'fullscreen' });
    // a phone on its side: no room for a dialog either
    expect(layerPanelLayout({ width: 400, height: 200 }, { width: 844, height: 390 })).toEqual({ form: 'fullscreen' });
  });

  it('opens a drawer on the left of a big landscape map, 5 columns at most', () => {
    expect(layerPanelLayout({ width: 1344, height: 800 }, desktop)).toEqual({ form: 'drawer-left', columns: 5 });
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
    expect(modalWidth(desktop)).toBe(528);
    expect(modalLeft({ right: 500 }, desktop)).toBe(516);
  });

  it('keeps it in the window, its width unchanged: over the map when there is no room on its right', () => {
    expect(modalLeft({ right: 1200 }, desktop)).toBe(1408 - 528 - 16);
    expect(modalLeft({ right: -100 }, desktop)).toBe(16);
    // narrower than the dialog: as wide as the window allows, from its left
    expect(modalWidth({ width: 400, height: 900 })).toBe(368);
    expect(modalLeft({ right: 300 }, { width: 400, height: 900 })).toBe(16);
  });
});
