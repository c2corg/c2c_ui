import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toRaw } from 'vue';

import ElevationProfile from './ElevationProfile.vue';
import { useYetixStore } from './yetix';

// the chart is not drawn in these specs
vi.mock('@/js/libs/d3', () => ({ default: new Promise(() => undefined) }));

const routeA = [
  [
    [6, 45, 0],
    [6.1, 45.1, 0],
  ],
];
const routeB = [
  [
    [7, 46, 10],
    [7.1, 46.1, 20],
  ],
];

let Yetix: ReturnType<typeof useYetixStore>;
beforeEach(() => {
  Yetix = useYetixStore();
});
afterEach(() => vi.restoreAllMocks());

const mountProfile = () =>
  mount(ElevationProfile, {
    props: { features: toRaw(Yetix.features) },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { InputCheckbox: true, Info: true },
      directives: { translate: {} },
    },
  });

// the request for the elevations, answered when the spec wants
const pendingRequest = () => {
  let answer!: (lines: number[][]) => void;
  vi.spyOn(Yetix, 'fetchWpsAlti').mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = (coordinates) => resolve({ data: { features: [{ geometry: { coordinates } }] } } as never);
      }) as never
  );
  return { answer: (lines: number[][]) => answer(lines) };
};
const startRequest = async (wrapper: ReturnType<typeof mountProfile>) => {
  await wrapper.find('button.is-primary').trigger('click');
  // the request starts in the next cycle
  await new Promise((resolve) => setTimeout(resolve, 30));
};

describe('ElevationProfile (OpenLayers map): generate elevations', () => {
  it('puts the route with its elevations in the store', async () => {
    Yetix.setFeatures(routeA);
    const request = pendingRequest();
    const wrapper = mountProfile();
    await startRequest(wrapper);
    request.answer([
      [6, 45, 1000],
      [6.1, 45.1, 1100],
    ]);
    await flushPromises();
    expect(Yetix.features).toEqual([
      [
        [6, 45, 1000],
        [6.1, 45.1, 1100],
      ],
    ]);
    wrapper.unmount();
  });
  it('drops the answer when another route replaced the one it was asked for', async () => {
    Yetix.setFeatures(routeA);
    const request = pendingRequest();
    const wrapper = mountProfile();
    await startRequest(wrapper);
    // a GPS file imported while the request is pending
    Yetix.setFeatures(routeB);
    request.answer([
      [6, 45, 1000],
      [6.1, 45.1, 1100],
    ]);
    await flushPromises();
    expect(Yetix.features).toEqual(routeB);
    expect(wrapper.find('button.is-primary').classes()).not.toContain('is-loading');
    wrapper.unmount();
  });
});
