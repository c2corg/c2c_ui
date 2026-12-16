// The coordinates of a point in the formats a user may read on a map or a GPS: decimal degrees, degrees minutes
// seconds, degrees and decimal minutes, UTM, and the Swiss LV95 grid. The document stores longitude and latitude (WGS84)
// only: the other formats are shown and typed, converted on the fly.

export type CoordinateFormat = 'decimal' | 'dms' | 'dm' | 'utm' | 'lv95';
export type Axis = 'lon' | 'lat';

// --- angles ---

// N/S and E/W in every language, as the orientations everywhere on the site
const HEMISPHERES: Record<Axis, [positive: string, negative: string]> = { lon: ['E', 'W'], lat: ['N', 'S'] };

export const hemispheresOf = (axis: Axis): [string, string] => HEMISPHERES[axis];

export interface AngleParts {
  degrees: number;
  minutes: number;
  // only with seconds: to the tenth (about 3 m); else the minutes have 3 decimals (about 2 m)
  seconds?: number;
  hemisphere: string;
}

/** An angle in whole degrees, minutes and seconds (to 0.1"), or whole degrees and decimal minutes (to 0.001') */
export function splitAngle(value: number, axis: Axis, withSeconds: boolean): AngleParts {
  const [positive, negative] = HEMISPHERES[axis];
  const hemisphere = value < 0 ? negative : positive;
  const abs = Math.abs(value);
  let degrees = Math.floor(abs);
  if (withSeconds) {
    let minutes = Math.floor((abs - degrees) * 60);
    let seconds = Math.round(((abs - degrees) * 60 - minutes) * 600) / 10;
    // 59.96" rounds to 60.0": carried to the minutes, and to the degrees
    if (seconds >= 60) {
      seconds = 0;
      minutes += 1;
    }
    if (minutes >= 60) {
      minutes = 0;
      degrees += 1;
    }
    return { degrees, minutes, seconds, hemisphere };
  }
  let minutes = Math.round((abs - degrees) * 60000) / 1000;
  if (minutes >= 60) {
    minutes = 0;
    degrees += 1;
  }
  return { degrees, minutes, hemisphere };
}

/**
 * A whole angle written in one piece, as pasted from elsewhere: 45°10'58"N, 45 10 58 N, N 45°10.967', -45.18. Null when
 * it cannot be read. "O" is refused: west in French (ouest), but east in German (Ost)
 */
