// The panorama over the camera of a phone (CameraView.vue): where the camera looks, from the orientation of the
// device (its sensors), and where a direction of the panorama (an azimuth, an angle above the horizontal) is on the
// screen. The earth frame: x towards the east, y towards the north, z up. The device frame (W3C DeviceOrientation):
// x to the right of the screen held upright, y to its top, z out of the screen; the camera at the back looks along -z.

import { COMPASS_NAMES } from './panorama-draw';

const RAD = Math.PI / 180;

export type Vector = [number, number, number];
/** A rotation, [w, x, y, z] */
export type Quaternion = [number, number, number, number];

/**
 * The rotation of the device in the earth frame from the angles of a DeviceOrientation event (degrees): alpha about z,
 * then beta about the new x, then gamma about the new y (W3C, intrinsic Z-X'-Y'')
 */
export function orientationQuaternion(alpha: number, beta: number, gamma: number): Quaternion {
  const [x, y, z] = [beta * RAD, gamma * RAD, alpha * RAD];
  const [cX, cY, cZ] = [Math.cos(x / 2), Math.cos(y / 2), Math.cos(z / 2)];
  const [sX, sY, sZ] = [Math.sin(x / 2), Math.sin(y / 2), Math.sin(z / 2)];
  return [
    cX * cY * cZ - sX * sY * sZ,
    sX * cY * cZ - cX * sY * sZ,
    cX * sY * cZ + sX * cY * sZ,
    cX * cY * sZ + sX * sY * cZ,
  ];
}

/**
 * `next` drawn `amount` (0 to 1) of the way from `previous`: the shake of the hand and the noise of the sensors
 * smoothed, along the shorter way
 */
export function smoothQuaternion(previous: Quaternion | null, next: Quaternion, amount: number): Quaternion {
  if (!previous) return next;
  const dot = previous.reduce((sum, value, i) => sum + value * next[i], 0);
  const sign = dot < 0 ? -1 : 1;
  const mixed = previous.map((value, i) => value + (sign * next[i] - value) * amount) as Quaternion;
  const length = Math.hypot(...mixed);
  return mixed.map((value) => value / length) as Quaternion;
}

/**
 * How much of the way to go from `previous` to `next` (see `smoothQuaternion`): `still` for the noise of a device held
 * still, up to all of it when they are `fast` radians apart or more (the device turned quickly: followed at once, not
 * lagging behind the camera)
 */
export function followAmount(previous: Quaternion | null, next: Quaternion, still: number, fast: number): number {
  if (!previous) return 1;
  const dot = Math.abs(previous.reduce((sum, value, i) => sum + value * next[i], 0));
  const angle = 2 * Math.acos(Math.min(1, dot));
  return still + (1 - still) * Math.min(1, angle / fast);
}

/** The vector of the device frame `v` in the earth frame */
export function rotate([w, x, y, z]: Quaternion, [vx, vy, vz]: Vector): Vector {
  // v + 2 q × (q × v + w v), q the vector part
  const [tx, ty, tz] = [y * vz - z * vy + w * vx, z * vx - x * vz + w * vy, x * vy - y * vx + w * vz];
  return [vx + 2 * (y * tz - z * ty), vy + 2 * (z * tx - x * tz), vz + 2 * (x * ty - y * tx)];
}

/** Where the camera looks, and the right and the top of the screen, in the earth frame */
export type CameraFrame = { forward: Vector; right: Vector; up: Vector };

const turnAboutUp = ([e, n, u]: Vector, angle: number): Vector => [
  e * Math.cos(angle) + n * Math.sin(angle),
  -e * Math.sin(angle) + n * Math.cos(angle),
  u,
];

/**
 * The frame of the camera at the back of the device: `screenAngle` (degrees) the rotation of the screen (that of
 * screen.orientation, 90 for a phone turned to the left, its top towards the left), `offset` (radians) a turn to the
 * right of all of it, which corrects the compass
 */
