import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';

import { FakeMap, resetMocks, state } from '../maplibre-mock';
import { mapGlobal } from '../test-utils';

import { useFollowPosition } from './use-follow-position';

vi.mock('maplibre-gl', () => import('../maplibre-mock'));

// the composable alone, on a fake map (a pixel is a thousandth of a degree, the centre at 6.8, 45.9)
describe('useFollowPosition', () => {
  let watcher: PositionCallback | null;
  const geolocation = {
    watchPosition: vi.fn((ok: PositionCallback) => {
      watcher = ok;
      return 1;
    }),
    clearWatch: vi.fn(() => (watcher = null)),
    getCurrentPosition: vi.fn((ok: PositionCallback) =>
      ok({ coords: { longitude: 6.85, latitude: 45.9 } } as GeolocationPosition)
    ),
  };
  const fix = (longitude: number, latitude: number) =>
    watcher?.({ coords: { longitude, latitude, accuracy: 20, heading: null, speed: null } } as GeolocationPosition);

  function mountFollowing(follow: boolean) {
    const map = new FakeMap({
      style: { version: 8, sources: {}, layers: [] },
      container: document.createElement('div'),
    });
    const onCentre = vi.fn();
    const onPosition = vi.fn();
    let position!: ReturnType<typeof useFollowPosition>;
    const wrapper = mount(
      defineComponent({
        setup() {
          position = useFollowPosition({ map: () => map as never }, { follow: () => follow, onCentre, onPosition });
          return () => null;
        },
      }),
      { global: mapGlobal() }
    );
    return { wrapper, map, position, onCentre, onPosition };
  }
  const marker = () => state.markers.find((m) => m.element?.classList.contains('c2c-map-position'));

  beforeEach(() => {
    resetMocks();
    watcher = null;
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'geolocation');
    vi.clearAllMocks();
  });

  it('centres the map on the position once, without following it', () => {
    const { wrapper, map, position, onCentre } = mountFollowing(false);

    position.toggle();

    expect(map.cameras.at(-1)).toEqual({ center: [6.85, 45.9], zoom: 12 });
    expect(onCentre).toHaveBeenCalled();
    expect(position.following.value).toBe('off');
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('follows the position, then draws how far it is once released, and stops with the owner', () => {
    const { wrapper, map, position, onPosition } = mountFollowing(true);

    position.toggle();
    expect(position.following.value).toBe('waiting');
    fix(6.85, 45.9);
    expect(position.following.value).toBe('centred');
    expect(onPosition).toHaveBeenCalledTimes(1);
    expect(marker()).toMatchObject({ lngLat: [6.85, 45.9], added: true });

    // moved by hand: no longer centred, the line from the centre of the map to the dot
    position.release();
    const cameras = map.cameras.length;
    fix(6.851, 45.9);
    expect(map.cameras).toHaveLength(cameras);
    expect(position.following.value).toBe('moved');
    expect(position.line.value).toMatchObject({ x1: expect.closeTo(6800), y1: 45900, distance: '3,9 km' });

    wrapper.unmount();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(1);
    expect(marker()?.removed).toBe(true);
  });
});