export function parseAngle(text: string, axis: Axis): number | null {
  let cleaned = text.trim().replace(/,/g, '.');
  const minus = cleaned.startsWith('-');
  if (minus) cleaned = cleaned.slice(1);
  // the hemisphere before or after the whole angle, not between its parts (4N5); a letter elsewhere is not read below
  const [, before, rest, after] = cleaned.match(/^([A-Z]?)\s*(.*?)\s*([A-Z]?)$/i)!;
  if (before && after) return null;
  const hemisphere = (before || after).toUpperCase();
  const [positive, negative] = HEMISPHERES[axis];
  if (hemisphere && hemisphere !== positive && hemisphere !== negative) return null;
  // degrees, minutes, seconds: a unit puts a number in its place (45°30" has no minutes), else the next place
  const parts = [0, 0, 0];
  const token = /\s*(\d+(?:\.\d+)?|\.\d+)\s*(''|[°º'′"″])?\s*/y;
  let place = -1;
  let decimals = false;
  while (token.lastIndex < rest.length) {
    const match = token.exec(rest);
    // anything else than numbers and units, such as a second sign: not read rather than read wrong
    if (!match) return null;
    const unit = match[2];
    const next = !unit ? place + 1 : '°º'.includes(unit) ? 0 : "'′".includes(unit) ? 1 : 2;
    // only the last part may have decimals: 45.5 10' is no angle
    if (next <= place || next > 2 || decimals) return null;
    place = next;
    parts[place] = Number(match[1]);
    decimals = match[1].includes('.');
  }
  if (place < 0) return null;
  const [degrees, minutes, seconds] = parts;
  if (minutes >= 60 || seconds >= 60) return null;
  const value = degrees + minutes / 60 + seconds / 3600;
  if (value > (axis === 'lat' ? 90 : 180)) return null;
  return minus || hemisphere === negative ? -value : value;
}

// --- UTM: transverse Mercator on WGS84, with the series of Snyder (Map projections, a working manual, 1987), exact to
// the millimetre in a zone ---

const A = 6378137;
const F = 1 / 298.257223563;
const SCALE = 0.9996;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);
// the bands of 8° from 80° S; X is 12° high (72° N to 84° N)
const BANDS = 'CDEFGHJKLMNPQRSTUVWXX';
const FALSE_EASTING = 500000;
const FALSE_NORTHING_SOUTH = 10000000;

export const UTM_MIN_LAT = -80;
export const UTM_MAX_LAT = 84;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

export interface Utm {
  zone: number;
  band: string;
  easting: number;
  northing: number;
}

/** The band letter of a latitude, null out of UTM (the poles are UPS) */
export const utmBand = (lat: number): string | null =>
  lat >= UTM_MIN_LAT && lat <= UTM_MAX_LAT ? BANDS[Math.floor((Math.min(lat, 83.99) + 80) / 8)] : null;

/** The zone of a point, with the exceptions of the standard grid in Norway and in Svalbard */
export function utmZone(lon: number, lat: number): number {
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) return 32;
  if (lat >= 72 && lat < 84 && lon >= 0 && lon < 42) {
    if (lon < 9) return 31;
    if (lon < 21) return 33;
    if (lon < 33) return 35;
    return 37;
  }
  // 180° E is the east edge of zone 60, not zone 61
  return Math.min(Math.floor((lon + 180) / 6) + 1, 60);
}

const centralMeridian = (zone: number) => (zone - 1) * 6 - 180 + 3;

function meridianArc(phi: number): number {
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  return (
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

/** The UTM coordinates of a point, null near the poles (out of 80° S to 84° N) */
export function toUtm(lon: number, lat: number): Utm | null {
  const band = utmBand(lat);
  if (!band) return null;
  const zone = utmZone(lon, lat);
  const phi = toRadians(lat);
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = EP2 * Math.cos(phi) ** 2;
  const a = Math.cos(phi) * toRadians(lon - centralMeridian(zone));
  const easting =
    SCALE * n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5) / 120) +
    FALSE_EASTING;
  const northing =
    SCALE *
      (meridianArc(phi) +
        n *
          Math.tan(phi) *
          ((a * a) / 2 +
            ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6) / 720)) +
    (lat < 0 ? FALSE_NORTHING_SOUTH : 0);
  return { zone, band, easting, northing };
}

