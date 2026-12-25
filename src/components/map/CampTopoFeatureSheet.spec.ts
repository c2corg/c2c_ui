import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import CampTopoFeatureSheet from './CampTopoFeatureSheet.vue';
import type { CampTopoFeature } from './map-camptopo-features';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';

const peak: CampTopoFeature = {
  kind: 'peak',
  waypointType: 'summit',
  names: { name: 'Le Buet', 'name:fr': 'Le Buet (fr)' },
  elevation: 3096,
  sacScale: null,
  ref: null,
  private: false,
  osmUrl: 'https://www.openstreetmap.org/node/101',
  lonLat: [6.85, 46.0254],
};

// a waypoint so many meters on the ground to the east of the peak
const waypoint = (meters: number, more: Record<string, unknown> = {}) => {
  const [x, y] = fromLonLat(peak.lonLat!);
  const east = x! + meters / Math.cos((peak.lonLat![1] * Math.PI) / 180);
  return {
    document_id: meters,
    type: 'w',
    waypoint_type: 'summit',
    geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [east, y] }) },
    ...more,
  };
};

const around = (...documents: Record<string, unknown>[]) =>
  vi
    .spyOn(c2c.waypoint as DocumentService, 'getAll')
    .mockResolvedValue({ data: { documents, total: documents.length } } as never);

const mountSheet = async (props: Record<string, unknown> = {}, isLogged = true) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/waypoints/add/:lang', name: 'waypoint-add', component: { render: () => null } },
    ],
  });
  await router.push('/');
  const wrapper = shallowMount(CampTopoFeatureSheet, {
    props: { feature: peak, ...props },
    global: {
      plugins: [router],
      // the slots of the sheet of the documents shown
      stubs: { DocumentSheet: { template: '<div><slot name="actions" /></div>' }, FaIcon: true },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $language: { current: 'fr' },
          $user: { isLogged },
        } as never,
      },
    },
  });
  return { wrapper, router };
};

type Mounted = Awaited<ReturnType<typeof mountSheet>>;
const button = ({ wrapper }: Mounted) => wrapper.find('button.camptopo-feature-create');
const create = async (mounted: Mounted) => {
  await button(mounted).trigger('click');
  await flushPromises();
};

describe('CampTopoFeatureSheet, the waypoint of a point', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the form of a new waypoint, filled from the url, before the link to OpenStreetMap', async () => {
    const getAll = around();
    const mounted = await mountSheet();
    expect(mounted.wrapper.findAll('.button').map((item) => item.text())).toEqual([
      'Create waypoint',
      'See on OpenStreetMap',
    ]);

    await create(mounted);

    expect(getAll).toHaveBeenCalledWith(
      { bbox: expect.stringMatching(/^\d+,\d+,\d+,\d+$/), limit: 30, pl: 'fr' },
      expect.any(AbortSignal)
    );
    expect(mounted.router.currentRoute.value).toMatchObject({
      name: 'waypoint-add',
      params: { lang: 'fr' },
      query: {
        waypoint_type: 'summit',
        title: 'Le Buet (fr)',
        elevation: '3096',
        lon: '6.850000',
        lat: '46.025400',
      },
    });
    expect(mounted.wrapper.emitted('existing-waypoint')).toBeUndefined();
  });

  it('gives no name nor elevation to a point without them', async () => {
    around();
    const mounted = await mountSheet({ feature: { ...peak, names: {}, elevation: null, osmUrl: null } });

    await create(mounted);

    expect(mounted.router.currentRoute.value.query).toEqual({
      waypoint_type: 'summit',
      lon: '6.850000',
      lat: '46.025400',
    });
  });

  it('gives the nearest waypoint there already instead, whatever its type', async () => {
    around(waypoint(40), waypoint(20, { waypoint_type: 'paragliding_takeoff' }));
    const mounted = await mountSheet();

    await create(mounted);

    expect(mounted.wrapper.emitted('existing-waypoint')).toMatchObject([[{ document_id: 20 }]]);
    expect(mounted.router.currentRoute.value.path).toBe('/');
    expect(button(mounted).attributes('disabled')).toBeUndefined();
  });

  it('takes no waypoint further than 50 m for it, nor a virtual one', async () => {
    around(waypoint(55), waypoint(10, { waypoint_type: 'virtual' }));
    const mounted = await mountSheet();

    await create(mounted);

    expect(mounted.router.currentRoute.value.name).toBe('waypoint-add');
  });

  it('opens the form when the API does not answer', async () => {
    vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockRejectedValue(new Error('down'));
    const mounted = await mountSheet();

    await create(mounted);

    expect(mounted.router.currentRoute.value.name).toBe('waypoint-add');
  });

  it('does nothing with an answer that comes once another point is shown', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockReturnValue(
      new Promise((resolve) => (answer = resolve)) as never
    );
    const mounted = await mountSheet();

    await create(mounted);
    expect(button(mounted).attributes('disabled')).toBeDefined();
    await mounted.wrapper.setProps({ feature: { ...peak, lonLat: [6.9, 46] } });
    expect(button(mounted).attributes('disabled')).toBeUndefined();
    answer({ data: { documents: [waypoint(5)] } });
    await flushPromises();

    expect(mounted.wrapper.emitted('existing-waypoint')).toBeUndefined();
    expect(mounted.router.currentRoute.value.path).toBe('/');
  });

  it('opens the form in another tab on a map which does so, and closes that tab for a waypoint there', async () => {
    const tab = { location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
    const getAll = around();
    const mounted = await mountSheet({ openInNewTab: true });

    await create(mounted);

    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.location.href).toContain('/waypoints/add/fr?waypoint_type=summit');
    expect(mounted.router.currentRoute.value.path).toBe('/');

    getAll.mockResolvedValue({ data: { documents: [waypoint(5)] } } as never);
    await create(mounted);
    expect(tab.close).toHaveBeenCalledTimes(1);
  });

  it('is offered to a signed in user, for a point only', async () => {
    expect(button(await mountSheet({}, false)).exists()).toBe(false);
    expect(button(await mountSheet({ feature: { ...peak, kind: 'path', lonLat: null } })).exists()).toBe(false);
    // the button is there without a page in OpenStreetMap too
    expect(button(await mountSheet({ feature: { ...peak, osmUrl: null } })).exists()).toBe(true);
  });
});
