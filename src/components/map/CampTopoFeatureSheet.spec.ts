import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import CampTopoFeatureSheet from './CampTopoFeatureSheet.vue';
import type { CampTopoFeature } from './map-camptopo-features';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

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
    locales: [{ lang: 'fr', title: 'Le Buet' }],
    geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [east, y] }) },
    ...more,
  };
};

const otherName = { locales: [{ lang: 'fr', title: 'Aiguille du Belvédère' }] };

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
      { path: '/waypoints/:id', name: 'waypoint', component: { render: () => null } },
    ],
  });
  await router.push('/');
  const wrapper = mount(CampTopoFeatureSheet, {
    props: { feature: peak, ...props },
    global: {
      plugins: [router],
      // the slots of the sheet of the documents shown
      stubs: {
        DocumentSheet: {
          props: ['title', 'tiles'],
          template: `<div><h2>{{ title }}</h2><p class="tile" v-for="tile in tiles" :key="tile.key">{{ tile.value }}</p>
            <slot /><div v-if="$slots.actions" class="actions"><slot name="actions" /></div></div>`,
        },
        IconWaypointType: true,
        FaIcon: true,
      },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $language: { current: 'fr' },
          $user: { isLogged },
          $documentUtils: { getDocumentTitle: (document: C2cDocument) => document.locales![0]!.title },
        } as never,
      },
    },
  });
  return { wrapper, router };
};

type Mounted = Awaited<ReturnType<typeof mountSheet>>;
const createButton = ({ wrapper }: Mounted) => wrapper.find('.camptopo-feature-create');
const nearby = ({ wrapper }: Mounted) => wrapper.find('.camptopo-feature-nearby');
// the card with its title only: no facts, no action
const titleOnly = ({ wrapper }: Mounted) => !wrapper.find('.tile').exists() && !wrapper.find('.actions').exists();
const found = ({ wrapper }: Mounted) => wrapper.emitted('waypoint-found');
const open = async (props: Record<string, unknown> = {}, isLogged = true) => {
  const mounted = await mountSheet(props, isLogged);
  await flushPromises();
  return mounted;
};
const create = async (mounted: Mounted) => {
  await createButton(mounted).trigger('click', { button: 0 });
  await flushPromises();
};
// answers given by the test
const pending = () => {
  const answers: ((value: unknown) => void)[] = [];
  const getAll = vi
    .spyOn(c2c.waypoint as DocumentService, 'getAll')
    .mockImplementation(() => new Promise((resolve) => answers.push(resolve)) as never);
  const answer = async (documents: unknown[], call = 0) => {
    answers[call]!({ data: { documents } });
    await flushPromises();
  };
  return { getAll, answer };
};