/** The longitude and latitude of UTM coordinates; the band letter only says the hemisphere (N and after: north) */
export function fromUtm({ zone, band, easting, northing }: Utm): [number, number] {
  const southern = band < 'N';
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const mu =
    (southern ? northing - FALSE_NORTHING_SOUTH : northing) /
    SCALE /
    (A * (1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const n1 = A / Math.sqrt(1 - E2 * sin1 * sin1);
  const t1 = Math.tan(phi1) ** 2;
  const c1 = EP2 * Math.cos(phi1) ** 2;
  const r1 = (A * (1 - E2)) / (1 - E2 * sin1 * sin1) ** 1.5;
  const d = (easting - FALSE_EASTING) / (n1 * SCALE);
  const lat =
    phi1 -
    ((n1 * Math.tan(phi1)) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5) / 120) /
    Math.cos(phi1);
  return [centralMeridian(zone) + toDegrees(lon), toDegrees(lat)];
}

// --- Swiss LV95 (CH1903+), with the approximate formulas of swisstopo: about 1 m, as good as a point on a map ---

/** The LV95 easting and northing (2 600 000 / 1 200 000 at Bern) of a point */
export function toLv95(lon: number, lat: number): [number, number] {
  const phi = (lat * 3600 - 169028.66) / 10000;
  const lambda = (lon * 3600 - 26782.5) / 10000;
  const east =
    2600072.37 + 211455.93 * lambda - 10938.51 * lambda * phi - 0.36 * lambda * phi * phi - 44.54 * lambda ** 3;
  const north =
    1200147.07 +
    308807.95 * phi +
    3745.25 * lambda * lambda +
    76.63 * phi * phi -
    194.56 * lambda * lambda * phi +
    119.79 * phi ** 3;
  return [east, north];
}

/** The longitude and latitude of an LV95 easting and northing */
export function fromLv95(east: number, north: number): [number, number] {
  const y = (east - 2600000) / 1000000;
  const x = (north - 1200000) / 1000000;
  const lambda = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3;
  const phi = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3;
  return [(lambda * 100) / 36, (phi * 100) / 36];
}

// Switzerland and Liechtenstein, from Natural Earth (1:50m, public domain), simplified to about 1 km: LV95 is offered in
// them and a few km around, so that a summit on the border has it
const SWISS_OUTLINES: number[][][] = [
  // prettier-ignore
  [[9.52,47.52],[9.63,47.47],[9.61,47.39],[9.53,47.27],[9.48,47.17],[9.49,47.06],[9.62,47.06],[9.85,47.01],[9.88,46.94],[10.0,46.89],[10.13,46.85],[10.18,46.86],[10.35,46.98],[10.41,46.96],[10.45,46.9],[10.4,46.67],[10.44,46.62],[10.43,46.55],[10.27,46.56],[10.2,46.62],[10.09,46.6],[10.04,46.48],[10.05,46.45],[10.08,46.42],[10.11,46.36],[10.15,46.25],[10.13,46.24],[10.08,46.23],[10.04,46.24],[9.94,46.36],[9.88,46.37],[9.64,46.3],[9.53,46.31],[9.48,46.35],[9.43,46.48],[9.3,46.5],[9.26,46.48],[9.25,46.29],[9.2,46.22],[9.02,46.05],[9.0,46.01],[9.0,45.98],[9.05,45.88],[9.02,45.85],[8.95,45.83],[8.9,45.86],[8.89,45.92],[8.78,46.0],[8.83,46.06],[8.82,46.08],[8.64,46.11],[8.46,46.25],[8.44,46.28],[8.44,46.43],[8.42,46.45],[8.37,46.45],[8.23,46.34],[8.1,46.27],[8.08,46.26],[8.13,46.19],[8.13,46.16],[7.99,46.02],[7.85,45.95],[7.79,45.92],[7.54,45.98],[7.33,45.91],[7.13,45.88],[7.02,45.93],[6.95,46.02],[6.77,46.17],[6.82,46.28],[6.78,46.31],[6.77,46.37],[6.78,46.41],[6.76,46.42],[6.58,46.44],[6.43,46.43],[6.32,46.39],[6.23,46.33],[6.22,46.32],[6.27,46.25],[6.2,46.19],[6.09,46.15],[5.97,46.15],[5.97,46.21],[6.1,46.28],[6.12,46.38],[6.06,46.43],[6.16,46.61],[6.41,46.76],[6.44,46.93],[6.46,46.95],[6.67,47.03],[6.69,47.06],[6.95,47.27],[7.0,47.34],[6.92,47.36],[6.9,47.39],[6.97,47.45],[7.05,47.49],[7.14,47.49],[7.2,47.43],[7.34,47.43],[7.42,47.46],[7.49,47.55],[7.62,47.59],[7.7,47.57],[7.93,47.56],[8.09,47.58],[8.2,47.61],[8.45,47.6],[8.56,47.62],[8.57,47.65],[8.45,47.65],[8.41,47.66],[8.4,47.69],[8.44,47.73],[8.51,47.77],[8.57,47.78],[8.62,47.77],[8.73,47.7],[8.79,47.72],[8.83,47.7],[8.88,47.66],[9.18,47.67]],
  // prettier-ignore
  [[9.58,47.06],[9.49,47.06],[9.48,47.1],[9.48,47.17],[9.53,47.27],[9.54,47.23],[9.56,47.19],[9.61,47.11]],
];
// in km
const SWISS_MARGIN = 3;
const KM_PER_DEGREE = 111.32;

function inside(outline: number[][], lon: number, lat: number): boolean {
  let result = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
}

// in km, from a point to a segment, on a plane scaled to the latitude (good enough over a few km)
function distanceToSegment(lon: number, lat: number, [x1, y1]: number[], [x2, y2]: number[]): number {
  const kx = KM_PER_DEGREE * Math.cos(toRadians(lat));
  const [px, py, ax, ay, bx, by] = [
    lon * kx,
    lat * KM_PER_DEGREE,
    x1 * kx,
    y1 * KM_PER_DEGREE,
    x2 * kx,
    y2 * KM_PER_DEGREE,
  ];
  const length2 = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length2)) : 0;
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
}

