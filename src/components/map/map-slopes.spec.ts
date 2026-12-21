import { describe, expect, it } from 'vitest';

import { ESLOPE_PALETTE, paletteTable, slopeLegendGradient, slopeLegendPercent } from './map-slopes';

describe('expert slopes', () => {
  it('colours each degree by the eSlope steps, transparent under 20°', () => {
    const table = paletteTable();
    const color = (degree: number) => Array.from(table.slice(degree * 4, degree * 4 + 4));
    expect(color(0)).toEqual([0, 0, 0, 0]);
    expect(color(19)).toEqual([0, 0, 0, 0]);
    expect(color(20)).toEqual([0xc0, 0xff, 0xff, 255]);
    expect(color(30)).toEqual([0x00, 0xd3, 0xdb, 255]);
    expect(color(31)).toEqual([0xff, 0xfa, 0x32, 255]);
    expect(color(45)).toEqual([0xe9, 0x58, 0xff, 255]);
    expect(color(90)).toEqual([0xaa, 0xaa, 0xaa, 255]);
  });

  it('draws the legend as the palette, from 20° to 70°', () => {
    const gradient = slopeLegendGradient();
    expect(gradient).toContain('#c0ffff 0% 8%');
    expect(gradient).toContain(`${ESLOPE_PALETTE.at(-1)![1]} 90% 100%`);
    expect(slopeLegendPercent(45)).toBe(50);
  });
});
