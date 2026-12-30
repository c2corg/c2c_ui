import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MapInputRow from './MapInputRow.vue';

import trackingService from '@/js/apis/tracking-service';
import { fromLonLat } from '@/js/geo/projection';
import * as toastModule from '@/js/toast';

const { sampleTerrain } = vi.hoisted(() => ({
  sampleTerrain: vi.fn(async (points: unknown[]) => points.map(() => 2000)),
}));
vi.mock('@/components/map/map-3d-terrain', () => ({ sampleTerrain }));

const mountRow = async (status: () => Promise<unknown>, geomDetailEditable = true) => {
  vi.spyOn(trackingService, 'getStatus').mockImplementation(status as never);
  const wrapper = shallowMount(MapInputRow, {
    props: { document: { geometry: { geom: null, geom_detail: null } } as never, geomDetailEditable },
    global: {
      directives: { translate: {} },
      config: { globalProperties: { $gettext: (text: string) => text, $user: { id: 42 } } as never },
    },
  });
  await flushPromises();
  return wrapper;
};
const invite = (wrapper: Awaited<ReturnType<typeof mountRow>>) =>
  wrapper.findComponent({ name: 'TrackingInvite' }).exists();

describe('MapInputRow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers the 3D view of the map, to draw on the terrain', async () => {
    const wrapper = await mountRow(() => Promise.resolve({ data: {} }));

    expect(wrapper.findComponent({ name: 'C2cMap' }).props('show3d')).toBe(true);
  });

  it('shows the waypoints around a new waypoint, not on the other forms', async () => {
    const wrapper = await mountRow(() => Promise.resolve({ data: {} }));
    const scope = async (document: Record<string, unknown>) => {
      await wrapper.setProps({ document: { ...document, geometry: { geom: null, geom_detail: null } } as never });
      return wrapper.findComponent({ name: 'C2cMap' }).props('overlayScope');
    };

    expect(await scope({ type: 'w' })).toBe('waypoint-add');
    expect(await scope({ type: 'w', document_id: 1 })).toBe('editor');
    expect(await scope({ type: 'r' })).toBe('editor');
  });

  it('offers the layers of winter as the activities of the form say', async () => {
    const wrapper = await mountRow(() => Promise.resolve({ data: {} }));
    const snowOverlays = () => wrapper.findComponent({ name: 'C2cMap' }).props('snowOverlays');
    expect(snowOverlays()).toBe(false);

    await wrapper.setProps({
      document: { type: 'r', activities: ['skitouring'], geometry: { geom: null, geom_detail: null } } as never,
    });
    expect(snowOverlays()).toBe(true);
    await wrapper.setProps({
      document: { type: 'r', activities: ['hiking'], geometry: { geom: null, geom_detail: null } } as never,
    });
    expect(snowOverlays()).toBe(false);
  });

  it('invites the users uploading GPS files without a linked account to link one', async () => {
    const wrapper = await mountRow(() => Promise.resolve({ data: { strava: 'not-configured' } }));

    expect(trackingService.getStatus).toHaveBeenCalledWith(42);
    expect(wrapper.findComponent({ name: 'GpsFileUpload' }).exists()).toBe(true);
    expect(invite(wrapper)).toBe(true);
  });

  it('does not invite the users with a linked account, a lost token too', async () => {
    const linked = await mountRow(() => Promise.resolve({ data: { strava: 'configured' } }));
    expect(linked.findComponent({ name: 'GpsUploadModal' }).exists()).toBe(true);
    expect(invite(linked)).toBe(false);

    const lost = await mountRow(() => Promise.resolve({ data: { garmin: 'token-lost' } }));
    expect(invite(lost)).toBe(false);
  });

  it('invites nobody when the tracking service does not answer, or when there is no track to upload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(invite(await mountRow(() => Promise.reject(new Error('down'))))).toBe(false);
    expect(invite(await mountRow(() => Promise.resolve({ data: { strava: 'not-configured' } }), false))).toBe(false);
  });

  it('tells the user, and logs, when the tracking status cannot be retrieved', async () => {
    const error = new Error('down');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const toast = vi.spyOn(toastModule, 'toast').mockImplementation(() => undefined);

    const wrapper = await mountRow(() => Promise.reject(error));

    expect(consoleError).toHaveBeenCalledWith('Error retrieving tracking status :', error);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }));
    // the local GPS upload stays
    expect(wrapper.findComponent({ name: 'GpsFileUpload' }).exists()).toBe(true);
  });

  it('does not notify the user when the tracking status is retrieved', async () => {
    const toast = vi.spyOn(toastModule, 'toast').mockImplementation(() => undefined);

    await mountRow(() => Promise.resolve({ data: { strava: 'configured' } }));

    expect(toast).not.toHaveBeenCalled();
  });

  it('corrects the elevations without a new track: what the tracker activity filled stays', async () => {
    vi.spyOn(trackingService, 'getStatus').mockResolvedValue({ data: {} } as never);
    const before = JSON.stringify({
      type: 'LineString',
      coordinates: [
        [...fromLonLat([6, 45]), 2000],
        [...fromLonLat([6.01, 45.01]), 2600],
        [...fromLonLat([6.02, 45.02]), 2000],
      ],
    });
    const document = { type: 'o', geometry: { geom: null, geom_detail: before } };
    const wrapper = shallowMount(MapInputRow, {
      props: { document: document as never, geomDetailEditable: true },
      global: {
        directives: { translate: {} },
        config: {
          globalProperties: {
            $gettext: (text: string, values: Record<string, string> = {}) =>
              text.replace(/%\{(\w+)\}/g, (match, key) => values[key] ?? match),
            $ngettext: (text: string) => text,
            $language: { current: 'en' },
            $user: { id: 42 },
          } as never,
        },
      },
    });
    await flushPromises();
    await wrapper.find('button.button.is-small').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('track')).toBeUndefined();
    const [[{ from, to }]] = wrapper.emitted('elevation') as [[{ from: string; to: string }]];
    expect(from).toBe(before);
    expect(document.geometry.geom_detail).toBe(to);
    const corrected = JSON.parse(to) as { coordinates: number[][] };
    expect(corrected.coordinates.map((coordinate) => coordinate[2])).toEqual([2000, 2000, 2000]);
    // the figures before and after stay under the buttons, until the track is changed again
    const summary = () => wrapper.find('[role="status"]');
    expect(summary().text()).toContain('+600 / −600 m before, +0 / −0 m after');
    await wrapper.setProps({ document: { type: 'o', geometry: { geom: null, geom_detail: before } } as never });
    expect(summary().exists()).toBe(false);
  });

  describe('the geometry on the map', () => {
    const mountEdited = async (document: Record<string, unknown>) => {
      vi.spyOn(trackingService, 'getStatus').mockResolvedValue({ data: {} } as never);
      const wrapper = shallowMount(MapInputRow, {
        props: { document: document as never, geomDetailEditable: true },
        global: {
          directives: { translate: {} },
          config: {
            globalProperties: {
              $gettext: (text: string) => text,
              $ngettext: (text: string) => text,
              $language: { current: 'en' },
              $user: { id: 42 },
            } as never,
          },
        },
      });
      await flushPromises();
      return wrapper;
    };
    const gpx = (...points: string[]) =>
      `<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><trkseg>${points.join('')}</trkseg></trk></gpx>`;
    const trkpt = (lat: number, lon: number, ele: number, time: string) =>
      `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele><time>${time}</time></trkpt>`;

    it('gives the map the geometry of the document to edit', async () => {
      const point = JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) });
      const wrapper = await mountEdited({ type: 'w', geometry: { geom: point, geom_detail: null } });

      const edit = wrapper.findComponent({ name: 'C2cMap' }).props('edit') as {
        geometry: { point: number[] };
        pointEditable: boolean;
        linesEditable: boolean;
      };

      expect(edit.geometry.point[0]).toBeCloseTo(6, 6);
      expect(edit).toMatchObject({ pointEditable: true, linesEditable: true });
    });

    it('writes what is edited on the map in the document', async () => {
      const document = { type: 'r', geometry: { geom: null, geom_detail: null } as Record<string, string | null> };
      const wrapper = await mountEdited(document);

      wrapper.findComponent({ name: 'C2cMap' }).vm.$emit('edit', {
        point: null,
        lines: [
          [
            [6, 45, NaN, NaN],
            [6.01, 45.01, NaN, NaN],
          ],
        ],
      });
      await flushPromises();

      const detail = JSON.parse(document.geometry.geom_detail!) as { type: string; coordinates: number[][] };
      expect(detail.type).toBe('LineString');
      expect(detail.coordinates).toHaveLength(2);
      // a line and no point: the point is the middle of the line
      expect(JSON.parse(document.geometry.geom!).type).toBe('Point');
    });

    it('reads the geometry of another document, even when it looks like what the map wrote', async () => {
      const first = {
        type: 'r',
        document_id: 1,
        geometry: { geom: null, geom_detail: null } as Record<string, string | null>,
      };
      const wrapper = await mountEdited(first);
      const map = () => wrapper.findComponent({ name: 'C2cMap' });
      const drawn = {
        point: null,
        lines: [
          [
            [6, 45, NaN, NaN],
            [6.01, 45.01, NaN, NaN],
          ],
        ],
      };
      map().vm.$emit('edit', drawn);
      await flushPromises();

      // the same strings, in another document
      const second = { type: 'r', document_id: 2, geometry: { ...first.geometry } };
      await wrapper.setProps({ document: second });
      await flushPromises();

      const edit = map().props('edit') as { geometry: unknown; key: number };
      expect(edit.geometry).not.toBe(drawn);
      expect(edit.key).toBe(2);
    });

    it('starts a new history for each unsaved document', async () => {
      const first = { type: 'r', geometry: { geom: null, geom_detail: null } };
      const wrapper = await mountEdited(first);
      const key = () => (wrapper.findComponent({ name: 'C2cMap' }).props('edit') as { key: unknown }).key;
      const firstKey = key();

      await wrapper.setProps({ document: { type: 'r', geometry: { geom: null, geom_detail: null } } });

      expect(key()).not.toBe(firstKey);
    });

    it('tells of a file that cannot be read, as of one without data', async () => {
      const document = { type: 'r', geometry: { geom: null, geom_detail: null } };
      const wrapper = await mountEdited(document);
      const setGeometry = (wrapper.vm as unknown as { setGeometry(input: unknown): Promise<void> }).setGeometry;

      await setGeometry({
        file: { name: 'x.gpx', size: 1, arrayBuffer: () => Promise.reject(new Error('unreadable')) },
      });
      await flushPromises();

      expect(document.geometry.geom_detail).toBeNull();
      expect(wrapper.emitted('track')).toBeUndefined();
    });

    const waypoint = '<wpt lat="48" lon="9"/>';
    const trackWithWaypoint = gpx(
      trkpt(45, 6, 1000, '2024-05-01T08:00:00Z'),
      trkpt(45, 6.02, 1100, '2024-05-01T09:00:00Z')
    ).replace('<trk>', waypoint + '<trk>');

    it.each([
      { state: 'new', expected: [6.01, 45] },
      { state: 'existing', expected: [7, 46] },
      { state: 'moved', expected: [8, 47] },
    ])('ignores the waypoint when importing a track into a route ($state)', async ({ state, expected }) => {
      const geom = state === 'new' ? null : JSON.stringify({ type: 'Point', coordinates: fromLonLat([7, 46]) });
      const document = { type: 'r', geometry: { geom, geom_detail: null } };
      const wrapper = await mountEdited(document);
      if (state === 'moved') {
        wrapper.findComponent({ name: 'C2cMap' }).vm.$emit('edit', { point: [8, 47], lines: [] });
      }

      await (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
        text: trackWithWaypoint,
      });

      expect(JSON.parse(document.geometry.geom_detail!).coordinates).toHaveLength(2);
      const [x, y] = JSON.parse(document.geometry.geom!).coordinates;
      const [east, north] = fromLonLat(expected);
      expect(x).toBeCloseTo(east);
      expect(y).toBeCloseTo(north);
    });

    it.each(['r', 'w'])('handles a waypoint without a track according to the document type (%s)', async (type) => {
      const document = { type, geometry: { geom: null, geom_detail: null } };
      const wrapper = await mountEdited(document);
      await (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
        text: '<gpx version="1.1" creator="t">' + waypoint + '</gpx>',
      });

      expect(document.geometry.geom).toBe(
        type === 'r' ? null : JSON.stringify({ type: 'Point', coordinates: fromLonLat([9, 48]) })
      );
      expect(wrapper.emitted('track')).toBeUndefined();
    });

    it('reads a GPS file as the track of the document, and tells of the new track and its times', async () => {
      const document = { type: 'r', geometry: { geom: null, geom_detail: null } as Record<string, string | null> };
      const wrapper = await mountEdited(document);
      const content = gpx(trkpt(45, 6, 1000, '2024-05-01T08:00:00Z'), trkpt(45.01, 6.01, 1100, '2024-05-01T09:00:00Z'));

      await (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
        text: content,
      });
      await flushPromises();

      expect(JSON.parse(document.geometry.geom_detail!).coordinates).toHaveLength(2);
      expect(wrapper.emitted('track')).toEqual([
        [{ start: Date.parse('2024-05-01T08:00:00Z'), end: Date.parse('2024-05-01T09:00:00Z'), activity: null }],
      ]);
    });

    it('corrects a track with most elevations missing before telling of it, not one with few missing', async () => {
      vi.spyOn(toastModule, 'notify').mockImplementation(() => undefined);
      const importElevations = async (...elevations: number[]) => {
        const document = { type: 'o', geometry: { geom: null, geom_detail: null } as Record<string, string | null> };
        const wrapper = await mountEdited(document);
        const points = elevations.map((ele, i) => trkpt(45 + i / 100, 6, ele, `2024-05-01T0${i}:00:00Z`));
        // the track of the document when the page hears of it
        let told: string | null = null;
        await wrapper.setProps({ onTrack: () => (told = document.geometry.geom_detail) } as never);
        await (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
          text: gpx(...points),
        });
        await flushPromises();
        expect(told).toBe(document.geometry.geom_detail);
        return (JSON.parse(told!) as { coordinates: number[][] }).coordinates.map((coordinate) => coordinate[2]);
      };

      expect(await importElevations(0, 2000, 0)).toEqual([2000, 2000, 2000]);
      expect(await importElevations(1000, 0, 1100)).toEqual([1000, 0, 1100]);
    });

    it('tells of a new track when the terrain model does not come, its elevations as they are', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const notify = vi.spyOn(toastModule, 'notify').mockImplementation(() => undefined);
      const document = { type: 'o', geometry: { geom: null, geom_detail: null } as Record<string, string | null> };
      const wrapper = await mountEdited(document);
      sampleTerrain.mockImplementationOnce(() => new Promise(() => undefined));
      vi.useFakeTimers();
      try {
        const done = (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
          text: gpx(trkpt(45, 6, 0, '2024-05-01T08:00:00Z'), trkpt(45.01, 6.01, 0, '2024-05-01T09:00:00Z')),
        });
        await vi.advanceTimersByTimeAsync(30_000);
        await done;
      } finally {
        vi.useRealTimers();
      }

      expect(wrapper.emitted('track')).toHaveLength(1);
      expect(wrapper.emitted('elevation')).toBeUndefined();
      expect(notify).toHaveBeenCalledWith('The terrain model could not be loaded', 'is-warning');
    });

    it('does not take a file without data', async () => {
      const document = { type: 'r', geometry: { geom: null, geom_detail: null } };
      const wrapper = await mountEdited(document);

      await (wrapper.vm as unknown as { setGeometry(input: { text: string }): Promise<void> }).setGeometry({
        text: gpx(),
      });
      await flushPromises();

      expect(document.geometry.geom_detail).toBeNull();
      expect(wrapper.emitted('track')).toBeUndefined();
    });
  });
});
