// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { Panorama } from './panorama';
import { levelFrame, project } from './panorama-camera';
import { DARK_PALETTE, LIGHT_PALETTE } from './panorama-draw';
import { shadePixels, terrainSheet } from './panorama-shade';

const RAD = Math.PI / 180;

// 360 columns: a slope up to 10° in the east half, up to 0° in the west one
function panorama(): Panorama {
  const columns = 360;
  const angles: number[] = [];
  for (let c = 0; c < columns; c++) angles.push(-30 * RAD, (c < 180 ? 10 : 0) * RAD);
  return {
    lon: 6,
    lat: 45,
    eye: 2000,
    columns,
    offsets: Uint32Array.from({ length: columns + 1 }, (_, c) => 2 * c),
    angles: Float32Array.from(angles),
    distances: Float32Array.from(angles, (_, k) => (k % 2 ? 5000 : 100)),
    crests: Uint8Array.from(angles, (_, k) => k % 2),
    skyline: Float32Array.from({ length: columns }, (_, c) => (c < 180 ? 10 : 0) * RAD),
    normals: new Int8Array(2 * angles.length),
  };
}

describe('the shaded terrain of the camera view', () => {
  it('lays the sky and the terrain on a sheet, in the colours of the theme', () => {
    for (const [theme, { sky }] of [
      ['light', LIGHT_PALETTE],
      ['dark', DARK_PALETTE],
    ] as const) {
      const sheet = terrainSheet(panorama(), theme);
      expect(sheet).toMatchObject({ lon: 6, lat: 45, theme, columns: 360, rows: 2400 });
      // 0.05° a row, from 60° down
      const at = (azimuth: number, angle: number) => sheet.greys[Math.floor((60 - angle) / 0.05) * 360 + azimuth];
      expect(at(90, 10.1)).toBe(sky);
      expect(at(90, 9.9)).not.toBe(sky);
      expect(at(270, 0.1)).toBe(sky);
      expect(at(270, -0.1)).not.toBe(sky);
      // under the feet
      expect(at(270, -59)).not.toBe(sky);
    }
  });

  it('draws it where the lines and the names are projected', () => {
    const sheet = terrainSheet(panorama(), 'light');
    const screen = { width: 100, height: 200, focal: 200 };
    const pixels = new Uint32Array(screen.width * screen.height);
    // from the east, across the south (the edge of the slope), and round the north
    for (const [azimuth, angle] of [
      [90, 5],
      [180, 0],
      [0, 20],
    ]) {
      const frame = levelFrame(azimuth * RAD, angle * RAD);
      shadePixels(sheet, frame, screen, pixels);
      const grey = (x: number, y: number) => pixels[Math.floor(y) * screen.width + Math.floor(x)] & 255;
      for (const east of [-8, 8]) {
        const direction = (azimuth + east + 360) % 360;
        const skyline = direction < 180 ? 10 : 0;
        const above = project(frame, screen, direction * RAD, (skyline + 1) * RAD)!;
        const below = project(frame, screen, direction * RAD, (skyline - 1) * RAD)!;
        expect(grey(...above)).toBe(LIGHT_PALETTE.sky);
        expect(grey(...below)).not.toBe(LIGHT_PALETTE.sky);
      }
    }
  });
});
