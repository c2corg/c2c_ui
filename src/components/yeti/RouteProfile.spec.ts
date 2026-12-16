import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RouteProfile from './RouteProfile.vue';
import * as elevations from './route-elevations';
import { useYetixStore } from './yetix';

import * as toast from '@/js/toast';

let Yetix: ReturnType<typeof useYetixStore>;
beforeEach(() => {
  Yetix = useYetixStore();
});
afterEach(() => vi.restoreAllMocks());

const route = [
  [
    [6, 45, 0],
    [6.1, 45.1, 0],
  ],
];
const mountProfile = () =>
  mount(RouteProfile, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: {
        ElevationProfile: { name: 'ElevationProfile', props: ['document'], template: '<div class="profile" />' },
        Info: true,
      },
      directives: { translate: {} },
    },
  });

describe('RouteProfile', () => {
  it('gives the shared profile the route as the geometry of a document, in web mercator', () => {
    Yetix.setFeatures([...route, route[0].map(([lon, lat]) => [lon + 1, lat, 1000])]);
    const wrapper = mountProfile();

    const { geometry } = wrapper.findComponent({ name: 'ElevationProfile' }).props('document') as {
      geometry: { geom_detail: string; geom: string };
    };
    const detail = JSON.parse(geometry.geom_detail);
    expect(detail.type).toBe('MultiLineString');
    expect(detail.coordinates).toHaveLength(2);
    // metres, not degrees
    expect(detail.coordinates[0][0][0]).toBeGreaterThan(600000);
    expect(JSON.parse(geometry.geom).type).toBe('Point');
  });
  it('makes the shared profile again when the route changes, as it reads its geometry once', async () => {
    let setups = 0;
    Yetix.setFeatures(route);
    const wrapper = mount(RouteProfile, {
      global: {
        config: { globalProperties: { $gettext: (text: string) => text } as never },
        stubs: {
          ElevationProfile: {
            name: 'ElevationProfile',
            props: ['document'],
            setup: () => void setups++,
            template: '<div class="profile" />',
          },
          Info: true,
        },
        directives: { translate: {} },
      },
    });
    expect(setups).toBe(1);
    Yetix.setFeatures([route[0].map(([lon, lat]) => [lon + 1, lat, 100])]);
    await flushPromises();
    expect(setups).toBe(2);
    wrapper.unmount();
  });
  it('shows no profile without a route', () => {
    expect(mountProfile().find('.profile').exists()).toBe(false);
  });
  it('fills the elevations of the route from the terrain model', async () => {
    Yetix.setFeatures(route);
    const filled = [
      [
        [6, 45, 1000],
        [6.1, 45.1, 1100],
      ],
    ];
    const fix = vi.spyOn(elevations, 'fixRouteElevations').mockResolvedValue({
      lines: filled,
      offset: 0,
      replaced: 2,
      filled: true,
    });
    const notice = vi.spyOn(toast, 'toast').mockImplementation(() => undefined as never);
    const wrapper = mountProfile();

    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(fix).toHaveBeenCalledWith(route);
    expect(Yetix.features).toEqual(filled);
    expect(notice).toHaveBeenCalledWith({ message: 'Elevations filled from the terrain model', type: 'is-success' });
  });
  it('drops the correction of a route that came meanwhile', async () => {
    Yetix.setFeatures(route);
    let finish!: (value: Awaited<ReturnType<typeof elevations.fixRouteElevations>>) => void;
    vi.spyOn(elevations, 'fixRouteElevations').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const wrapper = mountProfile();

    void wrapper.find('button').trigger('click');
    await flushPromises();
    const other = [
      [
        [7, 46, 0],
        [7.1, 46.1, 0],
      ],
    ];
    Yetix.setFeatures(other);
    finish({ lines: [], offset: 0, replaced: 0, filled: true });
    await flushPromises();

    expect(Yetix.features).toEqual(other);
  });
  it('says when the terrain model could not be loaded', async () => {
    Yetix.setFeatures(route);
    vi.spyOn(elevations, 'fixRouteElevations').mockRejectedValue(new Error('no tile'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const notice = vi.spyOn(toast, 'toast').mockImplementation(() => undefined as never);
    const wrapper = mountProfile();

    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(notice).toHaveBeenCalledWith({ message: 'The terrain model could not be loaded', type: 'is-warning' });
    expect(Yetix.features).toEqual(route);
  });
});