export function cameraFrame(rotation: Quaternion, screenAngle: number, offset = 0): CameraFrame {
  const [x, y, z] = [rotate(rotation, [1, 0, 0]), rotate(rotation, [0, 1, 0]), rotate(rotation, [0, 0, 1])];
  const [c, s] = [Math.cos(screenAngle * RAD), Math.sin(screenAngle * RAD)];
  const right: Vector = [c * x[0] - s * y[0], c * x[1] - s * y[1], c * x[2] - s * y[2]];
  const up: Vector = [s * x[0] + c * y[0], s * x[1] + c * y[1], s * x[2] + c * y[2]];
  const forward: Vector = [-z[0], -z[1], -z[2]];
  return {
    forward: turnAboutUp(forward, offset),
    right: turnAboutUp(right, offset),
    up: turnAboutUp(up, offset),
  };
}

/** The frame of a camera held level, looking towards `azimuth`, `angle` above the horizontal (radians) */
export const levelFrame = (azimuth: number, angle: number): CameraFrame => ({
  forward: directionOf(azimuth, angle),
  right: [Math.cos(azimuth), -Math.sin(azimuth), 0],
  up: directionOf(azimuth, angle + Math.PI / 2),
});

/**
 * The frame of the camera tilted up by `angle` (radians) about the right of the screen: the tilt measured by the
 * sensors corrected by hand (the height of the eye, the lens a little off the axis of the device)
 */
export function tiltFrame({ forward, right, up }: CameraFrame, angle: number): CameraFrame {
  if (!angle) return { forward, right, up };
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return {
    forward: [forward[0] * c + up[0] * s, forward[1] * c + up[1] * s, forward[2] * c + up[2] * s],
    right,
    up: [up[0] * c - forward[0] * s, up[1] * c - forward[1] * s, up[2] * c - forward[2] * s],
  };
}

/**
 * How far in azimuth, either side (radians), the directions within `radius` of a direction `pitch` above the horizontal
 * go: `radius` level, wider looking up or down, all round (π) when the circle reaches the zenith or the nadir
 */
export function azimuthSpan(pitch: number, radius: number): number {
  if (Math.abs(pitch) + radius >= Math.PI / 2) return Math.PI;
  return Math.asin(Math.min(1, Math.sin(radius) / Math.cos(Math.abs(pitch))));
}

/** The azimuth (radians from the north, clockwise, 0 to 2π) of a vector of the earth frame */
export const azimuthOfVector = ([e, n]: Vector) => (Math.atan2(e, n) + 2 * Math.PI) % (2 * Math.PI);

/** The angle (radians) above the horizontal of a vector of the earth frame */
export const elevationOfVector = ([e, n, u]: Vector) => Math.atan2(u, Math.hypot(e, n));

/** The vector of the earth frame of a direction: its azimuth, its angle above the horizontal (radians) */
export const directionOf = (azimuth: number, angle: number): Vector => [
  Math.sin(azimuth) * Math.cos(angle),
  Math.cos(azimuth) * Math.cos(angle),
  Math.sin(angle),
];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The screen: its size and its focal length (pixels) */
export type Screen = { width: number; height: number; focal: number };

/** Where a direction is on the screen, null behind the camera or at its side (more than 80° from its axis) */
export function project(frame: CameraFrame, screen: Screen, azimuth: number, angle: number): [number, number] | null {
  const direction = directionOf(azimuth, angle);
  const ahead = dot(direction, frame.forward);
  if (ahead < Math.cos(80 * RAD)) return null;
  return [
    screen.width / 2 + (screen.focal * dot(direction, frame.right)) / ahead,
    screen.height / 2 - (screen.focal * dot(direction, frame.up)) / ahead,
  ];
}

/**
 * Where many points are on the screen, without a pair to allocate for each one (thousands at each move of the device):
 * those `from` to `to` of `directions` (x, y, z in the earth frame one after the other) into `xs` and `ys`, NaN behind
 * the camera or at its side, as `project`
 */
export function projectAll(
  frame: CameraFrame,
  screen: Screen,
  directions: Float32Array,
  from: number,
  to: number,
  xs: Float32Array,
  ys: Float32Array
) {
  const [f, r, u] = [frame.forward, frame.right, frame.up];
  const limit = Math.cos(80 * RAD);
  for (let k = from; k < to; k++) {
    const [x, y, z] = [directions[3 * k], directions[3 * k + 1], directions[3 * k + 2]];
    const ahead = x * f[0] + y * f[1] + z * f[2];
    if (ahead < limit) {
      xs[k] = ys[k] = NaN;
      continue;
    }
    xs[k] = screen.width / 2 + (screen.focal * (x * r[0] + y * r[1] + z * r[2])) / ahead;
    ys[k] = screen.height / 2 - (screen.focal * (x * u[0] + y * u[1] + z * u[2])) / ahead;
  }
}

