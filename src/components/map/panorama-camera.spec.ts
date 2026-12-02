import { describe, expect, it } from 'vitest';

import {
  azimuthOfVector,
  cameraFrame,
  compassOffset,
  elevationOfVector,
  focalLength,
  orientationQuaternion,
  project,
  rotate,
  smoothAngle,
  smoothQuaternion,
  type Vector,
} from './panorama-camera';

const RAD = Math.PI / 180;
const close = (actual: Vector, expected: Vector) =>
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]));

describe('panorama camera', () => {
  it('lies flat, its top towards the north, with no rotation', () => {
    const flat = orientationQuaternion(0, 0, 0);
    close(rotate(flat, [0, 1, 0]), [0, 1, 0]);
    close(rotate(flat, [0, 0, 1]), [0, 0, 1]);
  });

  it('looks towards the north, held upright', () => {
    const frame = cameraFrame(orientationQuaternion(0, 90, 0), 0);
    close(frame.forward, [0, 1, 0]);
    close(frame.right, [1, 0, 0]);
    close(frame.up, [0, 0, 1]);
  });

  it('looks towards the west, turned to the left (alpha counterclockwise)', () => {
    const frame = cameraFrame(orientationQuaternion(90, 90, 0), 0);
    expect(azimuthOfVector(frame.forward) / RAD).toBeCloseTo(270);
  });

  it('looks up, tilted back', () => {
    const frame = cameraFrame(orientationQuaternion(0, 110, 0), 0);
    expect(elevationOfVector(frame.forward) / RAD).toBeCloseTo(20);
    expect(azimuthOfVector(frame.forward) / RAD).toBeCloseTo(0);
  });

  it('has the right and the top of the screen turned, the phone held sideways', () => {
    // the top of the device towards the north, its screen towards the west: the camera looks towards the east
    const frame = cameraFrame(orientationQuaternion(0, 0, -90), 90);
    close(frame.forward, [1, 0, 0]);
    close(frame.right, [0, -1, 0]);
    close(frame.up, [0, 0, 1]);
  });

  it('turns all of it to the right by the offset', () => {
    const frame = cameraFrame(orientationQuaternion(0, 90, 0), 0, 30 * RAD);
    expect(azimuthOfVector(frame.forward) / RAD).toBeCloseTo(30);
    expect(azimuthOfVector(frame.right) / RAD).toBeCloseTo(120);
    close(frame.up, [0, 0, 1]);
  });

  it('puts a direction on the screen as a camera does', () => {
    const frame = cameraFrame(orientationQuaternion(0, 90, 0), 0);
    const screen = { width: 400, height: 800, focal: 500 };
    close([...project(frame, screen, 0, 0)!, 0], [200, 400, 0]);
    const [x, y] = project(frame, screen, 10 * RAD, 0)!;
    expect(x).toBeCloseTo(200 + 500 * Math.tan(10 * RAD));
    expect(y).toBeCloseTo(400);
    const [, above] = project(frame, screen, 0, 5 * RAD)!;
    expect(above).toBeCloseTo(400 - 500 * Math.tan(5 * RAD));
    // behind, and at the side
    expect(project(frame, screen, Math.PI, 0)).toBeNull();
    expect(project(frame, screen, 85 * RAD, 0)).toBeNull();
  });

  it('has the focal length of a video cropped to cover the screen', () => {
    // 60° along the long side of a video upright 1080 × 1920, on a screen 400 × 800 (the video 0.4166 times smaller,
    // its sides cut)
    const focal = focalLength({ width: 1080, height: 1920 }, { width: 400, height: 800 }, 60 * RAD);
    expect(focal).toBeCloseTo((960 / Math.tan(30 * RAD)) * (800 / 1920));
  });

  it('corrects the compass by the heading of the camera, or of the top held flat', () => {
    // relative to an unknown start: alpha 0 is not the north
    const upright = orientationQuaternion(0, 90, 0);
    expect(compassOffset(upright, 30 * RAD) / RAD).toBeCloseTo(30);
    const flat = orientationQuaternion(0, 20, 0);
    expect(compassOffset(flat, -40 * RAD) / RAD).toBeCloseTo(-40);
    const frame = cameraFrame(upright, 0, compassOffset(upright, 350 * RAD));
    expect(azimuthOfVector(frame.forward) / RAD).toBeCloseTo(350);
  });

  it('smooths the rotations and the angles the short way', () => {
    const a = orientationQuaternion(10, 90, 0);
    const b = orientationQuaternion(20, 90, 0);
    // the same rotation, the opposite quaternion: no turn the long way
    const opposite = b.map((value) => -value) as typeof b;
    const half = smoothQuaternion(a, opposite, 0.5);
    const azimuth = azimuthOfVector(cameraFrame(half, 0).forward) / RAD;
    expect(azimuth).toBeCloseTo(345, 0);
    expect(smoothQuaternion(null, b, 0.1)).toBe(b);
    expect(smoothAngle(350 * RAD, 10 * RAD, 0.5) / RAD).toBeCloseTo(360);
    expect(smoothAngle(null, 1, 0.5)).toBe(1);
  });
});
