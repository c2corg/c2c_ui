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
        DocumentSheet: { template: '<div><slot /><slot name="actions" /></div>' },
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
const seeButton = ({ wrapper }: Mounted) => wrapper.find('button.camptopo-feature-existing');
const nearby = ({ wrapper }: Mounted) => wrapper.find('.camptopo-feature-nearby');
const looking = ({ wrapper }: Mounted) => wrapper.find('.camptopo-feature-looking');
const open = async (props: Record<string, unknown> = {}) => {
  const mounted = await mountSheet(props);
  await flushPromises();
  return mounted;
};
const create = async (mounted: Mounted) => {
  await createButton(mounted).trigger('click', { button: 0 });
  await flushPromises();
};

describe('CampTopoFeatureSheet, the waypoint of a point', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for a waypoint of its kind as it opens, its place held until the answer', async () => {
    let answer: (value: unknown) => void = () => {};
    const getAll = vi
      .spyOn(c2c.waypoint as DocumentService, 'getAll')
      .mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    const mounted = await mountSheet();

    expect(getAll).toHaveBeenCalledWith(
      { bbox: expect.stringMatching(/^\d+,\d+,\d+,\d+$/), wtyp: 'summit', limit: 100, pl: 'fr' },
      expect.any(AbortSignal)
    );
    expect(looking(mounted).exists()).toBe(true);
    expect(createButton(mounted).exists()).toBe(false);
    expect(seeButton(mounted).exists()).toBe(false);
    expect(mounted.wrapper.text()).toContain('See on OpenStreetMap');

    answer({ data: { documents: [] } });
    await flushPromises();
    expect(looking(mounted).exists()).toBe(false);
    expect(createButton(mounted).exists()).toBe(true);
  });

  it('opens the form of a new waypoint, filled from the url, before the link to OpenStreetMap', async () => {
    around();
    const mounted = await open();
    expect(mounted.wrapper.findAll('.button').map((item) => item.text())).toEqual([
      'Create waypoint',
      'See on OpenStreetMap',
    ]);
    expect(nearby(mounted).exists()).toBe(false);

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
    expect(mounted.wrapper.emitted('existing-waypoint')).toBeUndefined();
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

  it('offers to see the waypoint of its name within 300 m, however its name is written', async () => {
    around(waypoint(40, otherName), waypoint(290, { locales: [{ lang: 'fr', title: 'BUET' }] }));
    const mounted = await open();

    expect(createButton(mounted).exists()).toBe(false);
    expect(nearby(mounted).exists()).toBe(false);
    expect(seeButton(mounted).text()).toBe('See waypoint');
    await seeButton(mounted).trigger('click');
    expect(mounted.wrapper.emitted('existing-waypoint')).toMatchObject([[{ document_id: 290 }]]);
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

    expect(seeButton(mounted).exists()).toBe(true);
  });

  it('takes one of its name further than 300 m for another one', async () => {
    around(waypoint(310));
    const mounted = await open();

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
    expect(mounted.wrapper.emitted('existing-waypoint')).toMatchObject([[{ document_id: 60 }]]);
    expect(mounted.router.currentRoute.value.path).toBe('/');
  });

  it('takes no account of a waypoint of another kind, nor of one of another name further than 100 m', async () => {
    around(waypoint(5, { waypoint_type: 'pass' }), waypoint(8, { waypoint_type: 'virtual' }), waypoint(110, otherName));
    const mounted = await open();

    expect(createButton(mounted).exists()).toBe(true);
    expect(nearby(mounted).exists()).toBe(false);
  });

  it('takes huts, gîtes, shelters and bivouacs for one kind', async () => {
    const getAll = around(waypoint(20, { waypoint_type: 'gite' }));
    const mounted = await open({ feature: { ...peak, kind: 'hut', waypointType: 'hut' } });

    expect(getAll.mock.calls[0]![0]).toMatchObject({ wtyp: 'hut,gite,shelter,bivouac' });
    expect(seeButton(mounted).exists()).toBe(true);
  });

  it('offers to create one when the API does not answer', async () => {
    vi.spyOn(c2c.waypoint as DocumentService, 'getAll').mockRejectedValue(new Error('down'));
    const mounted = await open();

    expect(looking(mounted).exists()).toBe(false);
    expect(createButton(mounted).exists()).toBe(true);
  });

  it('asks again for another point, and drops the answer about the one before', async () => {
    const answers: ((value: unknown) => void)[] = [];
    const getAll = vi
      .spyOn(c2c.waypoint as DocumentService, 'getAll')
      .mockImplementation(() => new Promise((resolve) => answers.push(resolve)) as never);
    const mounted = await mountSheet();

    await mounted.wrapper.setProps({ feature: { ...peak, lonLat: [6.9, 46] } });
    expect(getAll).toHaveBeenCalledTimes(2);
    expect(getAll.mock.calls[0]![1]!.aborted).toBe(true);
    answers[0]!({ data: { documents: [waypoint(5)] } });
    await flushPromises();

    expect(looking(mounted).exists()).toBe(true);
    expect(seeButton(mounted).exists()).toBe(false);
  });

  it('opens the form in another tab on a map which does so', async () => {
    around();
    const mounted = await open({ openInNewTab: true });

    expect(createButton(mounted).attributes('target')).toBe('_blank');
    expect(createButton(mounted).attributes('href')).toContain('/waypoints/add/fr?waypoint_type=summit');
  });

  it('is offered to a signed in user, for a point only, who alone is asked about', async () => {
    const getAll = around();
    const signedOut = await mountSheet({}, false);
    const line = await mountSheet({ feature: { ...peak, kind: 'path', lonLat: null } });

    for (const mounted of [signedOut, line]) {
      expect(createButton(mounted).exists()).toBe(false);
      expect(looking(mounted).exists()).toBe(false);
    }
    expect(getAll).not.toHaveBeenCalled();
    // the button is there without a page in OpenStreetMap too
    expect(createButton(await open({ feature: { ...peak, osmUrl: null } })).exists()).toBe(true);
  });
});
