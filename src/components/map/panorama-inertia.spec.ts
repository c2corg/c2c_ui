// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  INERTIA_TIME,
  inertiaStep,
  keepRecent,
  MAX_SPEED,
  releaseVelocity,
  VELOCITY_WINDOW,
  type DragSample,
} from './panorama-inertia';

// a drag to the right at `speed` px/ms, a sample every 16 ms, up to `end`
const drag = (speed: number, end: number, from = 0): DragSample[] => {
  const samples: DragSample[] = [];
  for (let t = from; t <= end; t += 16) samples.push({ t, x: speed * t, y: 0 });
  return samples;
};

describe('panorama inertia', () => {
  it('keeps the moves of the last window, and the one before them', () => {
    const kept = keepRecent(drag(1, 480), 480);
    expect(kept[0].t).toBeLessThan(480 - VELOCITY_WINDOW);
    expect(kept[1].t).toBeGreaterThanOrEqual(480 - VELOCITY_WINDOW);
    expect(kept.at(-1)!.t).toBe(480);
    expect(keepRecent(drag(1, 32), 1000)).toHaveLength(1);
  });

  it('measures the speed of the last moves', () => {
    const velocity = releaseVelocity(drag(1.5, 480), 490);
    expect(velocity.vx).toBeCloseTo(1.5);
    expect(velocity.vy).toBe(0);
  });

  it('measures the speed of moves far apart, from the start of the window', () => {
    const samples = [
      { t: 0, x: 0, y: 0 },
      { t: 80, x: 80, y: 40 },
    ];
    expect(releaseVelocity(samples, 120)).toEqual({ vx: 1, vy: 0.5 });
  });

  it('has no speed when held still before the release, or not moved', () => {
    expect(releaseVelocity(drag(1.5, 480), 480 + VELOCITY_WINDOW)).toEqual({ vx: 0, vy: 0 });
    expect(releaseVelocity([{ t: 0, x: 10, y: 10 }], 5)).toEqual({ vx: 0, vy: 0 });
    expect(releaseVelocity([], 5)).toEqual({ vx: 0, vy: 0 });
  });

  it('limits the speed of a flick', () => {
    const { vx, vy } = releaseVelocity(drag(20, 160), 160);
    expect(Math.hypot(vx, vy)).toBeCloseTo(MAX_SPEED);
  });

  it('slows down, and goes on by the speed times the inertia time in all', () => {
    let velocity: ReturnType<typeof inertiaStep>['velocity'] = { vx: 2, vy: -1 };
    let [x, y, steps] = [0, 0, 0];
    while (velocity) {
      const step = inertiaStep(velocity, 16);
      expect(Math.abs(step.dx)).toBeLessThanOrEqual(Math.abs(velocity.vx) * 16);
      [x, y, steps] = [x + step.dx, y + step.dy, steps + 1];
      velocity = step.velocity;
    }
    expect(x).toBeGreaterThan(2 * INERTIA_TIME * 0.95);
    expect(x).toBeLessThan(2 * INERTIA_TIME);
    expect(y).toBeCloseTo(-x / 2);
    // about a second
    expect(steps * 16).toBeLessThan(1500);
  });

  it('moves the same in a few long frames or many short ones', () => {
    const long = inertiaStep({ vx: 1, vy: 0 }, 64);
    let [velocity, x] = [{ vx: 1, vy: 0 }, 0];
    for (let i = 0; i < 4; i++) {
      const step = inertiaStep(velocity, 16);
      x += step.dx;
      velocity = step.velocity!;
    }
    expect(x).toBeCloseTo(long.dx);
  });
});
