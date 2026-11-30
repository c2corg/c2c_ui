// The drawing of the panorama (MapPanorama.vue): the terrain, pixel by pixel for the part in view, so that it follows
// a drag or a zoom at once; the paths of the sun and of the moon, and the names of the peaks, over it.

import { columnOf, type Panorama, type SeenPeak } from './panorama';
import type { PathSample } from './sun-position';

/** What is in view, in pixels of the canvas */
export type View = {
  width: number;
  height: number;
  /** The direction in the middle (radians from the north) */
  azimuth: number;
  /** The angle above the horizontal in the middle (radians) */
  angle: number;
  /** The zoom: pixels for a radian, the same across and up */
  scale: number;
};

/** The x of a direction, the nearest one to the middle (the panorama goes round) */
export function xOf(view: View, azimuth: number): number {
  let delta = (azimuth - view.azimuth) % (2 * Math.PI);
  if (delta > Math.PI) delta -= 2 * Math.PI;
  if (delta < -Math.PI) delta += 2 * Math.PI;
  return view.width / 2 + delta * view.scale;
}

export const yOf = (view: View, angle: number) => view.height / 2 - (angle - view.angle) * view.scale;

/** The grey levels of the panorama (0-255): the sky, the terrain near the point and far from it */
export type Palette = { sky: number; near: number; far: number };
// white, as the site; dark in the dark theme of the app
export const LIGHT_PALETTE: Palette = { sky: 255, near: 178, far: 228 };
export const DARK_PALETTE: Palette = { sky: 34, near: 52, far: 86 };
// the terrain, from near to far (the air between): lighter far
const shade = (palette: Palette, distance: number) =>
  Math.round(palette.near + (palette.far - palette.near) * Math.min(1, Math.max(0, Math.log10(distance / 100) / 3)));
// the crests of the ridges, fainter far
const crestAlpha = (distance: number) => Math.max(0.3, 1 - Math.log10(Math.max(distance, 300) / 300) / 3);
// two crests of neighbour columns are the same ridge when their distances are this close
const SAME_RIDGE = 0.12;

/** Draws the terrain in view into `image` (its size is that of the view): the sky, and the terrain shaded */
export function drawTerrain(panorama: Panorama, view: View, image: ImageData, palette: Palette = LIGHT_PALETTE) {
  const { width, height } = view;
  // a pixel in one write (RGBA in the order of the memory: little endian, as all the platforms of the site)
  const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, width * height);
  const grey = (value: number) => (255 << 24) | (value << 16) | (value << 8) | value;
  const sky = grey(palette.sky);
  const fill = (x: number, from: number, to: number, value: number) => {
    for (let i = Math.max(0, from) * width + x, end = Math.min(height, to) * width; i < end; i += width)
      pixels[i] = value;
  };
  for (let x = 0; x < width; x++) {
    // between the middles of two columns: the skyline from both, so that it does not go by steps when zoomed in
    const position = ((view.azimuth + (x + 0.5 - width / 2) / view.scale) / (2 * Math.PI)) * panorama.columns - 0.5;
    const t = position - Math.floor(position);
    const c = columnOf(panorama, ((Math.round(position) + 0.5) / panorama.columns) * 2 * Math.PI);
    const c0 = columnOf(panorama, ((Math.floor(position) + 0.5) / panorama.columns) * 2 * Math.PI);
    const c1 = (c0 + 1) % panorama.columns;
    const skyline = panorama.skyline[c0] * (1 - t) + panorama.skyline[c1] * t;
    const top = Math.max(0, Math.min(height, Math.ceil(yOf(view, skyline))));
    fill(x, 0, top, sky);
    // the terrain of the nearest column, from the bottom: each point seen fills up to it from the one before
    const [from, to] = [panorama.offsets[c], panorama.offsets[c + 1]];
    let below = height;
    for (let k = from; k < to && below > top; k++) {
      const y = Math.max(top, Math.ceil(yOf(view, panorama.angles[k])));
      if (y >= below) continue;
      fill(x, y, below, grey(shade(palette, panorama.distances[k])));
      below = y;
    }
    // up to the skyline drawn
    if (below > top && to > from) fill(x, top, below, grey(shade(palette, panorama.distances[to - 1])));
  }
}

/** A piece of a ridge line, from one column to the next, and how white it is */
export type CrestSegment = { x1: number; y1: number; x2: number; y2: number; alpha: number };