/**
 * The focal length on the screen (pixels) of a video `videoWidth` × `videoHeight` covering a screen `width` × `height`
 * (cropped, as CSS object-fit: cover), from the field of view of the camera along the long side of the video (radians)
 */
export function focalLength(
  video: { width: number; height: number },
  screen: { width: number; height: number },
  field: number
): number {
  const videoFocal = Math.max(video.width, video.height) / 2 / Math.tan(field / 2);
  return videoFocal * Math.max(screen.width / video.width, screen.height / video.height);
}

/**
 * The turn to the right that brings the azimuth of the camera on `heading` (radians, from a compass that gives the
 * direction of the device itself, iOS): when the device is held flatter than upright, the compass gives that of its
 * top, else that of the camera
 */
export function compassOffset(rotation: Quaternion, heading: number): number {
  const top = rotate(rotation, [0, 1, 0]);
  const back = rotate(rotation, [0, 0, -1]);
  // the top more horizontal than the back: held flat, the compass is that of the top
  const reference = Math.abs(top[2]) < Math.abs(back[2]) ? top : back;
  const offset = heading - azimuthOfVector(reference);
  return Math.atan2(Math.sin(offset), Math.cos(offset));
}

/**
 * The turn to the right (radians) that brings `relative`, the orientation from an unknown start (gyroscope, gravity),
 * on `absolute`, that of the same moment towards the north (the compass too): their turn about the vertical, however
 * the device is held
 */
