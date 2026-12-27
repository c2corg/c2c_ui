import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import CameraView from './CameraView.vue';
import { cameraFrame, orientationQuaternion } from './panorama-camera';
import type { Waypoint } from './panorama-peaks';

import { useAppSettingsStore } from '@/stores/app-settings';

const { client, peaks } = vi.hoisted(() => ({
  client: {
    requestSkyline: vi.fn(),
    requestSeenTrack: vi.fn(),
    requestSeenPeaks: vi.fn(),
    requestTerrainSheet: vi.fn(),
  },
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

// jsdom has no PointerEvent: a mouse event with the id of a pointer, on the canvas of the view
const pointerOn = (wrapper: ReturnType<typeof mountView>) => {
  const canvas = wrapper.find('.camera-view-canvas').element;
  return (type: string, id: number, clientX: number, clientY: number) => {
    const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: id });
    canvas.dispatchEvent(event);
  };
};

// what the hand lined up (radians), and what is kept of it for the next openings
type Lined = { handTurn: number; handTilt: number; kept: object | null };
const lined = (wrapper: ReturnType<typeof mountView>) => wrapper.vm as unknown as Lined;
const forget = () => {
  const wrapper = mountView();
  lined(wrapper).kept = null;
  wrapper.unmount();
};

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
    client.requestTerrainSheet.mockResolvedValue(null);
    peaks.fetchPeaks.mockResolvedValue([]);
  });
  afterEach(() => {
    forget();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
    // the field fitted by a pinch: not for the next test
    localStorage.removeItem('camera-view-field');
    localStorage.removeItem('camera-view-help');
    document.body.innerHTML = '';
  });

  it('closes with its button, and when the app or the browser is hidden', async () => {
    const wrapper = mountView();
    await flushPromises();
    await wrapper.find('.camera-view-close').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
    // never in a small window over the home screen, else closed
    const video = wrapper.find('.camera-view-video');
    expect(video.attributes()).toHaveProperty('disablepictureinpicture');
    await video.trigger('enterpictureinpicture');
    expect(wrapper.emitted('close')).toHaveLength(2);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    try {
      // back in view: still open
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(wrapper.emitted('close')).toHaveLength(2);
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(wrapper.emitted('close')).toHaveLength(3);
      // closed: hidden no more listened to
      const removed = vi.spyOn(document, 'removeEventListener');
      wrapper.unmount();
      expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    } finally {
      visibility.mockRestore();
    }
  });

  it('closes the sheet of a summit first on Escape, then the view', async () => {
    const wrapper = mountView();
    await flushPromises();
    const vm = wrapper.vm as unknown as { selected: object | null; stepBack: () => boolean };
    const peak = { id: 7, title: 'Peak', type: 'summit', elevation: 3000, azimuth: 0, angle: 0, distance: 900 };
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    vm.selected = peak;
    await nextTick();
    escape();
    expect(vm.selected).toBeNull();
    expect(wrapper.emitted('close')).toBeUndefined();
    await nextTick();
    escape();
    expect(wrapper.emitted('close')).toHaveLength(1);
    // what the map asks when Escape leaves the full screen
    vm.selected = peak;
    expect(vm.stepBack()).toBe(true);
    expect(vm.stepBack()).toBe(false);
    wrapper.unmount();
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

  describe('offers the zooms the device has', () => {
    type Track = { stop: () => void } & Record<string, unknown>;
    const camera = (tracks: Record<string, Track>, devices: object[] = []) => {
      const getUserMedia = vi.fn(({ video }: { video: { deviceId?: { exact: string } } }) =>
        Promise.resolve({ getTracks: () => [tracks[video.deviceId?.exact ?? 'main']] })
      );
      vi.stubGlobal('navigator', {
        ...navigator,
        mediaDevices: { getUserMedia, enumerateDevices: () => Promise.resolve(devices) },
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      return getUserMedia;
    };
    const stops = (wrapper: ReturnType<typeof mountView>) =>
      wrapper.findAll('.camera-view-zoom-stop').map((button) => button.text());
    const pressed = (wrapper: ReturnType<typeof mountView>) =>
      wrapper.find('.camera-view-zoom-stop[aria-pressed="true"]').text();

    it('zooms the track of the camera, up to its most', async () => {
      let zoom = 1;
      const applyConstraints = vi.fn(({ advanced }: { advanced: { zoom: number }[] }) => {
        zoom = advanced[0].zoom;
        return Promise.resolve();
      });
      const main = {
        stop: vi.fn(),
        getCapabilities: () => ({ zoom: { min: 1, max: 8 } }),
        getSettings: () => ({ zoom }),
        applyConstraints,
      };
      const getUserMedia = camera({ main });
      const wrapper = mountView();
      await flushPromises();
      expect(stops(wrapper)).toEqual(['1×', '2×', '5×']);
      expect(pressed(wrapper)).toBe('1×');

      await wrapper.findAll('.camera-view-zoom-stop')[2].trigger('click');
      await flushPromises();
      expect(applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ zoom: 5 }] });
      expect(pressed(wrapper)).toBe('5×');
      // the same camera, zoomed: not opened again
      expect(getUserMedia).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it('opens the telephoto lens, and the main camera again', async () => {
      const [main, tele] = [{ stop: vi.fn() }, { stop: vi.fn() }];
      const getUserMedia = camera({ main, tele }, [
        { kind: 'videoinput', label: 'Back Camera', deviceId: 'main' },
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      expect(stops(wrapper)).toEqual(['1×', 'Tele']);

      await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      await flushPromises();
      expect(main.stop).toHaveBeenCalled();
      expect(getUserMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'tele' } }) })
      );
      expect(pressed(wrapper)).toBe('Tele');

      await wrapper.findAll('.camera-view-zoom-stop')[0].trigger('click');
      await flushPromises();
      expect(tele.stop).toHaveBeenCalled();
      expect(getUserMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) })
      );
      expect(pressed(wrapper)).toBe('1×');
      wrapper.unmount();
    });

    it('tells for a while how to fit the telephoto lens, while its field is not fitted', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      camera({ main: { stop: vi.fn() }, tele: { stop: vi.fn() } }, [
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      const tele = () => wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      expect(wrapper.find('.camera-view-hint').exists()).toBe(false);
      await tele();
      await flushPromises();
      expect(wrapper.find('.camera-view-hint').exists()).toBe(true);
      vi.advanceTimersByTime(6_000);
      await flushPromises();
      expect(wrapper.find('.camera-view-hint').exists()).toBe(false);

      // again at the next opening of the lens; a tap opens the drawing of the gestures
      await wrapper.findAll('.camera-view-zoom-stop')[0].trigger('click');
      await flushPromises();
      expect(wrapper.find('.camera-view-hint').exists()).toBe(false);
      await tele();
      await flushPromises();
      await wrapper.find('.camera-view-hint').trigger('click');
      expect(wrapper.find('.camera-view-hint').exists()).toBe(false);
      expect(wrapper.find('.camera-help').exists()).toBe(true);

      // a pinch fits it: no more hint
      const pointer = pointerOn(wrapper);
      pointer('pointerdown', 1, 200, 400);
      pointer('pointerdown', 2, 200, 500);
      pointer('pointermove', 2, 200, 530);
      pointer('pointermove', 2, 200, 560);
      pointer('pointerup', 2, 200, 560);
      pointer('pointerup', 1, 200, 400);
      expect(localStorage.getItem('camera-view-field-tele')).not.toBeNull();
      await flushPromises();
      // its button says its zoom at once
      expect(stops(wrapper)[1]).toMatch(/^[\d.]+×$/);
      await wrapper.findAll('.camera-view-zoom-stop')[0].trigger('click');
      await flushPromises();
      await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      await flushPromises();
      expect(wrapper.find('.camera-view-hint').exists()).toBe(false);
      localStorage.removeItem('camera-view-field-tele');
      vi.useRealTimers();
      wrapper.unmount();
    });

    it('names the telephoto lens by its zoom once its field is fitted', async () => {
      // a field of 24° against the 62° of the main camera: a lens of 3×
      localStorage.setItem('camera-view-field-tele', String((24 * Math.PI) / 180));
      camera({ main: { stop: vi.fn() } }, [{ kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' }]);
      const wrapper = mountView();
      await flushPromises();
      expect(stops(wrapper)).toEqual(['1×', '3×']);
      localStorage.removeItem('camera-view-field-tele');
      wrapper.unmount();
    });

    it('fits a telephoto lens of 5×, narrower than the main camera goes', async () => {
      camera({ main: { stop: vi.fn() }, tele: { stop: vi.fn() } }, [
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      await flushPromises();
      const pointer = pointerOn(wrapper);
      pointer('pointerdown', 1, 200, 200);
      pointer('pointerdown', 2, 200, 500);
      pointer('pointermove', 2, 200, 500);
      // from the 3× it is taken for to 5×
      pointer('pointermove', 2, 200, 700);
      expect(stops(wrapper)).toEqual(['1×', 'Tele']);
      await flushPromises();
      expect(stops(wrapper)).toEqual(['1×', '5×']);
      localStorage.removeItem('camera-view-field-tele');
      wrapper.unmount();
    });

    it('applies the least zoom of the camera at its opening, and presses the zoom it has when one is refused', async () => {
      let zoom = 3;
      const applyConstraints = vi.fn(({ advanced }: { advanced: { zoom: number }[] }) => {
        if (advanced[0].zoom === 5) return Promise.reject(new Error('refused'));
        zoom = advanced[0].zoom;
        return Promise.resolve();
      });
      camera({
        main: {
          stop: vi.fn(),
          getCapabilities: () => ({ zoom: { min: 2, max: 8 } }),
          getSettings: () => ({ zoom }),
          applyConstraints,
        },
      });
      const wrapper = mountView();
      await flushPromises();
      expect(stops(wrapper)).toEqual(['2×', '5×']);
      expect(applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ zoom: 2 }] });
      const asked = applyConstraints.mock.calls.length;
      // refused: 2× still pressed, and 5× asked again at the next tap
      for (const taps of [1, 2]) {
        await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
        await flushPromises();
        expect(applyConstraints).toHaveBeenCalledTimes(asked + taps);
        expect(pressed(wrapper)).toBe('2×');
      }
      wrapper.unmount();
    });

    it('asks for the same main camera again, and hints at the telephoto lens only once open', async () => {
      const main = { stop: vi.fn(), getSettings: () => ({ deviceId: 'main' }) };
      const getUserMedia = camera({ main, tele: { stop: vi.fn() } }, [
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      const tap = async (index: number) => {
        await wrapper.findAll('.camera-view-zoom-stop')[index].trigger('click');
        await flushPromises();
      };
      const hint = () => wrapper.find('.camera-view-hint').exists();
      let open = () => {};
      getUserMedia.mockImplementationOnce(
        () => new Promise((resolve) => (open = () => resolve({ getTracks: () => [{ stop: vi.fn() }] })))
      );
      await tap(1);
      expect(hint()).toBe(false);
      open();
      await flushPromises();
      expect(hint()).toBe(true);

      getUserMedia.mockResolvedValueOnce({ getTracks: () => [main] });
      await tap(0);
      expect(getUserMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({ facingMode: { ideal: 'environment' }, deviceId: { ideal: 'main' } }),
        })
      );
      // a lens that does not open: no hint
      getUserMedia.mockRejectedValueOnce(new Error('busy'));
      await tap(1);
      expect(hint()).toBe(false);
      wrapper.unmount();
    });

    it('hints at the telephoto lens for its last opening only, tapped again while it opens', async () => {
      const getUserMedia = camera({ main: { stop: vi.fn() } }, [
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      const media = { getTracks: () => [{ stop: vi.fn() }] };
      const answers: (() => void)[] = [];
      getUserMedia.mockImplementation(() => new Promise((resolve) => answers.push(() => resolve(media))));
      for (const index of [1, 0, 1]) await wrapper.findAll('.camera-view-zoom-stop')[index].trigger('click');
      const hint = () => wrapper.find('.camera-view-hint').exists();
      // the last lens opened, its video not played yet: the first opening answers
      let played = () => {};
      vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(new Promise((resolve) => (played = resolve)));
      answers[2]();
      await flushPromises();
      answers[0]();
      await flushPromises();
      expect(hint()).toBe(false);
      played();
      await flushPromises();
      expect(hint()).toBe(true);
      wrapper.unmount();
    });

    it('writes the half of the zoom of a telephoto lens', async () => {
      localStorage.setItem('camera-view-field-tele', String((26 * Math.PI) / 180));
      camera({ main: { stop: vi.fn() } }, [{ kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' }]);
      const wrapper = mountView();
      await flushPromises();
      expect(stops(wrapper)).toEqual(['1×', '2.5×']);
      localStorage.removeItem('camera-view-field-tele');
      wrapper.unmount();
    });

    it('no longer tells that a lens failed once another one is open', async () => {
      const getUserMedia = camera({ main: { stop: vi.fn() } }, [
        { kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      getUserMedia.mockRejectedValueOnce(new Error('busy'));
      await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      await flushPromises();
      expect(wrapper.text()).toContain('The camera could not be started.');
      await wrapper.findAll('.camera-view-zoom-stop')[0].trigger('click');
      await flushPromises();
      expect(wrapper.text()).not.toContain('The camera could not be started.');
      wrapper.unmount();
    });

    it('offers no button without a zoom or a telephoto lens', async () => {
      camera({ main: { stop: vi.fn(), getCapabilities: () => ({}) } }, [
        { kind: 'videoinput', label: 'camera2 0, facing back', deviceId: 'main' },
      ]);
      const wrapper = mountView();
      await flushPromises();
      expect(wrapper.find('.camera-view-zoom').exists()).toBe(false);
      wrapper.unmount();
    });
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

  it('lines up the compass and the tilt at once by a drag, without a card nor a button', async () => {
    const wrapper = mountView();
    await flushPromises();
    const pointer = pointerOn(wrapper);
    const vm = wrapper.vm as unknown as Lined & { aligning: boolean };
    // to the right and down in one drag: the names follow both ways, as if the camera looked to the left and up
    pointer('pointerdown', 1, 200, 400);
    pointer('pointermove', 1, 230, 420);
    await flushPromises();
    expect(vm.aligning).toBe(true);
    pointer('pointermove', 1, 260, 440);
    pointer('pointerup', 1, 260, 440);
    await flushPromises();
    const { handTurn, handTilt } = vm;
    expect(handTurn).toBeLessThan(0);
    expect(handTilt).toBeGreaterThan(0);
    expect(-handTurn / handTilt).toBeCloseTo(60 / 40, 5);
    // the finger lifted: over, nothing to confirm
    expect(vm.aligning).toBe(false);
    expect(wrapper.find('.button').exists()).toBe(false);
    wrapper.unmount();

    // kept for the next opening
    const again = mountView();
    await flushPromises();
    expect(lined(again)).toMatchObject({ handTurn, handTilt });
    again.unmount();
  });

  it('tilts nothing by the small drift of a drag across, but follows one that goes on up or down', async () => {
    const wrapper = mountView();
    await flushPromises();
    const pointer = pointerOn(wrapper);
    // 200 px across, 30 px down on the way
    pointer('pointerdown', 1, 100, 400);
    for (let i = 1; i <= 10; i++) pointer('pointermove', 1, 100 + 20 * i, 400 + 3 * i);
    expect(lined(wrapper).handTurn).toBeLessThan(0);
    expect(lined(wrapper).handTilt).toBe(0);
    // then down in the same drag: tilted from there, without the drift before
    pointer('pointermove', 1, 300, 445);
    const { handTurn, handTilt } = lined(wrapper);
    expect(handTilt / -handTurn).toBeCloseTo(15 / 200, 5);
    pointer('pointerup', 1, 300, 445);
    // the next one across: the drift again ignored
    pointer('pointerdown', 1, 300, 400);
    for (let i = 1; i <= 5; i++) pointer('pointermove', 1, 300 - 20 * i, 400 + 3 * i);
    pointer('pointerup', 1, 200, 415);
    expect(lined(wrapper).handTilt).toBe(handTilt);
    wrapper.unmount();
  });

  it('lines up nothing with the finger left after a pinch', async () => {
    const wrapper = mountView();
    await flushPromises();
    const pointer = pointerOn(wrapper);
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
    expect(lined(wrapper).handTilt).toBe(0);

    // a second finger put down and lifted at once, then the first one moved down: nothing either
    pointer('pointerdown', 4, 200, 400);
    pointer('pointerdown', 5, 250, 400);
    pointer('pointerup', 5, 250, 400);
    pointer('pointermove', 4, 200, 430);
    pointer('pointermove', 4, 200, 470);
    pointer('pointerup', 4, 200, 470);
    await flushPromises();
    expect(lined(wrapper).handTilt).toBe(0);

    // a new drag with one finger lines up the tilt again
    pointer('pointerdown', 3, 200, 400);
    pointer('pointermove', 3, 200, 430);
    pointer('pointermove', 3, 200, 460);
    pointer('pointerup', 3, 200, 460);
    await flushPromises();
    expect(lined(wrapper).handTilt).toBeGreaterThan(0);
    wrapper.unmount();
  });

  it('keeps the compass lined up by hand for the next openings around there, not far from there', async () => {
    const wrapper = mountView();
    await flushPromises();
    const pointer = pointerOn(wrapper);
    pointer('pointerdown', 1, 100, 400);
    pointer('pointermove', 1, 200, 400);
    pointer('pointerup', 1, 200, 400);
    await flushPromises();
    // dragged to the right: the camera as if turned to the left
    expect(lined(wrapper).handTurn).toBeLessThan(0);
    wrapper.unmount();

    // opened again 1 km away: lined up as before
    const again = mountView([HERE[0], HERE[1] + north(1000)]);
    await flushPromises();
    expect(lined(again).handTurn).toBeLessThan(0);
    again.unmount();

    // 10 km away: the compass as it is
    const far = mountView([HERE[0], HERE[1] + north(10_000)]);
    await flushPromises();
    expect(lined(far).handTurn).toBe(0);
    far.unmount();
  });

  it('goes on to the last reading of the compass without more events (none while the device is still)', async () => {
    vi.stubGlobal('DeviceOrientationEvent', class {});
    vi.stubGlobal('requestAnimationFrame', () => 1);
    const wrapper = mountView([HERE[0], HERE[1] + north(60_000)]);
    await flushPromises();
    const vm = wrapper.vm as unknown as { currentView: () => { forward: number[] }; settle: () => boolean };
    const sense = (alpha: number, times = 40) => {
      const event = Object.assign(new Event('deviceorientationabsolute'), {
        alpha,
        beta: 90,
        gamma: 0,
        absolute: true,
      });
      for (let i = 0; i < times; i++) window.dispatchEvent(event);
    };
    const heading = () => {
      const { forward } = vm.currentView();
      return ((Math.atan2(forward[0]!, forward[1]!) * 180) / Math.PI + 360) % 360;
    };
    sense(100);
    const before = heading();
    // the last event of a turn of 1°: smoothed, part of the way
    sense(99, 1);
    expect(Math.abs(heading() - before - 1)).toBeGreaterThan(0.2);
    // the frames go on to it
    let frames = 0;
    while (vm.settle() && frames < 100) frames++;
    expect(heading() - before).toBeCloseTo(1, 2);
    expect(vm.settle()).toBe(false);
    wrapper.unmount();
  });

  describe('once lined up by hand, no longer follows the compass', () => {
    type Sensed = { currentView: () => { forward: number[] }; settle: () => boolean };
    const open = async () => {
      vi.stubGlobal('DeviceOrientationEvent', class {});
      vi.stubGlobal('requestAnimationFrame', () => 1);
      const wrapper = mountView();
      await flushPromises();
      const vm = wrapper.vm as unknown as Sensed;
      return {
        wrapper,
        // the azimuth of the camera (degrees), once the frames came to the last readings
        heading: () => {
          for (let i = 0; i < 1000 && vm.settle(); i++);
          const { forward } = vm.currentView();
          return ((Math.atan2(forward[0]!, forward[1]!) * 180) / Math.PI + 360) % 360;
        },
        drag: () => {
          const pointer = pointerOn(wrapper);
          pointer('pointerdown', 1, 200, 400);
          pointer('pointermove', 1, 230, 400);
          pointer('pointerup', 1, 230, 400);
        },
      };
    };
    const send = (type: string, azimuth: number, more: object) =>
      window.dispatchEvent(
        Object.assign(new Event(type), { alpha: (360 - azimuth) % 360, beta: 90, gamma: 0, ...more })
      );
    // the camera towards `azimuth` as the compass tells it, and `from` the unknown start of the relative orientation
    const android = (azimuth: number, error: number, from = 70) => {
      send('deviceorientation', (azimuth + from) % 360, { absolute: false });
      send('deviceorientationabsolute', azimuth + error, { absolute: true });
    };
    const ios = (azimuth: number, error: number) =>
      send('deviceorientation', (azimuth + 70) % 360, { webkitCompassHeading: azimuth + error });

    it.each([
      ['Android', android],
      ['iOS', ios],
    ])('%s', async (_, sense) => {
      const { wrapper, heading, drag } = await open();
      sense(100, 5);
      expect(heading()).toBeCloseTo(105, 1);
      // not lined up yet: the compass followed
      sense(100, 8);
      expect(heading()).toBeCloseTo(108, 1);
      drag();
      const lined = heading();
      expect(lined).toBeLessThan(107);
      // turned away and back, the error of the compass another one: where it was
      sense(160, -4);
      expect(heading()).toBeCloseTo(lined + 60, 1);
      sense(100, 2);
      expect(heading()).toBeCloseTo(lined, 1);
      wrapper.unmount();
    });

    it('with the relative orientation after the absolute one, the view where it was', async () => {
      const { wrapper, heading, drag } = await open();
      send('deviceorientationabsolute', 100, { absolute: true });
      drag();
      const lined = heading();
      send('deviceorientation', 170, { absolute: false });
      expect(heading()).toBeCloseTo(lined, 1);
      android(130, 9);
      expect(heading()).toBeCloseTo(lined + 30, 1);
      wrapper.unmount();
    });

    it('even its first reading, come after the drag: counted in what the hand lined up', async () => {
      const { wrapper, heading, drag } = await open();
      send('deviceorientation', 170, { absolute: false });
      drag();
      const view = heading();
      const { handTurn } = lined(wrapper);
      send('deviceorientationabsolute', 105, { absolute: true });
      expect(heading()).toBeCloseTo(view, 1);
      // from the relative 170° to the 105° of the compass
      expect(((lined(wrapper).handTurn - handTurn) * 180) / Math.PI).toBeCloseTo(65, 1);
      expect(lined(wrapper).kept).toMatchObject({ turn: lined(wrapper).handTurn });
      wrapper.unmount();
    });

    it('but follows it when nothing was there yet to line up', async () => {
      const { wrapper, heading, drag } = await open();
      drag();
      android(100, 5);
      const before = heading();
      android(100, 8);
      expect(heading()).toBeCloseTo(before + 3, 1);
      wrapper.unmount();
    });

    it('compares the absolute reading with the relative one that follows it too', async () => {
      const { wrapper, heading } = await open();
      android(100, 0);
      // the end of a turn of 10°: the absolute reading first, then the relative one, then nothing more
      send('deviceorientationabsolute', 110, { absolute: true });
      send('deviceorientation', 180, { absolute: false });
      expect(heading()).toBeCloseTo(110, 1);
      wrapper.unmount();
    });

    it('still turns with a device that only has the absolute orientation', async () => {
      const { wrapper, heading, drag } = await open();
      send('deviceorientation', 100, { absolute: true });
      drag();
      const lined = heading();
      send('deviceorientation', 130, { absolute: true });
      expect(heading()).toBeCloseTo(lined + 30, 1);
      wrapper.unmount();
    });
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

  describe('tells how to line up the view', () => {
    const setUp = async () => {
      vi.stubGlobal('DeviceOrientationEvent', class {});
      vi.stubGlobal('requestAnimationFrame', () => 1);
      const wrapper = mountView();
      await flushPromises();
      const vm = wrapper.vm as unknown as {
        followHelp: (view: object) => void;
        currentView: () => object;
        sensed: boolean;
      };
      // upright, turned to this direction
      const face = async (alpha: number) => {
        const event = Object.assign(new Event('deviceorientationabsolute'), {
          alpha,
          beta: 90,
          gamma: 0,
          absolute: true,
        });
        for (let i = 0; i < 40; i++) window.dispatchEvent(event);
        await flushPromises();
        vm.followHelp(vm.currentView());
        await flushPromises();
      };
      const drawing = () => wrapper.find('.camera-help').exists();
      const button = () => wrapper.find('.camera-view-help');
      return { wrapper, face, drawing, button, pointer: pointerOn(wrapper) };
    };

    it('without the buttons of the zoom over the drawing', async () => {
      const track = {
        stop: vi.fn(),
        getCapabilities: () => ({ zoom: { min: 1, max: 8 } }),
        getSettings: () => ({ zoom: 1 }),
        applyConstraints: () => Promise.resolve(),
      };
      vi.stubGlobal('navigator', {
        ...navigator,
        mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [track] }) },
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      const { wrapper, face, drawing, button, pointer } = await setUp();
      const zoom = () => wrapper.find('.camera-view-zoom').exists();
      expect(zoom()).toBe(true);
      await face(0);
      expect(drawing()).toBe(true);
      expect(zoom()).toBe(false);
      pointer('pointerdown', 1, 200, 400);
      pointer('pointerup', 1, 200, 400);
      await flushPromises();
      expect(zoom()).toBe(true);
      // shown again with its button
      await button().trigger('click');
      expect(zoom()).toBe(false);
      wrapper.unmount();
    });

    it('by itself the first time, then with its button until lined up', async () => {
      const { wrapper, face, drawing, button, pointer } = await setUp();
      // no line to line up before the orientation is known
      expect(drawing()).toBe(false);
      expect(button().exists()).toBe(false);
      await face(0);
      expect(drawing()).toBe(true);
      expect(button().exists()).toBe(false);

      // a tap hides it, the button shows it again
      pointer('pointerdown', 1, 200, 400);
      pointer('pointerup', 1, 200, 400);
      await flushPromises();
      expect(drawing()).toBe(false);
      await button().trigger('click');
      expect(drawing()).toBe(true);

      // a drag hides it and lines up at once: no longer offered
      pointer('pointerdown', 1, 200, 400);
      pointer('pointermove', 1, 240, 400);
      pointer('pointerup', 1, 240, 400);
      await flushPromises();
      expect(lined(wrapper).handTurn).toBeLessThan(0);
      expect(drawing()).toBe(false);
      expect(button().exists()).toBe(false);
      wrapper.unmount();

      // the next opening: the button only
      const again = await setUp();
      await again.face(0);
      expect(again.drawing()).toBe(false);
      expect(again.button().exists()).toBe(true);
      // a pinch lines up too
      again.pointer('pointerdown', 1, 200, 400);
      again.pointer('pointerdown', 2, 200, 500);
      again.pointer('pointermove', 2, 200, 540);
      again.pointer('pointermove', 2, 200, 560);
      again.pointer('pointerup', 2, 200, 560);
      again.pointer('pointerup', 1, 200, 400);
      await flushPromises();
      expect(again.button().exists()).toBe(false);
      again.wrapper.unmount();
    });

    it('until the device is turned far away, its button still there', async () => {
      const { wrapper, face, drawing, button } = await setUp();
      await face(350);
      await face(30);
      expect(drawing()).toBe(true);
      await face(85);
      expect(drawing()).toBe(false);
      expect(button().exists()).toBe(true);
      wrapper.unmount();
    });
  });

  describe('turns with the device held sideways on a screen that did not turn', () => {
    // the screen 400 × 800, the canvas 800 × 400 turned in it
    const turnedPointerOn = (wrapper: ReturnType<typeof mountView>) => {
      const canvas = wrapper.find('.camera-view-canvas').element;
      vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 800));
      Object.defineProperty(canvas, 'clientWidth', { value: 800 });
      Object.defineProperty(canvas, 'clientHeight', { value: 400 });
      return pointerOn(wrapper);
    };
    type View = { forward: number[]; right: number[]; up: number[] };
    const setUp = async () => {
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
      const vm = wrapper.vm as unknown as { currentView: () => View; checkTurn: (screen: View) => void; turn: number };
      const hold = async (beta: number, gamma: number, time = 1_000) => {
        const event = Object.assign(new Event('deviceorientationabsolute'), { alpha: 0, beta, gamma, absolute: true });
        for (let i = 0; i < 40; i++) window.dispatchEvent(event);
        // the frame of the screen, upright (as drawn)
        vm.checkTurn(cameraFrame(orientationQuaternion(0, beta, gamma), 0));
        vi.advanceTimersByTime(time);
        await flushPromises();
      };
      const layer = () => wrapper.find('.camera-view-layer');
      return { wrapper, vm, hold, layer };
    };

    it('turns the layer over the camera a quarter, the vertical up again', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { wrapper, vm, hold, layer } = await setUp();
        await hold(90, 0);
        expect(vm.turn).toBe(0);
        expect(layer().classes()).not.toContain('camera-view-layer--turned');
        // sideways for a moment only, then looking down
        await hold(0, -90, 500);
        await hold(0, 0);
        expect(vm.turn).toBe(0);
        // held sideways, one way then the other: the top of the view up again
        for (const gamma of [-90, 90]) {
          await hold(0, gamma);
          expect(vm.turn).not.toBe(0);
          expect(layer().classes()).toContain('camera-view-layer--turned');
          expect(layer().attributes('style')).toContain(`rotate(${vm.turn}deg)`);
          expect(vm.currentView().up[2]).toBeGreaterThan(0.9);
        }
        await hold(90, 0);
        expect(vm.turn).toBe(0);
        // never asked to turn the screen
        expect(wrapper.text()).not.toContain('Turn on the rotation of the screen');
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
      }
    });

    it('ends a gesture under way when it turns', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { wrapper, hold } = await setUp();
        await hold(90, 0);
        const pointer = turnedPointerOn(wrapper);
        // a finger down upright, the view turned under it: its next move no jump across the frames
        pointer('pointerdown', 1, 200, 400);
        await hold(0, -90);
        pointer('pointermove', 1, 201, 400);
        pointer('pointerup', 1, 201, 400);
        await flushPromises();
        expect(lined(wrapper)).toMatchObject({ handTurn: 0, handTilt: 0 });
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
      }
    });

    it('lets the finger of a gesture it ended change nothing of the next one', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { wrapper, hold } = await setUp();
        await hold(90, 0);
        const vm = wrapper.vm as unknown as { selected: object | null };
        const finger = pointerOn(wrapper);
        const pointer = (type: string, id: number) => finger(type, id, 100, 100);
        // a finger down, the view turned under it; another one taps a name, its sheet open
        pointer('pointerdown', 1);
        await hold(0, -90);
        pointer('pointerdown', 2);
        pointer('pointerup', 2);
        const named = { id: 9, title: 'Pointe', type: 'summit' };
        vm.selected = named;
        // the first finger lifted: the sheet still open
        pointer('pointerup', 1);
        expect(vm.selected).toEqual(named);
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
      }
    });

    it('takes a drag across the screen as along the turned view', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const { wrapper, vm, hold } = await setUp();
        await hold(0, -90);
        const pointer = turnedPointerOn(wrapper);
        // down the screen: along the view turned a quarter clockwise, across it the other way
        const along = vm.turn === 90 ? 1 : -1;
        pointer('pointerdown', 1, 200, 400);
        for (let y = 1; y <= 10; y++) pointer('pointermove', 1, 200, 400 + y * 10);
        pointer('pointerup', 1, 200, 500);
        await flushPromises();
        expect(Math.sign(lined(wrapper).handTurn)).toBe(-along);
        expect(lined(wrapper).handTilt).toBeCloseTo(0, 10);
        wrapper.unmount();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('keeps no correction by a gesture that lined up nothing', () => {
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
      expect(lined(wrapper).handTilt).toBeGreaterThan(0);
      wrapper.unmount();
    };
    // 3 km from here, 1.5 km from where the gesture was: lined up only if the gesture kept it there
    const keptFurther = async () => {
      const far = mountView([HERE[0], HERE[1] + north(3000)]);
      await flushPromises();
      const { handTurn, handTilt } = lined(far);
      far.unmount();
      return handTurn !== 0 || handTilt !== 0;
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

  describe('draws the terrain in place of the camera', () => {
    type Drawing = Lined & {
      drawingField: number;
      look: { azimuth: number; angle: number } | null;
      currentField: () => number;
      sheetShown: boolean;
    };
    const drawingOf = (wrapper: ReturnType<typeof mountView>) => wrapper.vm as unknown as Drawing;
    const switchView = async (wrapper: ReturnType<typeof mountView>) => {
      await wrapper.find('.camera-view-switch').trigger('click');
      await flushPromises();
    };
    const turnDevice = (alpha: number, beta: number, gamma: number) =>
      window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha, beta, gamma }));
    beforeEach(() => vi.stubGlobal('DeviceOrientationEvent', class {}));
    afterEach(() => useAppSettingsStore().setTheme('light'));

    it('lets the camera go, then opens the same lens again', async () => {
      const [main, tele] = [{ stop: vi.fn() }, { stop: vi.fn() }];
      const getUserMedia = vi.fn(({ video }: { video: { deviceId?: { exact: string } } }) =>
        Promise.resolve({ getTracks: () => [video.deviceId?.exact ? tele : main] })
      );
      const devices = [{ kind: 'videoinput', label: 'Back Telephoto Camera', deviceId: 'tele' }];
      vi.stubGlobal('navigator', {
        ...navigator,
        mediaDevices: { getUserMedia, enumerateDevices: () => Promise.resolve(devices) },
      });
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      const wrapper = mountView();
      await flushPromises();
      await wrapper.findAll('.camera-view-zoom-stop')[1].trigger('click');
      await flushPromises();
      const field = drawingOf(wrapper).currentField();

      await switchView(wrapper);
      expect(tele.stop).toHaveBeenCalled();
      expect(wrapper.find('.camera-view-zoom').exists()).toBe(false);
      // as large as it was
      expect(drawingOf(wrapper).currentField()).toBe(field);
      expect(getUserMedia).toHaveBeenCalledTimes(2);

      await switchView(wrapper);
      expect(getUserMedia).toHaveBeenCalledTimes(3);
      expect(getUserMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'tele' } }) })
      );
      wrapper.unmount();
    });

    it('lets go a camera that opens once the drawing is there', async () => {
      const stop = vi.fn();
      let open: (media: object) => void = () => undefined;
      vi.stubGlobal('navigator', {
        ...navigator,
        mediaDevices: { getUserMedia: () => new Promise((resolve) => (open = resolve)) },
      });
      const wrapper = mountView();
      await switchView(wrapper);
      open({ getTracks: () => [{ stop }] });
      await flushPromises();
      expect(stop).toHaveBeenCalled();
      wrapper.unmount();
    });

    it('looks around by a drag and zooms by a pinch, the alignment of the camera kept', async () => {
      const wrapper = mountView();
      await flushPromises();
      turnDevice(0, 90, 0);
      await switchView(wrapper);
      const vm = drawingOf(wrapper);
      const pointer = pointerOn(wrapper);
      expect(vm.look).toBeNull();
      expect(wrapper.find('.camera-view-recentre').exists()).toBe(false);
      pointer('pointerdown', 1, 200, 400);
      pointer('pointermove', 1, 140, 430);
      pointer('pointerup', 1, 140, 430);
      await flushPromises();
      // dragged to the left and down from the north, level: to the right and up
      expect(vm.look!.azimuth % (2 * Math.PI)).toBeGreaterThan(0);
      expect(vm.look!.azimuth % (2 * Math.PI)).toBeLessThan(0.5);
      expect(vm.look!.angle).toBeGreaterThan(0);

      const field = vm.drawingField;
      pointer('pointerdown', 1, 200, 400);
      pointer('pointerdown', 2, 200, 500);
      pointer('pointermove', 2, 200, 510);
      pointer('pointermove', 2, 200, 600);
      pointer('pointerup', 2, 200, 600);
      pointer('pointerup', 1, 200, 400);
      expect(vm.drawingField).toBeLessThan(field);
      expect(vm).toMatchObject({ handTurn: 0, handTilt: 0, kept: null });
      expect(localStorage.getItem('camera-view-field')).toBeNull();

      await wrapper.find('.camera-view-recentre').trigger('click');
      expect(vm.look).toBeNull();
      wrapper.unmount();
    });

    it('goes without the camera nor the sensors, looked around by hand', async () => {
      const wrapper = mountView();
      await flushPromises();
      expect(wrapper.text()).toContain('This browser cannot use the camera.');
      await switchView(wrapper);
      expect(wrapper.find('.camera-view-message').exists()).toBe(false);
      expect(drawingOf(wrapper).look).toEqual({ azimuth: Math.PI, angle: 0 });
      // no device to follow
      expect(wrapper.find('.camera-view-recentre').exists()).toBe(false);
      wrapper.unmount();
    });

    it('leaves nothing of the drawing over the camera without sensors', async () => {
      vi.stubGlobal('DeviceOrientationEvent', undefined);
      const frames: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
      const clearRect = vi.fn();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect } as never);
      const wrapper = mountView();
      await flushPromises();
      const vm = wrapper.vm as unknown as { placed: object[]; drawing: boolean };
      // a name of the drawing, then back to the camera
      vm.drawing = true;
      vm.placed = [{}];
      clearRect.mockClear();
      await switchView(wrapper);
      frames.splice(0).forEach((frame) => frame(0));
      expect(vm.placed).toEqual([]);
      // the lines and the names, and the small map
      expect(clearRect).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });

    it('asks for the shading once drawn, then for that of another theme, not that of another terrain', async () => {
      const [lon, lat] = HERE;
      const sheet = (theme: string, east = 0) => ({ lon: lon + east, lat, theme, columns: 1, rows: 1 });
      client.requestTerrainSheet.mockImplementation((theme: string) => Promise.resolve(sheet(theme)));
      client.requestTerrainSheet.mockClear();
      const wrapper = mountView();
      await flushPromises();
      expect(client.requestTerrainSheet).not.toHaveBeenCalled();
      await switchView(wrapper);
      expect(client.requestTerrainSheet.mock.calls).toEqual([['light']]);
      expect(drawingOf(wrapper).sheetShown).toBe(true);
      // back and again: kept
      await switchView(wrapper);
      await switchView(wrapper);
      expect(client.requestTerrainSheet).toHaveBeenCalledTimes(1);

      client.requestTerrainSheet.mockImplementation((theme: string) => Promise.resolve(sheet(theme, 1)));
      useAppSettingsStore().setTheme('dark');
      await flushPromises();
      expect(client.requestTerrainSheet).toHaveBeenLastCalledWith('dark');
      expect(drawingOf(wrapper).sheetShown).toBe(false);
      wrapper.unmount();
    });
  });
});
