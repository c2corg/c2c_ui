// @vitest-environment node
// Slalom gates in the ski game: the steering is in slope pixels, so the gates must be too, whatever the screen width
import { describe, expect, it } from 'vitest';

import { slalomGateCentre } from './game';

const noJitter = () => 0.5;

describe('slalomGateCentre', () => {
  it('puts the gates as far apart on a wide screen as on a phone', () => {
    for (const viewWidth of [90, 103, 118, 320, 458]) {
      const left = slalomGateCentre(viewWidth, -1, noJitter);
      const right = slalomGateCentre(viewWidth, 1, noJitter);
      expect(right - left).toBe(35);
      expect((left + right) / 2).toBe(viewWidth / 2);
    }
  });

  it('moves a gate by at most 4 slope pixels at random', () => {
    expect(slalomGateCentre(103, 1, () => 0)).toBe(51.5 + 17.5 - 4);
    expect(slalomGateCentre(103, 1, () => 1)).toBe(51.5 + 17.5 + 4);
  });
});
