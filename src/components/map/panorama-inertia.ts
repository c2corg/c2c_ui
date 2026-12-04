// The momentum of a drag of the panorama (MapPanorama.vue): released while moving, the view goes on a little, slower
// and slower, instead of stopping at once

/** Where the pointer was (CSS pixels), and when (ms) */
export type DragSample = { t: number; x: number; y: number };

/** A speed, in CSS pixels per ms */
export type Velocity = { vx: number; vy: number };

// the speed of the last moves, those of this long before the release (ms): a drag held still before it has none
export const VELOCITY_WINDOW = 100;
// the speed slows down by e (2.7 times) every so many ms: the view goes on by the speed times this
export const INERTIA_TIME = 250;
// a faster flick goes no faster (px/ms), slower than this it is not worth going on (px/ms)
export const MAX_SPEED = 4;
export const MIN_SPEED = 0.02;

/** The samples of the last VELOCITY_WINDOW, the one before them kept too (the start of the first move in it) */
export function keepRecent(samples: DragSample[], now: number): DragSample[] {
  const first = samples.findIndex((sample) => now - sample.t <= VELOCITY_WINDOW);
  if (first < 0) return samples.slice(-1);
  return samples.slice(Math.max(0, first - 1));
}

/** The speed of a drag released at `now`: none when held still or too slow, at most MAX_SPEED */
export function releaseVelocity(samples: DragSample[], now: number): Velocity {
  const none = { vx: 0, vy: 0 };
  const last = samples.at(-1);
  if (!last || now - last.t > VELOCITY_WINDOW / 2) return none;
  // from where the pointer was at the start of the window: between the sample before it and the next one
  const start = now - VELOCITY_WINDOW;
  const next = samples.findIndex((sample) => sample.t >= start);
  const before = samples[next - 1];
  let first = samples[next] ?? last;
  if (before && first.t > before.t) {
    const k = Math.max(0, (start - before.t) / (first.t - before.t));
    first = {
      t: before.t + k * (first.t - before.t),
      x: before.x + k * (first.x - before.x),
      y: before.y + k * (first.y - before.y),
    };
  }
  const dt = last.t - first.t;
  if (dt <= 0) return none;
  let [vx, vy] = [(last.x - first.x) / dt, (last.y - first.y) / dt];
  const speed = Math.hypot(vx, vy);
  if (speed < MIN_SPEED) return none;
  if (speed > MAX_SPEED) [vx, vy] = [(vx * MAX_SPEED) / speed, (vy * MAX_SPEED) / speed];
  return { vx, vy };
}

/** The move (CSS pixels) of `dt` ms at that speed, slowing down, and the speed after it: null once too slow */
export function inertiaStep(velocity: Velocity, dt: number): { dx: number; dy: number; velocity: Velocity | null } {
  // the integral of v·e^(-t/T) over dt
  const decay = Math.exp(-dt / INERTIA_TIME);
  const travel = INERTIA_TIME * (1 - decay);
  const next = { vx: velocity.vx * decay, vy: velocity.vy * decay };
  return {
    dx: velocity.vx * travel,
    dy: velocity.vy * travel,
    velocity: Math.hypot(next.vx, next.vy) < MIN_SPEED ? null : next,
  };
}