describe('CampTopoFeatureSheet, the waypoint of a point', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows its title only while it asks for a waypoint of its kind, then in full', async () => {
    const { getAll, answer } = pending();
    const mounted = await mountSheet();

    expect(getAll).toHaveBeenCalledWith(
      { bbox: expect.stringMatching(/^\d+,\d+,\d+,\d+$/), wtyp: 'summit', limit: 100, pl: 'fr' },
      expect.any(AbortSignal)
    );
    expect(mounted.wrapper.text()).toBe('Le Buet (fr)');
    expect(titleOnly(mounted)).toBe(true);

    await answer([]);
    expect(mounted.wrapper.find('.tile').text()).toBe('3096 m');
    expect(mounted.wrapper.findAll('.button').map((item) => item.text())).toEqual([
      'Create waypoint',
      'See on OpenStreetMap',
    ]);
    expect(nearby(mounted).exists()).toBe(false);
    expect(found(mounted)).toBeUndefined();
  });

  it('opens the form of a new waypoint, filled from the url', async () => {
    around();
    const mounted = await open();

    await create(mounted);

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
  });

  it('gives no name nor elevation to a point without them', async () => {
    around();
    const mounted = await open({ feature: { ...peak, names: {}, elevation: null, osmUrl: null } });

    await create(mounted);

    expect(mounted.router.currentRoute.value.query).toEqual({
      waypoint_type: 'summit',
      lon: '6.850000',
      lat: '46.025400',
    });
  });

  it('gives the waypoint of its name within 300 m for its place, however its name is written', async () => {
    around(waypoint(40, otherName), waypoint(290, { locales: [{ lang: 'fr', title: 'BUET' }] }));
    const mounted = await open();

    expect(found(mounted)).toMatchObject([[{ document_id: 290 }]]);
    // as it was: the sheet of the waypoint takes its place
    expect(titleOnly(mounted)).toBe(true);
  });

  it.each([
    ['Tête du Tourneau', 'Tête du tourneau', [5.988053, 44.695673], [5.987892, 44.695743]],
    ['Pic Ponsin', 'Pic Ponsin', [5.97616, 44.684312], [5.97746, 44.68242]],
  ])('finds %s where OpenStreetMap and the site put it apart', async (osm, title, point, place) => {
    const coordinates = fromLonLat(place as [number, number]);
    around(
      waypoint(1, {
        locales: [{ lang: 'fr', title }],
        geometry: { geom: JSON.stringify({ type: 'Point', coordinates }) },
      })
    );
    const mounted = await open({ feature: { ...peak, names: { name: osm }, lonLat: point } });

    expect(found(mounted)).toHaveLength(1);
  });

  it('takes one of its name further than 300 m for another one', async () => {
    around(waypoint(310));
    const mounted = await open();

    expect(found(mounted)).toBeUndefined();
    expect(createButton(mounted).exists()).toBe(true);
    expect(nearby(mounted).exists()).toBe(false);
  });

  it('shows the nearest waypoint of another name within 100 m, beside the button to create one', async () => {
    around(waypoint(90, otherName), waypoint(60, otherName));
    const mounted = await open();

    expect(createButton(mounted).exists()).toBe(true);
    expect(nearby(mounted).text()).toBe('Nearby waypoint: Aiguille du Belvédère');
    const link = nearby(mounted).find('a');
    expect(link.attributes('href')).toBe('/waypoints/60');
    await link.trigger('click', { button: 0 });
    expect(mounted.wrapper.emitted('open-waypoint')).toMatchObject([[{ document_id: 60 }]]);
    expect(found(mounted)).toBeUndefined();
    expect(mounted.router.currentRoute.value.path).toBe('/');
  });

  it('takes no account of a waypoint of another kind, nor of one of another name further than 100 m', async () => {
    around(waypoint(5, { waypoint_type: 'pass' }), waypoint(8, { waypoint_type: 'virtual' }), waypoint(110, otherName));
    const mounted = await open();

    expect(found(mounted)).toBeUndefined();
    expect(createButton(mounted).exists()).toBe(true);
    expect(nearby(mounted).exists()).toBe(false);
  });

  it('takes huts, gîtes, shelters and bivouacs for one kind', async () => {
    const getAll = around(waypoint(20, { waypoint_type: 'gite' }));
    const mounted = await open({ feature: { ...peak, kind: 'hut', waypointType: 'hut' } });

    expect(getAll.mock.calls[0]![0]).toMatchObject({ wtyp: 'hut,gite,shelter,bivouac' });
    expect(found(mounted)).toHaveLength(1);
  });

  it('shows in full when the API does not answer', async () => {
    vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockRejectedValue(new Error('down'));
    const mounted = await open();

    expect(titleOnly(mounted)).toBe(false);
    expect(createButton(mounted).exists()).toBe(true);
  });

  it('waits 3 s for the answer, and drops one which comes later', async () => {
    vi.useFakeTimers();
    const { getAll, answer } = pending();
    const mounted = await mountSheet();

    await vi.advanceTimersByTimeAsync(2999);
    expect(titleOnly(mounted)).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(titleOnly(mounted)).toBe(false);
    expect(createButton(mounted).exists()).toBe(true);
    expect(getAll.mock.calls[0]![1]!.aborted).toBe(true);

    await answer([waypoint(5)]);
    expect(found(mounted)).toBeUndefined();
    expect(createButton(mounted).exists()).toBe(true);
  });

  it('asks again for another point, and drops the answer about the one before', async () => {
    const { getAll, answer } = pending();
    const mounted = await mountSheet();

    await mounted.wrapper.setProps({ feature: { ...peak, lonLat: [6.9, 46] } });
    expect(getAll).toHaveBeenCalledTimes(2);
    expect(getAll.mock.calls[0]![1]!.aborted).toBe(true);
    await answer([waypoint(5)]);

    expect(titleOnly(mounted)).toBe(true);
    expect(found(mounted)).toBeUndefined();
  });

  it('opens the form in another tab on a map which does so', async () => {
    around();
    const mounted = await open({ openInNewTab: true });

    expect(createButton(mounted).attributes('target')).toBe('_blank');
    expect(createButton(mounted).attributes('href')).toContain('/waypoints/add/fr?waypoint_type=summit');
  });

  it('asks for every visitor, and offers a signed in one to create a waypoint', async () => {
    const getAll = around();
    const signedOut = await open({}, false);

    expect(getAll).toHaveBeenCalledTimes(1);
    expect(createButton(signedOut).exists()).toBe(false);
    expect(signedOut.wrapper.findAll('.button').map((item) => item.text())).toEqual(['See on OpenStreetMap']);
    // the button is there without a page in OpenStreetMap too
    expect(createButton(await open({ feature: { ...peak, osmUrl: null } })).exists()).toBe(true);
  });

  it('asks nothing about a line, shown in full at once', async () => {
    const getAll = around();
    const mounted = await mountSheet({ feature: { ...peak, kind: 'path', lonLat: null } });

    expect(getAll).not.toHaveBeenCalled();
    expect(titleOnly(mounted)).toBe(false);
    expect(createButton(mounted).exists()).toBe(false);
  });
});
