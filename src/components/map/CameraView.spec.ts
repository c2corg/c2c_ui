import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CameraView from './CameraView.vue';
import type { Waypoint } from './panorama-peaks';

const { client, peaks } = vi.hoisted(() => ({
  client: { requestSkyline: vi.fn(), requestSeenTrack: vi.fn(), requestSeenPeaks: vi.fn() },
  peaks: { fetchPeaks: vi.fn() },
}));
vi.mock('./panorama-client', () => client);
vi.mock('./panorama-peaks', async (importOriginal) => ({ ...(await importOriginal<object>()), ...peaks }));

// metres to the north of a point, in degrees of latitude
const north = (metres: number) => metres / 111_195;
const HERE: [number, number] = [6.84, 45.93];
const skyline = (lon: number, lat: number) => ({ lon, lat, eye: 2527, columns: 4, skyline: new Float32Array(4) });

const mountView = (position: [number, number] = HERE, lines: [number, number][][] = [], waypoints: Waypoint[] = []) =>
  mount(CameraView, {
    props: { position, lines, waypoints },
    attachTo: document.body,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'en' } } as never },
      stubs: { FaIcon: true, IconWaypointType: true },
    },
  });

describe('CameraView', () => {
  beforeEach(() => {
    // no camera, no sensors (jsdom): what the view does with the terrain is what is tested
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    );
    // a screen of 400 × 800 (the drags turn the view by the focal length of the screen)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    HTMLElement.prototype.setPointerCapture = () => undefined;
    client.requestSkyline.mockImplementation(({ lon, lat }: { lon: number; lat: number }) =>
      Promise.resolve(skyline(lon, lat))
    );
    client.requestSeenTrack.mockResolvedValue(null);
    client.requestSeenPeaks.mockResolvedValue([]);
    peaks.fetchPeaks.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
    // the field fitted by a pinch: not for the next test
    localStorage.removeItem('camera-view-field');
    document.body.innerHTML = '';
  });

  it('names the peaks even when the line of the document could not be placed', async () => {
    client.requestSeenTrack.mockRejectedValue(new Error('worker'));
    const wrapper = mountView(HERE, [
      [
        [6.85, 45.9],
        [6.86, 45.91],
      ],
    ]);
    await flushPromises();

    expect(client.requestSeenTrack).toHaveBeenCalled();
    expect(client.requestSeenPeaks).toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('The terrain around you could not be read');
    expect(wrapper.find('.camera-view-loading').exists()).toBe(false);
    wrapper.unmount();
  });

  it('marks the waypoints of the route, hidden ones too, until they are hidden on the device', async () => {
    // a hut of the route (its point in the projection of the API), and one without a point
    const hut = {
      document_id: 7,
      waypoint_type: 'hut',
      elevation: 2700,
      locales: [{ title: 'Refuge' }],
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [761_434, 5_768_543] }) },
    };
    const wrapper = mountView(HERE, [], [hut, { document_id: 8, locales: [{ title: 'Nowhere' }] }]);
    await flushPromises();
    const [asked, hidden] = client.requestSeenPeaks.mock.calls.find(([, all]) => all === true)!;
    expect(hidden).toBe(true);
    expect(asked).toEqual([expect.objectContaining({ id: 7, title: 'Refuge', type: 'hut', elevation: 2700 })]);

    const button = wrapper.find('.camera-view-waypoints');
    expect(button.attributes('aria-pressed')).toBe('true');
    await button.trigger('click');
    expect(button.attributes('aria-pressed')).toBe('false');
    expect(localStorage.getItem('camera-view-waypoints')).toBe('false');
    wrapper.unmount();
    // hidden at the next opening too
    const again = mountView(HERE, [], [hut]);
    await flushPromises();
    expect(again.find('.camera-view-waypoints').attributes('aria-pressed')).toBe('false');
    again.unmount();
    localStorage.removeItem('camera-view-waypoints');
  });

  it('places the lines and the waypoints of another document on the same terrain', async () => {
    const line: [number, number][][] = [
      [
        [6.85, 45.9],
        [6.86, 45.91],
      ],
    ];
    const wrapper = mountView(HERE, line);
    await flushPromises();
    expect(client.requestSeenTrack).toHaveBeenCalledTimes(1);

    const hut = {
      document_id: 7,
      locales: [{ title: 'Refuge' }],
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [761_434, 5_768_543] }) },
    };
    await wrapper.setProps({ lines: [[...line[0]].reverse()], waypoints: [hut] });
    await flushPromises();
    // the terrain not read again
    expect(client.requestSkyline).toHaveBeenCalledTimes(1);
    expect(client.requestSeenTrack).toHaveBeenCalledTimes(2);
    expect(client.requestSeenPeaks.mock.calls.at(-1)).toEqual([[expect.objectContaining({ id: 7 })], true]);
    wrapper.unmount();
  });

  it('drops the line of the last document answered while the terrain is still loading', async () => {
    const line: [number, number][][] = [
      [
        [6.85, 45.9],
        [6.86, 45.91],
      ],
    ];
    let answer: (track: unknown) => void = () => undefined;
    client.requestSeenTrack.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    // the names still asked: still loading
    peaks.fetchPeaks.mockReturnValue(new Promise(() => undefined));
    const wrapper = mountView(HERE, line);
    await flushPromises();
    expect(client.requestSeenTrack).toHaveBeenCalledTimes(1);

    // another document meanwhile, without lines: the line of the first one, answered late, not drawn
    await wrapper.setProps({ lines: [] });
    answer({ points: [], seen: [] });
    await flushPromises();
    expect((wrapper.vm as unknown as { track: unknown }).track).toBeNull();
    wrapper.unmount();
  });

  it('drops the line placed on the last terrain, answered once the next one is read', async () => {
    const line: [number, number][][] = [
      [
        [6.85, 45.9],
        [6.86, 45.91],
      ],
    ];
    const wrapper = mountView(HERE, line);
    await flushPromises();
    const view = () => (wrapper.vm as unknown as { track: { points: string } | null }).track;

    // moved far: the terrain read again, held
    let read: (result: unknown) => void = () => undefined;
    client.requestSkyline.mockImplementationOnce(({ lon, lat }: { lon: number; lat: number }) => {
      return new Promise((resolve) => (read = () => resolve(skyline(lon, lat))));
    });
    await wrapper.setProps({ position: [HERE[0], HERE[1] + north(600)] });
    // another document meanwhile: placed on the last terrain, answered late
    let late: (track: unknown) => void = () => undefined;
    client.requestSeenTrack.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    await wrapper.setProps({ lines: [[...line[0]].reverse()] });
    // the new terrain, its line placed
    client.requestSeenTrack.mockResolvedValueOnce({ points: 'new terrain' });
    read(undefined);
    await flushPromises();
    expect(view()?.points).toBe('new terrain');

    late({ points: 'last terrain' });
    await flushPromises();
    expect(view()?.points).toBe('new terrain');
    wrapper.unmount();
  });

  it('closes the sheet of a waypoint of the last route, not that of a name of the terrain', async () => {
    const named = { id: 9, title: 'Pointe', type: 'summit' };
    client.requestSeenPeaks.mockImplementation((_, all?: boolean) => Promise.resolve(all ? [] : [named]));
    const wrapper = mountView();
    await flushPromises();
    const vm = wrapper.vm as unknown as { selected: { id: number } | null };

    // a hut of the route tapped, then another route
    vm.selected = { id: 7 };
    await wrapper.setProps({ lines: [[[6.85, 45.9]]] });
    expect(vm.selected).toBeNull();

    // a name of the terrain tapped: still there on the same terrain
    vm.selected = named;
    await wrapper.setProps({ lines: [] });
    expect(vm.selected).toEqual(named);
    wrapper.unmount();
  });

  it('gives up the names after a while, and reads the terrain again where the device moved to meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      peaks.fetchPeaks.mockReturnValue(new Promise(() => undefined));
      const wrapper = mountView();
      await flushPromises();
      expect(wrapper.find('.camera-view-loading').exists()).toBe(true);
      await wrapper.setProps({ position: [HERE[0], HERE[1] + north(600)] });
      await flushPromises();
      expect(client.requestSkyline).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(20_000);
      await flushPromises();
      expect(client.requestSkyline).toHaveBeenCalledTimes(2);
      expect(client.requestSkyline.mock.calls[1][0]).toMatchObject({ lat: HERE[1] + north(600) });
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts the time given to the names from when they are asked, not from when the terrain is read', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      peaks.fetchPeaks.mockReturnValue(new Promise(() => undefined));
      let finish: () => void = () => undefined;
      client.requestSkyline.mockImplementationOnce(
        ({ lon, lat }: { lon: number; lat: number }) =>
          new Promise((resolve) => (finish = () => resolve(skyline(lon, lat))))
      );
      const wrapper = mountView();
      await flushPromises();
      await wrapper.setProps({ position: [HERE[0], HERE[1] + north(600)] });
      // the terrain read in 30 s: the names given up meanwhile, the terrain read again at once
      vi.advanceTimersByTime(30_000);
      finish();
      await flushPromises();
      expect(client.requestSkyline).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the camera could not be played, and lets it go', async () => {
    const stop = vi.fn();
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop }] }) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('NotAllowedError'));
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.text()).toContain('The camera could not be started.');
    expect(stop).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('marks no waypoint, and offers no button, without a route', async () => {
    const wrapper = mountView();
    await flushPromises();
    expect(client.requestSeenPeaks.mock.calls.some(([, all]) => all === true)).toBe(false);
    expect(wrapper.find('.camera-view-waypoints').exists()).toBe(false);
    wrapper.unmount();
  });

  it('reads the terrain again far from where it was last asked, not at each position after a failure', async () => {
    const wrapper = mountView();
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(1);

    // 600 m away: read again, and that fails
    client.requestSkyline.mockRejectedValue(new Error('network'));
    await wrapper.setProps({ position: [HERE[0], HERE[1] + north(600)] });
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('The terrain around you could not be read');

    // 100 m further: not again
    await wrapper.setProps({ position: [HERE[0], HERE[1] + north(700)] });
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(2);

    // 600 m from the failed try: again
    await wrapper.setProps({ position: [HERE[0], HERE[1] + north(1200)] });
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(3);
    wrapper.unmount();
  });

  it('reads the terrain again from where the device moved to while it was read', async () => {
    let finish: () => void = () => undefined;
    client.requestSkyline.mockImplementationOnce(
      ({ lon, lat }: { lon: number; lat: number }) =>
        new Promise((resolve) => (finish = () => resolve(skyline(lon, lat))))
    );
    const wrapper = mountView();
    await flushPromises();
    // 600 m away while it is read: not read again meanwhile
    const moved: [number, number] = [HERE[0], HERE[1] + north(600)];
    await wrapper.setProps({ position: moved });
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(1);

    finish();
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(2);
    expect(client.requestSkyline.mock.calls[1][0]).toMatchObject({ lon: moved[0], lat: moved[1] });
    wrapper.unmount();
  });

  it('asks again later when the first reading failed', async () => {
    client.requestSkyline.mockRejectedValueOnce(new Error('network'));
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.text()).toContain('The terrain around you could not be read');

    await wrapper.setProps({ position: [HERE[0], HERE[1] + north(600)] });
    await flushPromises();
    expect(client.requestSkyline).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).not.toContain('The terrain around you could not be read');
    wrapper.unmount();
  });

  it('lines up the tilt by a drag up or down, the compass by a drag across, not both at once', async () => {
    const wrapper = mountView();
    await flushPromises();
    const canvas = wrapper.find('.camera-view-canvas').element;
    const drag = (points: [number, number][]) => {
      points.forEach(([clientX, clientY], i) => {
        const type = i === 0 ? 'pointerdown' : i === points.length - 1 ? 'pointerup' : 'pointermove';
        const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        canvas.dispatchEvent(event);
      });
    };
    // down, a little to the right: the tilt only (the names down, as if the camera looked up)
    drag([
      [200, 400],
      [202, 420],
      [204, 440],
      [204, 440],
    ]);
    await flushPromises();
    const card = () => wrapper.find('.camera-view-align').text();
    expect(card()).toContain('Tilt corrected upwards:');
    expect(card()).not.toContain('Compass corrected');

    // across: the compass, the tilt as it was
    drag([
      [200, 400],
      [260, 404],
      [300, 404],
    ]);
    await flushPromises();
    expect(card()).toContain('Compass corrected to the left:');
    expect(card()).toContain('Tilt corrected upwards:');
    wrapper.unmount();

    // kept for the next opening, until back to the compass
    const again = mountView();
    await flushPromises();
    await again.find('.camera-view-chip').trigger('click');
    expect(again.find('.camera-view-align').text()).toContain('Tilt corrected upwards:');
    await again.find('.camera-view-align .button:not(.is-primary)').trigger('click');
    await again.find('.camera-view-chip').trigger('click');
    expect(again.find('.camera-view-align').text()).not.toContain('corrected');
    again.unmount();
  });

  it('lines up nothing with the finger left after a pinch', async () => {
    const wrapper = mountView();
    await flushPromises();
    const canvas = wrapper.find('.camera-view-canvas').element;
    const pointer = (type: string, id: number, clientX: number, clientY: number) => {
      const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: id });
      canvas.dispatchEvent(event);
    };
    // two fingers spread apart, one lifted, the other moved down, then lifted
    pointer('pointerdown', 1, 200, 400);
    pointer('pointerdown', 2, 200, 500);
    pointer('pointermove', 2, 200, 560);
    pointer('pointermove', 1, 200, 340);
    pointer('pointerup', 2, 200, 560);
    pointer('pointermove', 1, 200, 380);
    pointer('pointermove', 1, 200, 440);
    pointer('pointerup', 1, 200, 440);
    await flushPromises();
    await wrapper.find('.camera-view-chip').trigger('click');
    expect(wrapper.find('.camera-view-align').text()).not.toContain('Tilt corrected');

    // a second finger put down and lifted at once, then the first one moved down: nothing either
    pointer('pointerdown', 4, 200, 400);
    pointer('pointerdown', 5, 250, 400);
    pointer('pointerup', 5, 250, 400);
    pointer('pointermove', 4, 200, 430);
    pointer('pointermove', 4, 200, 470);
    pointer('pointerup', 4, 200, 470);
    await flushPromises();
    expect(wrapper.find('.camera-view-align').text()).not.toContain('Tilt corrected');

    // a new drag with one finger lines up the tilt again
    pointer('pointerdown', 3, 200, 400);
    pointer('pointermove', 3, 200, 430);
    pointer('pointermove', 3, 200, 460);
    pointer('pointerup', 3, 200, 460);
    await flushPromises();
    expect(wrapper.find('.camera-view-align').text()).toContain('Tilt corrected upwards:');
    await wrapper.find('.camera-view-align .button:not(.is-primary)').trigger('click');
    wrapper.unmount();
  });

  it('keeps the compass lined up by hand for the next openings around there, not far from there', async () => {
    const wrapper = mountView();
    await flushPromises();
    // jsdom has no PointerEvent: a mouse event with the id of a pointer
    const canvas = wrapper.find('.camera-view-canvas').element;
    const pointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { clientX, clientY: 400, bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      canvas.dispatchEvent(event);
    };
    pointer('pointerdown', 100);
    pointer('pointermove', 200);
    pointer('pointerup', 200);
    await flushPromises();
    // dragged to the right: the camera as if turned to the left
    expect(wrapper.find('.camera-view-align').text()).toContain('Compass corrected to the left:');
    wrapper.unmount();

    // opened again 1 km away: lined up as before
    const again = mountView([HERE[0], HERE[1] + north(1000)]);
    await flushPromises();
    await again.find('.camera-view-chip').trigger('click');
    expect(again.find('.camera-view-align').text()).toContain('Compass corrected to the left:');
    again.unmount();

    // 10 km away: the compass as it is
    const far = mountView([HERE[0], HERE[1] + north(10_000)]);
    await flushPromises();
    await far.find('.camera-view-chip').trigger('click');
    expect(far.find('.camera-view-align').text()).not.toContain('Compass corrected');
    far.unmount();
  });

  it('follows the gyroscope, not the compass, once lined up by hand, until back to the compass', async () => {
    vi.stubGlobal('DeviceOrientationEvent', class {});
    // nothing drawn (no canvas in jsdom): where the camera looks is read
    vi.stubGlobal('requestAnimationFrame', () => 1);
    // far from where earlier tests lined up
    const wrapper = mountView([HERE[0], HERE[1] + north(50_000)]);
    await flushPromises();
    const sense = (type: string, alpha: number) => {
      const event = Object.assign(new Event(type), {
        alpha,
        beta: 90,
        gamma: 0,
        absolute: type !== 'deviceorientation',
      });
      // read a few times: smoothed
      for (let i = 0; i < 40; i++) window.dispatchEvent(event);
    };
    // where the camera looks, in degrees from the north
    const heading = () => {
      const { forward } = (wrapper.vm as unknown as { currentView: () => { forward: number[] } }).currentView();
      return Math.round(((Math.atan2(forward[0]!, forward[1]!) * 180) / Math.PI + 360) % 360);
    };
    sense('deviceorientationabsolute', 100);
    // the gyroscope, its north anywhere
    sense('deviceorientation', 40);
    const before = heading();
    // the compass drifts: followed, not lined up yet
    sense('deviceorientationabsolute', 110);
    expect(heading()).toBe((before + 350) % 360);

    // lined up by a drag across
    const canvas = wrapper.find('.camera-view-canvas').element;
    for (const [type, clientX] of [
      ['pointerdown', 100],
      ['pointermove', 150],
      ['pointerup', 150],
    ] as const) {
      const event = new MouseEvent(type, { clientX, clientY: 400, bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      canvas.dispatchEvent(event);
    }
    const lined = heading();
    // the compass drifts again: no longer followed
    sense('deviceorientationabsolute', 130);
    expect(heading()).toBe(lined);
    // the device turned by 10°: followed by the gyroscope
    sense('deviceorientation', 30);
    expect(heading()).toBe((lined + 10) % 360);

    // back to the compass: followed again, without the hand
    await flushPromises();
    await wrapper.find('.camera-view-align .button:not(.is-primary)').trigger('click');
    expect(heading()).toBe((before + 330) % 360);
    wrapper.unmount();
  });

  it('goes on to the last reading of the gyroscope without more events (none while the device is still)', async () => {
    vi.stubGlobal('DeviceOrientationEvent', class {});
    vi.stubGlobal('requestAnimationFrame', () => 1);
    const wrapper = mountView([HERE[0], HERE[1] + north(60_000)]);
    await flushPromises();
    const vm = wrapper.vm as unknown as { currentView: () => { forward: number[] }; settle: () => boolean };
    const sense = (type: string, alpha: number, times = 40) => {
      const event = Object.assign(new Event(type), {
        alpha,
        beta: 90,
        gamma: 0,
        absolute: type !== 'deviceorientation',
      });
      for (let i = 0; i < times; i++) window.dispatchEvent(event);
    };
    const heading = () => {
      const { forward } = vm.currentView();
      return ((Math.atan2(forward[0]!, forward[1]!) * 180) / Math.PI + 360) % 360;
    };
    sense('deviceorientationabsolute', 100);
    sense('deviceorientation', 40);
    // lined up by a drag across
    const canvas = wrapper.find('.camera-view-canvas').element;
    for (const [type, clientX] of [
      ['pointerdown', 100],
      ['pointermove', 150],
      ['pointerup', 150],
    ] as const) {
      const event = new MouseEvent(type, { clientX, clientY: 400, bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      canvas.dispatchEvent(event);
    }
    const lined = heading();
    // the last event of a turn of 1°: smoothed, part of the way
    sense('deviceorientation', 39, 1);
    expect(Math.abs(heading() - lined - 1)).toBeGreaterThan(0.2);
    // the frames go on to it
    let frames = 0;
    while (vm.settle() && frames < 100) frames++;
    expect(heading() - lined).toBeCloseTo(1, 2);
    expect(vm.settle()).toBe(false);
    wrapper.unmount();
  });

  it('turns the screen with the device in full screen, and lets it go when closed', async () => {
    const lock = vi.fn().mockResolvedValue(undefined);
    const unlock = vi.fn();
    const orientation = { angle: 0, lock, unlock, addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(screen, 'orientation', { value: orientation, configurable: true });
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
    try {
      const wrapper = mountView();
      await flushPromises();
      expect(lock).toHaveBeenCalledWith('any');
      wrapper.unmount();
      expect(unlock).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(screen, 'orientation');
      Reflect.deleteProperty(document, 'fullscreenElement');
    }
  });

  it('asks to turn the screen when the device is held sideways on a screen that did not turn', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      vi.stubGlobal('DeviceOrientationEvent', class {});
      vi.stubGlobal('requestAnimationFrame', () => 1);
      // a camera: no message of its own
      vi.stubGlobal('navigator', {
        ...navigator,
        mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [] }) },
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      const wrapper = mountView([HERE[0], HERE[1] + north(70_000)]);
      await flushPromises();
      const vm = wrapper.vm as unknown as { currentView: () => object; checkSideways: (view: object) => void };
      const hold = async (beta: number, gamma: number) => {
        const event = Object.assign(new Event('deviceorientationabsolute'), { alpha: 0, beta, gamma, absolute: true });
        for (let i = 0; i < 40; i++) window.dispatchEvent(event);
        vm.checkSideways(vm.currentView());
        vi.advanceTimersByTime(1_000);
        await flushPromises();
      };
      const asked = () => wrapper.text().includes('Turn on the rotation of the screen');
      await hold(90, 0);
      expect(asked()).toBe(false);
      // held sideways, the screen upright still
      await hold(0, -90);
      expect(asked()).toBe(true);
      await hold(90, 0);
      expect(asked()).toBe(false);
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('keeps no correction by a gesture that lined up nothing', () => {
    const pointerOn = (wrapper: ReturnType<typeof mountView>) => {
      const canvas = wrapper.find('.camera-view-canvas').element;
      return (type: string, id: number, clientX: number, clientY: number) => {
        const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
        Object.defineProperty(event, 'pointerId', { value: id });
        canvas.dispatchEvent(event);
      };
    };
    // the tilt lined up as far as it goes, here
    const lineUp = async () => {
      const wrapper = mountView();
      await flushPromises();
      const pointer = pointerOn(wrapper);
      pointer('pointerdown', 1, 200, 0);
      pointer('pointermove', 1, 200, 400);
      pointer('pointermove', 1, 200, 4000);
      pointer('pointerup', 1, 200, 4000);
      await flushPromises();
      expect(wrapper.find('.camera-view-align').text()).toContain('Tilt corrected upwards:');
      wrapper.unmount();
    };
    // 3 km from here, 1.5 km from where the gesture was: lined up only if the gesture kept it there
    const keptFurther = async () => {
      const far = mountView([HERE[0], HERE[1] + north(3000)]);
      await flushPromises();
      await far.find('.camera-view-chip').trigger('click');
      const text = far.find('.camera-view-align').text();
      far.unmount();
      // back to the compass for the next tests
      const here = mountView();
      await flushPromises();
      await here.find('.camera-view-chip').trigger('click');
      await here.find('.camera-view-align .button:not(.is-primary)').trigger('click');
      here.unmount();
      return text.includes('corrected');
    };

    it('a drag against the limit of the tilt', async () => {
      await lineUp();
      const wrapper = mountView([HERE[0], HERE[1] + north(1500)]);
      await flushPromises();
      const pointer = pointerOn(wrapper);
      pointer('pointerdown', 1, 200, 400);
      pointer('pointermove', 1, 200, 430);
      pointer('pointermove', 1, 200, 600);
      pointer('pointerup', 1, 200, 600);
      wrapper.unmount();
      expect(await keptFurther()).toBe(false);
    });

    it('a pinch after a cancelled drag', async () => {
      await lineUp();
      const wrapper = mountView([HERE[0], HERE[1] + north(1500)]);
      await flushPromises();
      const pointer = pointerOn(wrapper);
      // dragged up then cancelled (taken by the system): not kept
      pointer('pointerdown', 1, 200, 400);
      pointer('pointermove', 1, 200, 390);
      pointer('pointermove', 1, 200, 380);
      pointer('pointercancel', 1, 200, 380);
      // a pinch
      pointer('pointerdown', 2, 200, 400);
      pointer('pointerdown', 3, 200, 500);
      pointer('pointermove', 3, 200, 560);
      pointer('pointerup', 3, 200, 560);
      pointer('pointerup', 2, 200, 400);
      wrapper.unmount();
      expect(await keptFurther()).toBe(false);
    });

    it('a pinch after a drag ended by a second finger, cancelled, and the first lifted still', async () => {
      await lineUp();
      const wrapper = mountView([HERE[0], HERE[1] + north(1500)]);
      await flushPromises();
      const pointer = pointerOn(wrapper);
      pointer('pointerdown', 1, 200, 400);
      pointer('pointermove', 1, 200, 390);
      pointer('pointermove', 1, 200, 380);
      pointer('pointerdown', 2, 300, 400);
      pointer('pointercancel', 2, 300, 400);
      pointer('pointerup', 1, 200, 380);
      // a pinch
      pointer('pointerdown', 3, 200, 400);
      pointer('pointerdown', 4, 200, 500);
      pointer('pointermove', 4, 200, 560);
      pointer('pointerup', 4, 200, 560);
      pointer('pointerup', 3, 200, 400);
      wrapper.unmount();
      expect(await keptFurther()).toBe(false);
    });
  });
});
