// The panorama over the camera of a phone (PanoramaCamera.vue): where the camera looks, from the orientation of the
// device (its sensors), and where a direction of the panorama (an azimuth, an angle above the horizontal) is on the
// screen. The earth frame: x towards the east, y towards the north, z up. The device frame (W3C DeviceOrientation):
// x to the right of the screen held upright, y to its top, z out of the screen; the camera at the back looks along -z.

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

/** `next` angle (radians) drawn `amount` of the way from `previous`, the short way round */
export function smoothAngle(previous: number | null, next: number, amount: number): number {
  if (previous === null) return next;
  const delta = Math.atan2(Math.sin(next - previous), Math.cos(next - previous));
  return previous + delta * amount;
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