/** The ridge lines in view: each crest joined to the crest of the same ridge in the next column */
export function crestSegments(panorama: Panorama, view: View): CrestSegment[] {
  const segments: CrestSegment[] = [];
  const columnWidth = ((2 * Math.PI) / panorama.columns) * view.scale;
  const first = Math.floor(((view.azimuth - view.width / 2 / view.scale) / (2 * Math.PI)) * panorama.columns - 1);
  const last = Math.ceil(((view.azimuth + view.width / 2 / view.scale) / (2 * Math.PI)) * panorama.columns + 1);
  for (let n = first; n < last; n++) {
    const c = ((n % panorama.columns) + panorama.columns) % panorama.columns;
    const next = (c + 1) % panorama.columns;
    const x = view.width / 2 + ((n + 0.5) / panorama.columns) * 2 * Math.PI * view.scale - view.azimuth * view.scale;
    for (let k = panorama.offsets[c]; k < panorama.offsets[c + 1]; k++) {
      if (!panorama.crests[k]) continue;
      const distance = panorama.distances[k];
      const y = yOf(view, panorama.angles[k]);
      let match = -1;
      for (let j = panorama.offsets[next]; j < panorama.offsets[next + 1]; j++)
        if (panorama.crests[j] && Math.abs(panorama.distances[j] / distance - 1) < SAME_RIDGE) match = j;
      const y2 = match >= 0 ? yOf(view, panorama.angles[match]) : y;
      segments.push({
        x1: x,
        y1: y,
        x2: x + (match >= 0 ? columnWidth : columnWidth / 2),
        y2,
        alpha: crestAlpha(distance),
      });
    }
  }
  return segments;
}

/** A time the sun or the moon comes out of the terrain (up) or goes behind it */
export type SkyEdge = { date: Date; up: boolean; azimuth: number; altitude: number };

/**
 * The times the body of `path` (positions every few minutes) comes out of the terrain of the panorama or goes behind
 * it, and the spans it is seen (above the terrain)
 */
export function skyEdges(panorama: Panorama, path: PathSample[]) {
  const margin = (sample: PathSample) => sample.altitude - panorama.skyline[columnOf(panorama, sample.azimuth)];
  const edges: SkyEdge[] = [];
  const spans: { start: Date; end: Date }[] = [];
  let start: Date | null = path.length && margin(path[0]) > 0 ? path[0].date : null;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const [ma, mb] = [margin(a), margin(b)];
    if (ma > 0 === mb > 0) continue;
    const t = ma / (ma - mb);
    const date = new Date(a.date.getTime() + t * (b.date.getTime() - a.date.getTime()));
    const azimuth = a.azimuth + t * angleBetween(a.azimuth, b.azimuth);
    const altitude = a.altitude + t * (b.altitude - a.altitude);
    const up = mb > 0;
    edges.push({ date, up, azimuth, altitude });
    if (up) start = date;
    else if (start) {
      spans.push({ start, end: date });
      start = null;
    }
  }
  if (start && path.length) spans.push({ start, end: path[path.length - 1].date });
  return { edges, spans };
}

// the signed difference of two azimuths, the short way round
function angleBetween(a: number, b: number): number {
  let delta = (b - a) % (2 * Math.PI);
  if (delta > Math.PI) delta -= 2 * Math.PI;
  if (delta < -Math.PI) delta += 2 * Math.PI;
  return delta;
}

/** A name placed in the view: the peak at (x, y) */
export type PlacedPeak = SeenPeak & { x: number; y: number };

/**
 * The peaks named in the view: the summits first, then the passes, the highest first, none closer than `gap` pixels
 * across to a name already placed
 */
export function placePeaks(seen: SeenPeak[], view: View, gap: number): PlacedPeak[] {
  const ordered = [...seen].sort(
    (a, b) => Number(a.type !== 'summit') - Number(b.type !== 'summit') || (b.elevation ?? 0) - (a.elevation ?? 0)
  );
  const placed: PlacedPeak[] = [];
  for (const peak of ordered) {
    const x = xOf(view, peak.azimuth);
    const y = yOf(view, peak.angle);
    if (x < 0 || x > view.width || y < 0 || y > view.height) continue;
    if (placed.some((other) => Math.abs(other.x - x) < gap)) continue;
    placed.push({ ...peak, x, y });
  }
  return placed.sort((a, b) => a.x - b.x);
}

/** A name drawn: its summit at (x, peakY), its line from there up to `top`, its text `width` long from `gap` above */
export type DrawnLabel = { id: number; x: number; top: number; peakY: number; width: number };

/**
 * Whether (x, y) is on a name or on its line, within `margin` pixels: the text goes up to the right at `slant` (radians
 * above the horizontal), its letters `height` above its baseline
 */
export function labelHit(
  label: DrawnLabel,
  x: number,
  y: number,
  { slant, gap, height, margin }: { slant: number; gap: number; height: number; margin: number }
): boolean {
  // the line
  if (Math.abs(x - label.x) <= margin && y >= label.top - gap && y <= label.peakY) return true;
  // the text: the point in the frame of its baseline (u along it, v across it, negative above)
  const [dx, dy] = [x - label.x, y - (label.top - gap)];
  const u = dx * Math.cos(slant) - dy * Math.sin(slant);
  const v = dx * Math.sin(slant) + dy * Math.cos(slant);
  return u >= -margin && u <= label.width + margin && v >= -height - margin && v <= margin;
}
