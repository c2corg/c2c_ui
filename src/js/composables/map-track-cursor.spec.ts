import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import { emitMapTrackCursor, nearestTrackPoint, useMapTrackCursor } from './map-track-cursor';

import bus from '@/js/event-bus';

// a loop: the first and last points at the same place, 2 hours apart
const coords = [
  [0, 0, 1000, 1600000000],
  [100, 0, 1100, 1600003600],
  [0, 10, 1000, 1600007200],
];

describe('nearestTrackPoint', () => {
  it('is the nearest point to the place', () => {
    expect(nearestTrackPoint(coords, [90, 5])).toBe(1);
    expect(nearestTrackPoint(coords, [0, 9])).toBe(2);
  });

  it('is the point of the time when given, wherever the place, the times in milliseconds too', () => {
    expect(nearestTrackPoint(coords, [0, 0], 1600007000)).toBe(2);
    const inMilliseconds = coords.map((coord) => [...coord.slice(0, 3), coord[3] * 1000]);
    expect(nearestTrackPoint(inMilliseconds, [0, 0], 1600007000)).toBe(2);
  });

  it('is the nearest point to the place on a track without times', () => {
    expect(
      nearestTrackPoint(
        coords.map((coord) => coord.slice(0, 3)),
        [90, 5],
        1600007000
      )
    ).toBe(1);
  });
});

describe('useMapTrackCursor', () => {
  afterEach(() => bus.all.clear());

  it('shows the point under the pointer on the track of the map while mounted, and hides it after', () => {
    const show = vi.fn();
    const hide = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup() {
          useMapTrackCursor(() => coords, show, hide);
          return () => h('div');
        },
      })
    );

    emitMapTrackCursor({ coord: [90, 5] });
    emitMapTrackCursor({ coord: [0, 0], time: 1600007200 });
    emitMapTrackCursor(null);
    expect(show.mock.calls).toEqual([[1], [2]]);
    expect(hide).toHaveBeenCalledOnce();

    wrapper.unmount();
    emitMapTrackCursor({ coord: [90, 5] });
    expect(show).toHaveBeenCalledTimes(2);
  });
});
