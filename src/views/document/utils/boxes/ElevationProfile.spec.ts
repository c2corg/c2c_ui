import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import ElevationProfile, {
  emitCursorEndEvent,
  emitCursorMoveEvent,
  emitToggleFullScreenEvent,
  pointsByPart,
  profilePoints,
} from './ElevationProfile.vue';
import MapBox from './MapBox.vue';

import bus from '@/js/event-bus';
import d3 from '@/js/libs/d3';

// the elevation profile and the map box only meet through 'elevation_profile' events: check both ends agree
describe('elevation_profile event', () => {
  afterEach(() => bus.all.clear());

  // the map box of an outing, whose profile has data
  const mapBox = () =>
    mount(MapBox, {
      props: { document: { type: 'o', document_id: 1 } },
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
          }),
        ],
        stubs: {
          LazyMapView: true,
          MapLinks: true,
          ElevationProfile: {
            emits: ['has-data'],
            mounted() {
              this.$emit('has-data');
            },
            template: '<div />',
          },
          FaIcon: true,
        },
        config: {
          globalProperties: {
            $gettext: (value: string) => value,
            $documentUtils: { getDocumentType: () => 'outing' },
            $screen: { isMobile: false },
          } as never,
        },
      },
    });
  const withProfile = (wrapper: ReturnType<typeof mapBox>) =>
    wrapper.find('.map-container').classes().includes('with-elevation-profile');

  it('hides and shows the profile of the map box with the full screen toggle', async () => {
    const wrapper = mapBox();
    await nextTick();
    expect(withProfile(wrapper)).toBe(true);

    emitToggleFullScreenEvent(true);
    await nextTick();
    expect(withProfile(wrapper)).toBe(false);

    emitToggleFullScreenEvent(false);
    await nextTick();
    expect(withProfile(wrapper)).toBe(true);
  });

  it('ignores the cursor events', async () => {
    const wrapper = mapBox();

    emitCursorMoveEvent([1, 2]);
    emitCursorEndEvent();
    await nextTick();

    expect(withProfile(wrapper)).toBe(true);
  });

  it('stops listening once the map box is gone', async () => {
    const wrapper = mapBox();
    wrapper.unmount();

    expect(bus.all.get('elevation_profile') ?? []).toHaveLength(0);
  });
});

