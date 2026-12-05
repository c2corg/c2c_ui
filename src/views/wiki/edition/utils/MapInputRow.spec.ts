import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';

import MapInputRow from './MapInputRow.vue';

import trackingService from '@/js/apis/tracking-service';
import { fromLonLat } from '@/js/geo/projection';

vi.mock('@/components/map/map-3d-terrain', () => ({
  sampleTerrain: async (points: unknown[]) => points.map(() => 2000),
}));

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

  it('corrects the elevations without a new track: what the tracker activity filled stays', async () => {
    vi.spyOn(trackingService, 'getStatus').mockResolvedValue({ data: {} } as never);
    const before = JSON.stringify({
      type: 'LineString',
      coordinates: [fromLonLat([6, 45]), fromLonLat([6.01, 45.01])],
    });
    const after = '{"type":"LineString","coordinates":"corrected"}';
    const document = { type: 'o', geometry: { geom: null, geom_detail: before } };
    // the map reads the corrected track as a file: it changes the geometry, and tells of a track
    const OlMapStub = defineComponent({
      emits: ['track'],
      setup(_, { emit, expose }) {
        expose({
          setDocumentGeometryFromGeoFile: () => {
            document.geometry.geom_detail = after;
            emit('track', {});
          },
        });
        return () => null;
      },
    });
    const wrapper = shallowMount(MapInputRow, {
      props: { document: document as never, geomDetailEditable: true },
      global: {
        directives: { translate: {} },
        stubs: { OlMap: OlMapStub },
        config: { globalProperties: { $gettext: (text: string) => text, $user: { id: 42 } } as never },
      },
    });
    await flushPromises();
    await wrapper.find('button.button.is-small').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('track')).toBeUndefined();
    expect(wrapper.emitted('elevation')).toEqual([[{ from: before, to: after }]]);
  });
});
