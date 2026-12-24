// The drawing of the panorama (MapPanorama.vue): the terrain, pixel by pixel for the part in view, so that it follows
// a drag or a zoom at once; the paths of the sun and of the moon, and the names of the peaks, over it.

import { columnOf, type Panorama, type SeenPeak, type Skyline, skylineOf } from './panorama';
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

/**
 * The grey levels of the panorama (0-255): the sky, the terrain near the point and far from it; and its slopes, from
 * away from the light to facing it: `relief` grey levels apart, the slopes `pivot` of the way to facing it at the grey
 * of their distance (darker in a light theme, lighter in a dark one)
 */
export type Palette = { sky: number; near: number; far: number; relief: number; pivot: number };
// white, as the site; dark in the dark theme of the app
export const LIGHT_PALETTE: Palette = { sky: 255, near: 178, far: 228, relief: 100, pivot: 0.7 };
export const DARK_PALETTE: Palette = { sky: 34, near: 52, far: 86, relief: 90, pivot: 0.3 };
// the terrain, from near to far (the air between): lighter far
const shade = (palette: Palette, distance: number) =>
  Math.round(palette.near + (palette.far - palette.near) * Math.min(1, Math.max(0, Math.log10(distance / 100) / 3)));
// the crests of the ridges, fainter far
export const crestAlpha = (distance: number) => Math.max(0.3, 1 - Math.log10(Math.max(distance, 300) / 300) / 3);
// two crests of neighbour columns are the same ridge when their distances are this close
const SAME_RIDGE = 0.12;

/** Where the light comes from: towards the east, the north and up (a unit vector) */
export type Light = [number, number, number];
/** The light of a body at `azimuth` and `altitude` (radians) */
export const lightFrom = (azimuth: number, altitude: number): Light => [
  Math.sin(azimuth) * Math.cos(altitude),
  Math.cos(azimuth) * Math.cos(altitude),
  Math.sin(altitude),
];

/**
 * The light of a direction of the panorama: from its left and a little behind the eye, as the light of the shading of a
 * map comes from its top left; the slopes then show the most relief wherever the view turns
 */
export const RELIEF = 'relief';
const RELIEF_AZIMUTH = -120 * (Math.PI / 180);
const RELIEF_ALTITUDE = 35 * (Math.PI / 180);

/**
 * The grey of each point seen of the panorama: lighter far (the air between), and, with a light, darker on the slopes
 * away from it: from a body (the sun), or the relief one of each direction. Once for a light: the drawing of a frame
 * only reads it
 */
export function terrainGreys(
  panorama: Panorama,
  palette: Palette = LIGHT_PALETTE,
  light?: Light | typeof RELIEF
): Uint8Array {
  const { distances, normals, offsets, columns } = panorama;
  const greys = new Uint8Array(distances.length);
  let [lx, ly, lz] = light && light !== RELIEF ? light : [0, 0, 1];
  for (let c = 0; c < columns; c++) {
    if (light === RELIEF)
      [lx, ly, lz] = lightFrom(((c + 0.5) / columns) * 2 * Math.PI + RELIEF_AZIMUTH, RELIEF_ALTITUDE);
    for (let k = offsets[c]; k < offsets[c + 1]; k++) {
      const distance = distances[k];
      const base = shade(palette, distance);
      if (!light) {
        greys[k] = base;
        continue;
      }
      const [east, north] = [normals[2 * k] / 127, normals[2 * k + 1] / 127];
      const up = Math.sqrt(Math.max(0, 1 - east * east - north * north));
      const facing = Math.max(0, east * lx + north * ly + up * lz);
      const haze = Math.min(1, Math.max(0, Math.log10(distance / 100) / 3));
      // less relief far, in the haze
      const relief = palette.relief * (facing - palette.pivot) * (1 - 0.7 * haze);
      greys[k] = Math.max(0, Math.min(255, Math.round(base + relief)));
    }
  }
  return greys;
}

/**
 * The greys of the column `c` of a panorama into `rows`, row by row from the top (a direction on the row `rowOf` its
 * angle above the horizontal): between two points seen, between their greys, but not across a crest (the terrain behind
 * it is further). Above its last point, the grey of that point
 */
export function columnGreys(
  { offsets, angles, crests }: Panorama,
  greys: Uint8Array,
  c: number,
  rowOf: (angle: number) => number,
  rows: Float32Array
) {
  const [from, to] = [offsets[c], offsets[c + 1]];
  let below = rows.length;
  let [lowY, lowGrey] = [Infinity, greys[from]];
  for (let k = from; k < to && below > 0; k++) {
    const y = rowOf(angles[k]);
    const value = greys[k];
    const row = Math.max(0, Math.ceil(y));
    // from this point down to the one before: between their greys, but across a crest
    const graded = k > from && !crests[k - 1] && lowY - y > 1e-6;
    for (let r = row; r < below; r++) rows[r] = graded ? value + ((lowGrey - value) * (r - y)) / (lowY - y) : value;
    below = Math.min(below, row);
    [lowY, lowGrey] = [y, value];
  }
  rows.fill(lowGrey, 0, below);
}