/** Whether a point is in Switzerland or Liechtenstein, or a few km from their border: where LV95 is offered */
export function nearSwitzerland(lon: number, lat: number, margin = SWISS_MARGIN): boolean {
  // the box of the outlines with the margin: most points of the world are out at once
  if (lon < 5.9 || lon > 10.55 || lat < 45.78 || lat > 47.84) return false;
  return SWISS_OUTLINES.some(
    (outline) =>
      inside(outline, lon, lat) ||
      outline.some((point, i) => distanceToSegment(lon, lat, point, outline[(i + 1) % outline.length]) <= margin)
  );
}

/** The formats offered at a point: LV95 near Switzerland only, UTM out of the poles */
export function availableFormats(lon: number, lat: number): CoordinateFormat[] {
  return (['decimal', 'dms', 'dm', 'utm', 'lv95'] as CoordinateFormat[]).filter(
    (format) => (format !== 'utm' || utmBand(lat) !== null) && (format !== 'lv95' || nearSwitzerland(lon, lat))
  );
}

// --- the boxes of a form ---

/** A number typed in a box: a comma or a dot as decimal separator, spaces and ' as thousands separators (2'600'000) */
export function parseBox(text: string | null | undefined): number | null {
  const cleaned = (text ?? '').replace(/[\s']/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

// the boxes of each format, by name; a format reads them all at once
export type Boxes = Record<string, string>;

export type BoxError =
  | 'decimal-lon'
  | 'decimal-lat'
  | 'degrees-lon'
  | 'degrees-lat'
  | 'minutes-whole'
  | 'minutes'
  | 'seconds'
  | 'angle-lon'
  | 'angle-lat'
  | 'utm-zone'
  | 'utm-easting'
  | 'utm-northing'
  | 'utm-band'
  | 'lv95-east'
  | 'lv95-north'
  | 'lv95-outside';

export type BoxesResult = { point: [number, number] } | { error: BoxError; boxes: string[] };

const failure = (error: BoxError, ...boxes: string[]): BoxesResult => ({ error, boxes });

/** The text of each box of a format for a point */
export function boxesOf(
  format: CoordinateFormat,
  lon: number,
  lat: number,
  number: (value: number, decimals: number) => string
): Boxes {
  switch (format) {
    case 'dms':
    case 'dm': {
      const boxes: Boxes = {};
      for (const [axis, value] of [
        ['lon', lon],
        ['lat', lat],
      ] as [Axis, number][]) {
        const parts = splitAngle(value, axis, format === 'dms');
        boxes[`${axis}-degrees`] = String(parts.degrees);
        boxes[`${axis}-minutes`] = format === 'dms' ? String(parts.minutes) : number(parts.minutes, 3);
        if (parts.seconds !== undefined) boxes[`${axis}-seconds`] = number(parts.seconds, 1);
        boxes[`${axis}-hemisphere`] = parts.hemisphere;
      }
      return boxes;
    }
    case 'utm': {
      const utm = toUtm(lon, lat);
      return utm
        ? {
            zone: `${utm.zone}${utm.band}`,
            easting: String(Math.round(utm.easting)),
            northing: String(Math.round(utm.northing)),
          }
        : { zone: '', easting: '', northing: '' };
    }
    case 'lv95': {
      const [east, north] = toLv95(lon, lat);
      return { east: String(Math.round(east)), north: String(Math.round(north)) };
    }
    default:
      return { lon: number(lon, 6), lat: number(lat, 6) };
  }
}

function readAngle(boxes: Boxes, axis: Axis, withSeconds: boolean): number | BoxesResult {
  const max = axis === 'lat' ? 90 : 180;
  const degrees = parseBox(boxes[`${axis}-degrees`]);
  // an empty minutes or seconds box is 0: 45° N
  const minutes = boxes[`${axis}-minutes`]?.trim() ? parseBox(boxes[`${axis}-minutes`]) : 0;
  const seconds = withSeconds && boxes[`${axis}-seconds`]?.trim() ? parseBox(boxes[`${axis}-seconds`]) : 0;
  if (degrees === null || !Number.isInteger(degrees) || degrees < 0 || degrees > max)
    return failure(`degrees-${axis}`, `${axis}-degrees`);
  if (minutes === null || minutes < 0 || minutes >= 60 || (withSeconds && !Number.isInteger(minutes)))
    return failure(withSeconds ? 'minutes-whole' : 'minutes', `${axis}-minutes`);
  if (seconds === null || seconds < 0 || seconds >= 60) return failure('seconds', `${axis}-seconds`);
  const value = degrees + minutes / 60 + seconds / 3600;
  if (value > max) return failure(`angle-${axis}`, `${axis}-degrees`, `${axis}-minutes`, `${axis}-seconds`);
  return boxes[`${axis}-hemisphere`] === HEMISPHERES[axis][1] ? -value : value;
}

/** The point the boxes of a format give, or the error and the boxes it is in */
export function readBoxes(format: CoordinateFormat, boxes: Boxes): BoxesResult {
  switch (format) {
    case 'dms':
    case 'dm': {
      const lon = readAngle(boxes, 'lon', format === 'dms');
      if (typeof lon !== 'number') return lon;
      const lat = readAngle(boxes, 'lat', format === 'dms');
      if (typeof lat !== 'number') return lat;
      return { point: [lon, lat] };
    }
    case 'utm': {
      const zone = boxes.zone
        .trim()
        .toUpperCase()
        .match(/^(\d{1,2})\s*([C-HJ-NP-X])$/);
      const easting = parseBox(boxes.easting);
      const northing = parseBox(boxes.northing);
      if (!zone || Number(zone[1]) < 1 || Number(zone[1]) > 60) return failure('utm-zone', 'zone');
      if (easting === null || easting < 100000 || easting > 900000) return failure('utm-easting', 'easting');
      if (northing === null || northing < 0 || northing > 10000000) return failure('utm-northing', 'northing');
      const [lon, lat] = fromUtm({ zone: Number(zone[1]), band: zone[2], easting, northing });
      // the band letter repeats what the northing says: when they disagree, one of them is mistyped. A northing rounded
      // to the metre on a band limit may fall a few cm beyond it: 0.00002° is 2 m
      if (![lat, lat - 0.00002, lat + 0.00002].some((near) => utmBand(near) === zone[2]))
        return failure('utm-band', 'zone', 'northing');
      // zone 60 east of 180° gives 180.5°: the same place at -179.5°
      return { point: [lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon, lat] };
    }
    case 'lv95': {
      const east = parseBox(boxes.east);
      const north = parseBox(boxes.north);
      if (east === null || east < 2480000 || east > 2840000) return failure('lv95-east', 'east');
      if (north === null || north < 1070000 || north > 1300000) return failure('lv95-north', 'north');
      const point = fromLv95(east, north);
      // the metres the boxes are rounded to, and the 1 m of the formulas, must not refuse a point LV95 is offered at
      if (!nearSwitzerland(...point, SWISS_MARGIN + 0.01)) return failure('lv95-outside', 'east', 'north');
      return { point };
    }
    default: {
      const lon = parseBox(boxes.lon);
      const lat = parseBox(boxes.lat);
      if (lon === null || Math.abs(lon) > 180) return failure('decimal-lon', 'lon');
      if (lat === null || Math.abs(lat) > 90) return failure('decimal-lat', 'lat');
      return { point: [lon, lat] };
    }
  }
}