describe('ElevationProfile', () => {
  // a track with elevations and times, in EPSG:3857
  const track = (withElevation = true) =>
    JSON.stringify({
      type: 'LineString',
      coordinates: [
        [700000, 5700000, withElevation ? 1000 : 0, 1600000000],
        [700100, 5700100, withElevation ? 1100 : 0, 1600000600],
        [700200, 5700200, withElevation ? 1250 : 0, 1600001200],
      ],
    });

  const mountProfile = (geom_detail: string, geom?: string) =>
    mount(ElevationProfile, {
      props: { document: { type: 'o', geometry: { geom_detail, geom } } },
      attachTo: document.body,
      global: {
        directives: { translate: {} },
        stubs: { FaIcon: true },
        config: { globalProperties: { $gettext: (text: string) => text } as never },
      },
    });

  it('draws the profile of a track with elevations, by distance or time', async () => {
    // jsdom has no layout
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const wrapper = mountProfile(track());

    expect(wrapper.emitted('has-data')).toHaveLength(1);
    // drawn once the d3 modules are loaded
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart svg path.line').exists()).toBe(true), {
      timeout: 10000,
    });
    // the way to read it (distance, time) is in the menu of a gear, closed at first
    expect(wrapper.find('.elevation-profile-menu').exists()).toBe(false);
    await wrapper.find('.elevation-profile-gear').trigger('click');
    expect(wrapper.findAll('[role=menuitemradio]')).toHaveLength(2);
    await wrapper.findAll('[role=menuitemradio]')[1].trigger('click');
    expect(wrapper.find('.elevation-profile-menu').exists()).toBe(false);
    // a choice gives the focus back to the gear (the item goes with the menu)
    await wrapper.find('.elevation-profile-gear').trigger('click');
    await wrapper.findAll('[role=menuitemradio]')[0].trigger('click');
    expect(wrapper.find('.elevation-profile-menu').exists()).toBe(false);
    expect(window.document.activeElement).toBe(wrapper.find('.elevation-profile-gear').element);
    // a press elsewhere closes it, even where a parent stops the pointerdowns that start in it (a sheet)
    await wrapper.find('.elevation-profile-gear').trigger('click');
    wrapper.element.parentElement?.addEventListener('pointerdown', (event: Event) => event.stopPropagation(), {
      once: true,
    });
    wrapper.find('.elevation-profile-chart').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await nextTick();
    expect(wrapper.find('.elevation-profile-menu').exists()).toBe(false);
    // Escape closes the menu alone, with the focus on the gear: the sheet or the map around it keep their state
    await wrapper.find('.elevation-profile-gear').trigger('click');
    const outside = vi.fn();
    window.document.addEventListener('keydown', outside, { once: true });
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.document.dispatchEvent(escape);
    await nextTick();
    expect(wrapper.find('.elevation-profile-menu').exists()).toBe(false);
    expect(escape.defaultPrevented).toBe(true);
    window.document.removeEventListener('keydown', outside);
    // labelled ticks, and small ones between them
    expect(wrapper.findAll('.x.axis .tick').length).toBeGreaterThan(1);
    expect(wrapper.findAll('.y.axis .minor line').length).toBeGreaterThan(0);
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('follows a finger dragged on the profile, and keeps the cursor where it is lifted', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const events: { action: string }[] = [];
    bus.on('elevation_profile', (event) => events.push(event as { action: string }));
    const wrapper = mountProfile(track(), JSON.stringify({ type: 'Point', coordinates: [-8015003, 5860000] }));
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart rect.overlay').exists()).toBe(true), {
      timeout: 10000,
    });
    const overlay = wrapper.find('rect.overlay').element;
    const pointer = (type: string, pointerType: string) =>
      overlay.dispatchEvent(Object.assign(new MouseEvent(type), { pointerType }));

    pointer('pointerover', 'touch');
    // a tap sends no move
    pointer('pointerdown', 'touch');
    expect(events.some(({ action }) => action === 'cursor_move')).toBe(true);
    events.length = 0;
    pointer('pointermove', 'touch');
    expect(events.some(({ action }) => action === 'cursor_move')).toBe(true);
    pointer('pointerout', 'touch');
    expect(events.some(({ action }) => action === 'cursor_end')).toBe(false);
    // a mouse leaving it does
    pointer('pointerout', 'mouse');
    expect(events.some(({ action }) => action === 'cursor_end')).toBe(true);

    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('gives the times of day in the time zone of the outing, with its offset when it is not the local one', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const timezone = process.env.TZ;
    process.env.TZ = 'Europe/Paris';
    // in Quebec, UTC−4 on 2020-09-13 (1600000000 = 12:26:40 UTC), read in France; no language: English
    const wrapper = mountProfile(track(), JSON.stringify({ type: 'Point', coordinates: [-8015003, 5860000] }));
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart rect.overlay').exists()).toBe(true), {
      timeout: 10000,
    });
    await wrapper.find('.elevation-profile-gear').trigger('click');
    await wrapper.findAll('[role=menuitemradio]')[1].trigger('click');

    await vi.waitFor(() => {
      wrapper.find('rect.overlay').element.dispatchEvent(new MouseEvent('pointermove'));
      expect(wrapper.findAll('text.bubble')[1]!.text()).toContain('Time 08:26 GMT-4');
    });

    wrapper.unmount();
    process.env.TZ = timezone;
    if (timezone === undefined) {
      delete process.env.TZ;
    }
    vi.unstubAllGlobals();
  });

  it('reads the times of a track in milliseconds as seconds: a duration in hours, not thousands of hours', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const coordinates = JSON.parse(track()).coordinates.map((coord: number[]) => [
      ...coord.slice(0, 3),
      coord[3] * 1000,
    ]);
    const wrapper = mountProfile(JSON.stringify({ type: 'LineString', coordinates }));
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart rect.overlay').exists()).toBe(true), {
      timeout: 10000,
    });

    // jsdom has no layout: the chart has a negative width, a pointer far on the left is past the end, 20 minutes on
    wrapper.find('rect.overlay').element.dispatchEvent(new MouseEvent('pointermove', { clientX: -1000 }));
    await vi.waitFor(() => expect(wrapper.findAll('text.bubble')[1]!.text()).toMatch(/Duration 0:20$/));

    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('shows the point the pointer is at on the track of the map, or of the time of a label of the map', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const wrapper = mountProfile(track());
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart rect.overlay').exists()).toBe(true), {
      timeout: 10000,
    });
    const cursors: unknown[] = [];
    bus.on('elevation_profile', (event) => cursors.push(event));
    const bubble = () => wrapper.findAll('text.bubble')[1]!;

    // near the second point
    bus.emit('map_track_cursor', { action: 'move', coord: [700090, 5700110] });
    expect(bubble().text()).toMatch(/Duration 0:10$/);
    expect(bubble().attributes('style')).not.toContain('none');
    // at the time of the third one (the place does not count: a place passed twice has two times)
    bus.emit('map_track_cursor', { action: 'move', coord: [700000, 5700000], time: 1600001200 });
    expect(bubble().text()).toMatch(/Duration 0:20$/);
    bus.emit('map_track_cursor', { action: 'end' });
    expect(bubble().attributes('style')).toContain('display: none');

    // the map shows the points, as for the pointer on the profile
    expect(cursors).toEqual([
      { action: 'cursor_move', coord: [700100, 5700100, 1100, 1600000600] },
      { action: 'cursor_move', coord: [700200, 5700200, 1250, 1600001200] },
      { action: 'cursor_end' },
    ]);
    wrapper.unmount();
    bus.all.clear();
    vi.unstubAllGlobals();
  });

  it('reads a track whose first line is empty', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    const lines = JSON.parse(track()).coordinates;
    const wrapper = mountProfile(JSON.stringify({ type: 'MultiLineString', coordinates: [[], lines] }));

    expect(wrapper.emitted('has-data')).toHaveLength(1);
    await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart svg path.line').exists()).toBe(true), {
      timeout: 10000,
    });
    // the 3 points of the second line, and nothing else
    const path = wrapper.find('path.line').attributes('d')!;
    expect(path).not.toContain('NaN');
    expect(path.match(/[ML]/g)).toEqual(['M', 'L', 'L']);
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('does not fail when its chart is made once d3 is loaded and it is already gone', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    // d3 loads late: the charts are queued
    const queued: (() => void)[] = [];
    const then = vi.spyOn(d3, 'then').mockImplementation((callback: () => void) => void queued.push(callback));
    const gone = mountProfile(track());
    gone.unmount();
    const replacement = mountProfile(track());
    then.mockRestore();
    expect(queued).toHaveLength(2);
    expect(() => queued.forEach((callback) => callback())).not.toThrow();
    expect(replacement.find('.elevation-profile-chart svg').exists()).toBe(true);
    replacement.unmount();
    vi.unstubAllGlobals();
  });

  it('draws by time when it is chosen before d3 is loaded', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
      }
    );
    await new Promise<void>((resolve) => d3.then(resolve));
    const queued: (() => void)[] = [];
    const then = vi.spyOn(d3, 'then').mockImplementation((callback: () => void) => void queued.push(callback));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const wrapper = mountProfile(track());
    then.mockRestore();
    await wrapper.find('.elevation-profile-gear').trigger('click');
    await wrapper.findAll('[role=menuitemradio]')[1].trigger('click');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    queued.forEach((callback) => callback());
    // the labels of a duration, the last one in hours
    expect(wrapper.findAll('.x.axis .tick text').at(-1)!.text()).toMatch(/^\d+:\d{2}\u00a0h$/);
    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it('shows nothing for a track without elevations', () => {
    const wrapper = mountProfile(track(false));

    expect(wrapper.emitted('has-data')).toBeUndefined();
    expect(wrapper.find('.elevation-profile-container').exists()).toBe(false);
  });

  describe('of a track of several lines', () => {
    // two lines about 100 m long each (100 m east and north in EPSG:3857), 10 km apart, with a 1 hour gap
    const line = (x: number, time: number) => [
      [x, 5700000, 1000, time],
      [x + 100, 5700100, 1100, time + 600],
    ];
    const lines = [line(700000, 1600000000), line(710000, 1600004200)];
    const loaded = () => new Promise<void>((resolve) => d3.then(resolve));

    it('does not count the gap between the lines in the distance', async () => {
      await loaded();
      const points = profilePoints(lines, true);

      const lineLength = points[1].d;
      expect(lineLength).toBeGreaterThan(0.09);
      expect(lineLength).toBeLessThan(0.11);
      // the second line starts where the first one ended
      expect(points[0].d).toBe(0);
      expect(points[2].d).toBe(lineLength);
      expect(points[3].d).toBeCloseTo(2 * lineLength, 9);
      expect(points.map((point) => point.part)).toEqual([0, 0, 1, 1]);
    });

    it('keeps the time of the gap between the lines', async () => {
      await loaded();
      const points = profilePoints(lines, true);

      expect(points.map((point) => point.elapsed! / 60000)).toEqual([0, 10, 70, 80]);
    });

    it('splits the points by line, to draw no line across the gap', async () => {
      await loaded();
      const parts = pointsByPart(profilePoints(lines, false));

      expect(parts.map((part) => part.length)).toEqual([2, 2]);
    });

    it('draws one line per part, in the same path', async () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          observe() {}
          unobserve() {}
        }
      );
      const wrapper = mountProfile(JSON.stringify({ type: 'MultiLineString', coordinates: lines }));

      await vi.waitFor(() => expect(wrapper.find('.elevation-profile-chart svg path.line').exists()).toBe(true), {
        timeout: 10000,
      });
      // a move to the start of each line
      expect(wrapper.find('path.line').attributes('d')!.match(/M/g)).toHaveLength(2);
      wrapper.unmount();
      vi.unstubAllGlobals();
    });
  });
});