/**
 * Draws the terrain in view into `image` (its size is that of the view): the sky, and the terrain in `greys`. Smooth:
 * each pixel between the two columns on each side of it, and in a column, between the two points seen on each side (not
 * across a crest: the terrain behind it is further), so that neither the columns nor the steps along them show
 */
export function drawTerrain(
  panorama: Panorama,
  view: View,
  image: ImageData,
  palette: Palette = LIGHT_PALETTE,
  greys: Uint8Array = terrainGreys(panorama, palette)
) {
  const { width, height } = view;
  const { offsets } = panorama;
  // a pixel in one write (RGBA in the order of the memory: little endian, as all the platforms of the site)
  const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, width * height);
  const grey = (value: number) => (255 << 24) | (value << 16) | (value << 8) | value;
  const sky = grey(palette.sky);
  // the greys of a column, row by row, up to the top of the view (its last point above its skyline); the two last ones
  // kept, a column being a few pixels wide
  const rows = [new Float32Array(height), new Float32Array(height)];
  const rowsOf = [-1, -1];
  const rowOf = (angle: number) => yOf(view, angle);
  let next = 0;
  const columnRows = (c: number): Float32Array => {
    const found = rowsOf.indexOf(c);
    if (found >= 0) return rows[found];
    const buffer = rows[next];
    rowsOf[next] = c;
    next = 1 - next;
    if (offsets[c] === offsets[c + 1]) buffer.fill(palette.sky);
    else columnGreys(panorama, greys, c, rowOf, buffer);
    return buffer;
  };
  for (let x = 0; x < width; x++) {
    // between the middles of two columns
    const position = ((view.azimuth + (x + 0.5 - width / 2) / view.scale) / (2 * Math.PI)) * panorama.columns - 0.5;
    const t = position - Math.floor(position);
    const c0 = columnOf(panorama, ((Math.floor(position) + 0.5) / panorama.columns) * 2 * Math.PI);
    const c1 = (c0 + 1) % panorama.columns;
    const skyline = panorama.skyline[c0] * (1 - t) + panorama.skyline[c1] * t;
    const top = Math.max(0, Math.min(height, Math.ceil(yOf(view, skyline))));
    for (let i = x, end = top * width; i < end; i += width) pixels[i] = sky;
    const [a, b] = [columnRows(c0), columnRows(c1)];
    for (let r = top, i = top * width + x; r < height; r++, i += width)
      pixels[i] = grey(Math.round(a[r] * (1 - t) + b[r] * t));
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

/**
 * The ridge lines of a panorama, its crests only (the camera view, which draws them at each move of the device): the
 * crests of the column c (not those under the feet, nor the bumps of a plain) from offsets[c] to offsets[c + 1], nearer
 * ones first, their angle above the horizontal (radians) and their distance (m), and the crest of the same ridge in the
 * next column (-1: none), as crestSegments joins them
 */
export type RidgeLines = { offsets: Uint32Array; angles: Float32Array; distances: Float32Array; next: Int32Array };

// closer than this (m), the crests are the ground under the feet, not ridges
const RIDGE_NEAR = 200;
// a ridge across fewer columns than this (a degree) is a bump of a plain, not a ridge
const RIDGE_COLUMNS = 10;

export function ridgeLines(panorama: Panorama): RidgeLines {
  const { columns } = panorama;
  // the crests, and the crest of the same ridge in the next column, among the points seen
  const crest = (k: number) => !!panorama.crests[k] && panorama.distances[k] >= RIDGE_NEAR;
  const following = new Int32Array(panorama.angles.length).fill(-1);
  for (let c = 0; c < columns; c++) {
    const next = (c + 1) % columns;
    for (let k = panorama.offsets[c]; k < panorama.offsets[c + 1]; k++) {
      if (!crest(k)) continue;
      for (let j = panorama.offsets[next]; j < panorama.offsets[next + 1]; j++)
        if (crest(j) && Math.abs(panorama.distances[j] / panorama.distances[k] - 1) < SAME_RIDGE) following[k] = j;
    }
  }
  // how many columns each ridge goes across, round the turn (a ridge across the north is one ridge): walked from where
  // it starts (no crest of the same ridge before it), once round at most; a ridge all round has no start
  const count = panorama.angles.length;
  const joined = new Uint8Array(count);
  for (let k = 0; k < count; k++) if (following[k] >= 0) joined[following[k]] = 1;
  const span = new Uint32Array(count);
  const walk = (start: number) => {
    let length = 0;
    for (let k = start; k >= 0 && length < columns; k = following[k]) length++;
    for (let k = start, n = 0; k >= 0 && n < length; k = following[k], n++) span[k] = Math.max(span[k], length);
  };
  for (let k = 0; k < count; k++) if (crest(k) && !joined[k]) walk(k);
  for (let k = 0; k < count; k++) if (crest(k) && !span[k]) walk(k);
  // the crests of the ridges kept, and their links among them
  const crestIndex = new Int32Array(panorama.angles.length).fill(-1);
  const offsets = new Uint32Array(columns + 1);
  const angles: number[] = [];
  const distances: number[] = [];
  for (let c = 0; c < columns; c++) {
    offsets[c] = angles.length;
    for (let k = panorama.offsets[c]; k < panorama.offsets[c + 1]; k++) {
      if (!crest(k) || span[k] < RIDGE_COLUMNS) continue;
      crestIndex[k] = angles.length;
      angles.push(panorama.angles[k]);
      distances.push(panorama.distances[k]);
    }
  }
  offsets[columns] = angles.length;
  const next = new Int32Array(angles.length).fill(-1);
  for (let k = 0; k < panorama.angles.length; k++)
    if (crestIndex[k] >= 0 && following[k] >= 0) next[crestIndex[k]] = crestIndex[following[k]];
  return { offsets, angles: Float32Array.from(angles), distances: Float32Array.from(distances), next };
}

/** The names of the directions every 45°, from the north */
export const COMPASS_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** The name of the direction of an azimuth (degrees): N, NE... */
export const compassName = (degrees: number) => COMPASS_NAMES[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];

/** What the camera view draws of a panorama: its skyline, and its ridge lines */
export type CameraTerrain = Skyline & { ridges: RidgeLines };

export const cameraTerrainOf = (panorama: Panorama): CameraTerrain => ({
  ...skylineOf(panorama),
  ridges: ridgeLines(panorama),
});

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
 * across to a name already placed. The one of `chosen` before all: it stays when its neighbours come closer
 */
export function placePeaks(seen: SeenPeak[], view: View, gap: number, chosen?: number): PlacedPeak[] {
  const ordered = [...seen].sort(
    (a, b) =>
      Number(b.id === chosen) - Number(a.id === chosen) ||
      Number(a.type !== 'summit') - Number(b.type !== 'summit') ||
      (b.elevation ?? 0) - (a.elevation ?? 0)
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

/** A name drawn: its line up to (x, top), its text `width` long from `gap` above */
export type DrawnLabel = { id: number; x: number; top: number; width: number };

/**
 * Whether (x, y) is on the text of a name (not its line), within `margin` pixels: the text goes up to the right at
 * `slant` (radians above the horizontal), its letters `height` above its baseline
 */
export function labelHit(
  label: DrawnLabel,
  x: number,
  y: number,
  { slant, gap, height, margin }: { slant: number; gap: number; height: number; margin: number }
): boolean {
  // the point in the frame of its baseline (u along it, v across it, negative above)
  const [dx, dy] = [x - label.x, y - (label.top - gap)];
  const u = dx * Math.cos(slant) - dy * Math.sin(slant);
  const v = dx * Math.sin(slant) + dy * Math.cos(slant);
  return u >= -margin && u <= label.width + margin && v >= -height - margin && v <= margin;
}

/**
 * The moon at (x, y) as it is seen: the part `lit` (0 to 1) in the colour `lit`, on its side `towardsSun` (radians, 0
 * to the right, π/2 up), the rest in the colour `dark`; its edge of the colour `lit`, dotted on its dark side, with a
 * halo
 */
export function drawMoonPhase(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  { lit, towardsSun }: { lit: number; towardsSun: number },
  colors: { lit: string; dark: string; halo: string }
) {
  const disc = () => {
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
  };
  context.save();
  context.translate(x, y);
  // the sun to the right (the canvas goes down where the sky goes up)
  context.rotate(-towardsSun);
  disc();
  context.fillStyle = colors.dark;
  context.fill();
  context.lineWidth = radius * 0.4;
  context.strokeStyle = colors.halo;
  context.stroke();
  // the half towards the sun, then the terminator back: on the side of the sun for a crescent, beyond the middle for
  // a gibbous moon
  context.beginPath();
  context.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
  const terminator = radius * Math.abs(1 - 2 * lit);
  if (lit < 0.5) context.ellipse(0, 0, terminator, radius, 0, Math.PI / 2, -Math.PI / 2, true);
  else context.ellipse(0, 0, terminator, radius, 0, Math.PI / 2, (3 * Math.PI) / 2);
  context.fillStyle = colors.lit;
  context.fill();
  // its edge: drawn where it is lit (the half towards the sun, all of it when full), dotted where it is dark
  context.strokeStyle = colors.lit;
  // round dots: dashes of almost no length, with round ends
  const edge = (from: number, to: number, dotted: boolean) => {
    context.setLineDash(dotted ? [radius * 0.001, radius * 0.25] : []);
    context.lineWidth = radius * (dotted ? 0.1 : 0.15);
    context.lineCap = dotted ? 'round' : 'butt';
    context.beginPath();
    context.arc(0, 0, radius, from, to);
    context.stroke();
  };
  const [full, empty] = [lit >= 0.98, lit <= 0.02];
  edge(-Math.PI / 2, Math.PI / 2, empty);
  edge(Math.PI / 2, (3 * Math.PI) / 2, !full);
  context.setLineDash([]);
  context.restore();
}