export function northOffset(relative: Quaternion, absolute: Quaternion): number {
  // the w and the z of absolute × the inverse of relative
  const [rw, rx, ry, rz] = relative;
  const [aw, ax, ay, az] = absolute;
  const angle = -2 * Math.atan2(az * rw - aw * rz - ax * ry + ay * rx, aw * rw + ax * rx + ay * ry + az * rz);
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** `next` angle (radians) drawn `amount` of the way from `previous`, the short way round */
export function smoothAngle(previous: number | null, next: number, amount: number): number {
  if (previous === null) return next;
  const delta = Math.atan2(Math.sin(next - previous), Math.cos(next - previous));
  return previous + delta * amount;
}

// --- what is drawn over the camera ---

const METERS_PER_DEGREE = 111_195;

/** A point east and north of another one (metres): close enough for a few kilometres */
export function offsetMetres([lon, lat]: [number, number], [toLon, toLat]: [number, number]): [number, number] {
  return [(toLon - lon) * METERS_PER_DEGREE * Math.cos(lat * RAD), (toLat - lat) * METERS_PER_DEGREE];
}

/**
 * The points of lines ([lon, lat] each) every `step` metres at most, longitudes and latitudes one after the other, and
 * the index of the first point of each line (no segment drawn across two lines)
 */
export function densifyLines(lines: [number, number][][], step: number): { points: Float64Array; starts: number[] } {
  const flat: number[] = [];
  const starts: number[] = [];
  for (const line of lines) {
    if (!line.length) continue;
    starts.push(flat.length / 2);
    flat.push(...line[0]);
    for (let i = 1; i < line.length; i++) {
      const [from, to] = [line[i - 1], line[i]];
      const parts = Math.max(1, Math.ceil(Math.hypot(...offsetMetres(from, to)) / step));
      for (let k = 1; k <= parts; k++)
        flat.push(from[0] + ((to[0] - from[0]) * k) / parts, from[1] + ((to[1] - from[1]) * k) / parts);
    }
  }
  return { points: Float64Array.from(flat), starts };
}

/** A mark of the compass strip: a tick, its label if any (a name every 45°, else the degrees) */
export type CompassMark = { degrees: number; label: string | null; name: boolean; long: boolean };

/**
 * The marks of the compass strip from `from` to `to` degrees (`to` > `from`, beyond 360 or under 0 as they come): a
 * tick every 5° (every degree when the degrees are written closer: zoomed), the degrees as far apart as `perDegree`
 * pixels for a degree leaves `gap` pixels between them, and not next to a name
 */
export function compassMarks(from: number, to: number, perDegree: number, gap: number): CompassMark[] {
  const step = [1, 2, 5, 10, 15, 30, 45].find((s) => s * perDegree >= gap) ?? 90;
  const tick = step < 5 ? 1 : 5;
  const marks: CompassMark[] = [];
  for (let degrees = Math.ceil(from / tick) * tick; degrees <= to; degrees += tick) {
    const turn = ((degrees % 360) + 360) % 360;
    const name = turn % 45 === 0;
    const nearName = Math.abs(((turn + 22.5) % 45) - 22.5) * perDegree < gap * 0.75;
    const label = name ? COMPASS_NAMES[turn / 45] : turn % step === 0 && !nearName ? `${turn}°` : null;
    marks.push({ degrees, label, name, long: label !== null });
  }
  return marks;
}

/**
 * Upright names on `rows` rows (the camera held sideways): each one centred on its x, on the first row where it touches
 * no other one (`gap` pixels between them), in their order (the first ones first); -1 where none is free
 */
export function stackLabels(labels: { x: number; width: number }[], rows: number, gap: number): number[] {
  const taken: [number, number][][] = Array.from({ length: rows }, () => []);
  return labels.map(({ x, width }) => {
    // half the gap on each side: the whole of it between two names
    const [left, right] = [x - (width + gap) / 2, x + (width + gap) / 2];
    const row = taken.findIndex((spans) => spans.every(([a, b]) => right <= a || left >= b));
    if (row >= 0) taken[row].push([left, right]);
    return row;
  });
}

/**
 * Where a point out of the screen is, from its middle: the side to turn to (-1 left, 1 right), and the slope of the way
 * to it (down per across), as the angles to turn the camera by (behind it too: a turn mostly, little up or down)
 */
export function wayOut(frame: CameraFrame, azimuth: number, angle: number): { side: -1 | 1; slope: number } {
  const direction = directionOf(azimuth, angle);
  const [ahead, across, down] = [dot(direction, frame.forward), dot(direction, frame.right), -dot(direction, frame.up)];
  const turn = Math.atan2(across, ahead);
  const tilt = Math.atan2(down, Math.hypot(across, ahead));
  return { side: turn < 0 ? -1 : 1, slope: tilt / Math.max(Math.abs(turn), 1e-3) };
}

/**
 * The badges on a side of the screen, each as near as possible to where it is wanted (its middle), none over another:
 * `height` apart at least, between `top` and `bottom`, in the order wanted. Those that do not fit are left out (NaN),
 * the furthest first by `priority` (the lower first)
 */
export function spreadBadges(
  wanted: number[],
  priority: number[],
  height: number,
  top: number,
  bottom: number
): number[] {
  const room = Math.max(0, Math.floor((bottom - top) / height));
  const kept = wanted
    .map((_, i) => i)
    .sort((a, b) => priority[a] - priority[b])
    .slice(0, room)
    .sort((a, b) => wanted[a] - wanted[b]);
  const placed: number[] = wanted.map(() => NaN);
  const ys = kept.map((i) => Math.max(top + height / 2, Math.min(bottom - height / 2, wanted[i])));
  // down from the top, then up from the bottom: each one pushed by the one before it
  for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + height);
  if (ys.length) ys[ys.length - 1] = Math.min(ys[ys.length - 1], bottom - height / 2);
  for (let k = ys.length - 2; k >= 0; k--) ys[k] = Math.min(ys[k], ys[k + 1] - height);
  kept.forEach((i, k) => (placed[i] = ys[k]));
  return placed;
}

// --- the sensors: the permission of iOS, asked on a tap (no other time) ---

type OrientationEventWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

let permission: Promise<boolean> | null = null;

/**
 * Asks the permission to read the orientation of the device where it must be asked (iOS), in the handler of a tap:
 * called again later, the answer of the first time. Granted where nothing is asked.
 */
export function askOrientationPermission(): Promise<boolean> {
  if (permission) return permission;
  const Orientation = (typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : undefined) as
    OrientationEventWithPermission | undefined;
  if (!Orientation) permission = Promise.resolve(false);
  else if (typeof Orientation.requestPermission !== 'function') permission = Promise.resolve(true);
  else
    permission = Orientation.requestPermission()
      .then((answer) => answer === 'granted')
      .catch(() => false);
  // refused: asked again next time (iOS asks once, then the settings of Safari decide)
  void permission.then((granted) => {
    if (!granted) permission = null;
  });
  return permission;
}
