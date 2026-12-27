// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  azimuthOfVector,
  azimuthSpan,
  cameraFrame,
  compassMarks,
  compassOffset,
  densifyLines,
  directionOf,
  elevationOfVector,
  focalLength,
  northOffset,
  offsetMetres,
  orientationQuaternion,
  project,
  projectAll,
  rotate,
  smoothAngle,
  followAmount,
  smoothQuaternion,
  spreadBadges,
  stackLabels,
  tiltFrame,
  type Vector,
  wayOut,
} from './panorama-camera';
import { compassName } from './panorama-draw';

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

  it('tilts the frame up about the right of the screen', () => {
    const frame = tiltFrame(cameraFrame(orientationQuaternion(0, 90, 0), 0), 3 * RAD);
    expect(elevationOfVector(frame.forward) / RAD).toBeCloseTo(3);
    expect(azimuthOfVector(frame.forward) / RAD).toBeCloseTo(0);
    close(frame.right, [1, 0, 0]);
    // the horizon 3° under the middle of the screen
    const screen = { width: 400, height: 800, focal: 500 };
    expect(project(frame, screen, 0, 0)![1]).toBeCloseTo(400 + 500 * Math.tan(3 * RAD));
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

  it('widens the directions of the screen in azimuth looking up or down', () => {
    expect(azimuthSpan(0, 30 * RAD) / RAD).toBeCloseTo(30);
    expect(azimuthSpan(45 * RAD, 20 * RAD) / RAD).toBeCloseTo(Math.asin(Math.sin(20 * RAD) / Math.cos(45 * RAD)) / RAD);
    expect(azimuthSpan(-45 * RAD, 20 * RAD)).toBeCloseTo(azimuthSpan(45 * RAD, 20 * RAD));
    // up to the zenith: all round
    expect(azimuthSpan(60 * RAD, 30 * RAD)).toBe(Math.PI);
    // a point 60° up, 60° to the right, seen from a camera looking north 60° up within 40° of its axis
    const span = azimuthSpan(60 * RAD, 40 * RAD);
    expect(span).toBe(Math.PI);
    const frame = tiltFrame(cameraFrame(orientationQuaternion(0, 90, 0), 0), 60 * RAD);
    expect(project(frame, { width: 600, height: 800, focal: 600 }, 60 * RAD, 60 * RAD)).not.toBeNull();
  });

  it('puts many directions on the screen at once, as one by one', () => {
    const frame = cameraFrame(orientationQuaternion(30, 95, 3), 0);
    const screen = { width: 400, height: 800, focal: 500 };
    // ahead, to the right, behind
    const points: [number, number][] = [
      [-30 * RAD, 2 * RAD],
      [-10 * RAD, 8 * RAD],
      [150 * RAD, 0],
    ];
    const directions = Float32Array.from(points.flatMap(([azimuth, angle]) => directionOf(azimuth, angle)));
    const [xs, ys] = [new Float32Array(3), new Float32Array(3)];
    projectAll(frame, screen, directions, 0, 3, xs, ys);
    points.forEach(([azimuth, angle], k) => {
      const one = project(frame, screen, azimuth, angle);
      if (!one) {
        expect(xs[k]).toBeNaN();
        expect(ys[k]).toBeNaN();
        return;
      }
      expect(xs[k]).toBeCloseTo(one[0], 2);
      expect(ys[k]).toBeCloseTo(one[1], 2);
    });
    expect(xs[2]).toBeNaN();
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

  it('brings a relative orientation on the absolute one, however the device is held', () => {
    for (const [beta, gamma] of [
      [90, 0],
      [20, 0],
      [80, 60],
      [0, -88],
      [130, 10],
    ]) {
      const relative = orientationQuaternion(40, beta, gamma);
      const absolute = orientationQuaternion(300, beta, gamma);
      const offset = northOffset(relative, absolute);
      expect(offset / RAD).toBeCloseTo(100);
      // the opposite quaternion, the same rotation
      expect(northOffset(relative, absolute.map((value) => -value) as typeof absolute)).toBeCloseTo(offset);
      close(cameraFrame(relative, 0, offset).forward, cameraFrame(absolute, 0).forward);
    }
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
    // held still: smoothed; turned quickly: followed at once
    const turned = (degrees: number) => orientationQuaternion(30 + degrees, 80, 0);
    expect(followAmount(null, b, 0.3, 3 * RAD)).toBe(1);
    expect(followAmount(turned(0), turned(0.1), 0.3, 3 * RAD)).toBeCloseTo(0.3 + 0.7 / 30, 3);
    expect(followAmount(turned(0), turned(5), 0.3, 3 * RAD)).toBe(1);
    expect(smoothAngle(350 * RAD, 10 * RAD, 0.5) / RAD).toBeCloseTo(360);
    expect(smoothAngle(null, 1, 0.5)).toBe(1);
  });
});

describe('what is drawn over the camera', () => {
  it('puts points along the lines every few metres, each line on its own', () => {
    // 100 m to the north, then a point alone
    const { points, starts } = densifyLines(
      [
        [
          [6, 45],
          [6, 45 + 100 / 111_195],
        ],
        [[7, 46]],
      ],
      25
    );
    expect(points.length / 2).toBe(6);
    expect(starts).toEqual([0, 5]);
    expect(points[3]).toBeCloseTo(45 + 25 / 111_195, 9);
    expect([points[10], points[11]]).toEqual([7, 46]);
    const [east, north] = offsetMetres([6, 45], [6 + 1 / 111_195 / Math.cos(45 * RAD), 45 + 2 / 111_195]);
    expect(east).toBeCloseTo(1);
    expect(north).toBeCloseTo(2);
  });

  it('marks the compass: the names every 45°, the degrees as far apart as they fit, not next to a name', () => {
    // 6 pixels for a degree: the degrees every 10° (60 px) with a gap of 50 px
    const marks = compassMarks(190, 240, 6, 50);
    expect(marks.map(({ degrees }) => degrees)).toEqual([190, 195, 200, 205, 210, 215, 220, 225, 230, 235, 240]);
    expect(marks.filter(({ label }) => label).map(({ label }) => label)).toEqual([
      '190°',
      '200°',
      '210°',
      'SW',
      '240°',
    ]);
    expect(marks.find(({ degrees }) => degrees === 225)).toMatchObject({ name: true, long: true });
    // across the north, and under it
    expect(compassMarks(350, 370, 6, 50).find(({ degrees }) => degrees === 360)?.label).toBe('N');
    expect(compassMarks(-10, 10, 6, 50).find(({ degrees }) => degrees === -10)?.label).toBe('350°');
    // zoomed: a tick every degree, the degrees every 1° or 2°
    const zoomed = compassMarks(218.5, 222.5, 60, 50);
    expect(zoomed.map(({ degrees }) => degrees)).toEqual([219, 220, 221, 222]);
    expect(zoomed.map(({ label }) => label)).toEqual(['219°', '220°', '221°', '222°']);
    expect(compassMarks(218.5, 222.5, 30, 50).map(({ label }) => label)).toEqual([null, '220°', null, '222°']);
    expect(compassName(213)).toBe('SW');
    expect(compassName(-10)).toBe('N');
  });

  it('stacks upright names on rows, the first ones first, none where no row is free', () => {
    const rows = stackLabels(
      [
        { x: 100, width: 80 },
        { x: 150, width: 80 },
        { x: 120, width: 40 },
        { x: 300, width: 80 },
      ],
      2,
      4
    );
    expect(rows).toEqual([0, 1, -1, 0]);
    // the gap once between two names: 5 pixels between these, 4 asked
    expect(
      stackLabels(
        [
          { x: 20, width: 20 },
          { x: 45, width: 20 },
        ],
        1,
        4
      )
    ).toEqual([0, 0]);
    expect(
      stackLabels(
        [
          { x: 20, width: 20 },
          { x: 43, width: 20 },
        ],
        1,
        4
      )
    ).toEqual([0, -1]);
  });

  it('tells the side to turn to for a point out of the screen, and how high the way to it goes', () => {
    // upright, towards the north
    const frame = cameraFrame(orientationQuaternion(0, 90, 0), 0);
    expect(wayOut(frame, 90 * RAD, 0)).toEqual({ side: 1, slope: expect.closeTo(0, 6) });
    expect(wayOut(frame, 270 * RAD, 0).side).toBe(-1);
    // up in the east (y down on the screen: a slope up is negative): 45° up for a turn of 90°
    expect(wayOut(frame, 90 * RAD, 45 * RAD).slope).toBeCloseTo(-0.5, 6);
    // behind on the left, a little below: to the left, a little down (a turn mostly, not straight down)
    const behind = wayOut(frame, 200 * RAD, -10 * RAD);
    expect(behind.side).toBe(-1);
    expect(behind.slope).toBeCloseTo(10 / 160, 6);
  });

  it('spreads the badges of a side where they are wanted, none over another, the nearest kept', () => {
    // apart: where wanted; within the band
    expect(spreadBadges([100, 300], [1, 2], 20, 0, 400)).toEqual([100, 300]);
    expect(spreadBadges([-50, 500], [1, 2], 20, 0, 400)).toEqual([10, 390]);
    // together: pushed apart, in their order
    expect(spreadBadges([205, 200, 210], [1, 2, 3], 20, 0, 400)).toEqual([220, 200, 240]);
    // at the bottom: pushed up
    expect(spreadBadges([395, 398], [1, 2], 20, 0, 400)).toEqual([370, 390]);
    // room for two: the furthest left out
    expect(spreadBadges([10, 20, 30], [3, 1, 2], 20, 0, 40)).toEqual([NaN, 10, 30]);
  });
});
