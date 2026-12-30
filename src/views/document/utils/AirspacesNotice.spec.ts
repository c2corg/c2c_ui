import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AirspacesNotice from './AirspacesNotice.vue';

import airspacesService from '@/js/apis/airspaces-service';
import { fromLonLat } from '@/js/geo/projection';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

vi.mock('@/js/apis/airspaces-service', () => ({ default: { fetchAirspaces: vi.fn() } }));

// a square around Annecy (WGS84), and a point of the API (EPSG:3857, as JSON) inside it
const SQUARE = [
  [
    [
      [6.0, 45.8],
      [6.3, 45.8],
      [6.3, 46.0],
      [6.0, 46.0],
      [6.0, 45.8],
    ],
  ],
];
const point = (lon: number, lat: number) => JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });

const airspace = (id: string, name: string, floor: [number, number, number], icaoClass: number | null = 3) => ({
  type: 'Feature' as const,
  id,
  geometry: { type: 'MultiPolygon' as const, coordinates: SQUARE },
  properties: {
    openaip_id: id,
    name,
    type: 4,
    icao_class: icaoClass,
    lower_value: floor[0],
    lower_unit: floor[1],
    lower_datum: floor[2],
    upper_value: 4500,
    upper_unit: 1,
    upper_datum: 1,
  },
});

const takeoff = (overrides: Partial<C2cDocument> = {}): C2cDocument => ({
  type: 'w',
  waypoint_type: 'paragliding_takeoff',
  geometry: { geom: point(6.1, 45.9) },
  ...overrides,
});

const mountNotice = async (document: C2cDocument) => {
  const wrapper = mount(AirspacesNotice, {
    props: { document },
    global: {
      directives: { translate: {} },
      config: { globalProperties: { $gettext: fakeGettext, $ngettext: fakeNgettext } as never },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('AirspacesNotice', () => {
  const fetchAirspaces = vi.mocked(airspacesService.fetchAirspaces);

  beforeEach(() => {
    fetchAirspaces.mockResolvedValue([
      airspace('tma', 'GENEVE TMA', [5500, 1, 1]),
      airspace('ctr', 'ANNECY CTR', [0, 1, 0]),
      // above FL 115: left out
      airspace('high', 'HIGH TMA', [125, 6, 2]),
    ]);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('lists the airspaces under FL 115 a take-off is in, the lowest first, with their limits', async () => {
    const wrapper = await mountNotice(takeoff());

    expect(wrapper.find('#airspaces').exists()).toBe(true);
    expect(wrapper.text()).toContain('This place is in 2 airspaces whose floor is below FL 115:');
    expect(wrapper.findAll('.airspaces-notice-name').map((name) => name.text())).toEqual(['ANNECY CTR', 'GENEVE TMA']);
    expect(wrapper.find('.airspaces-notice-type').text()).toBe('CTR · Class D');
    expect(wrapper.find('.airspaces-notice-limits').text().replace(/\s+/g, ' ')).toBe(
      'Floor: Ground · Ceiling: 4500 ft AMSL (≈ 1372 m)'
    );
    // credited, and not for navigation
    expect(wrapper.find('.airspaces-notice-source').text()).toContain('openAIP (CC BY-NC 4.0)');
    expect(wrapper.find('.airspaces-notice-warning').text()).toContain('Not for operational use');
    // the box of the document is asked
    const [[extent]] = fetchAirspaces.mock.calls;
    expect(extent[0]).toBeCloseTo(6.1);
    expect(extent[1]).toBeCloseTo(45.9);
  });

  it('says it of an outing or a route of paragliding', async () => {
    const outing = await mountNotice({ type: 'o', activities: ['paragliding'], geometry: { geom: point(6.1, 45.9) } });
    expect(outing.text()).toContain('This outing crosses 2 airspaces whose floor is below FL 115:');
    const route = await mountNotice({ type: 'r', activities: ['paragliding'], geometry: { geom: point(6.1, 45.9) } });
    expect(route.text()).toContain('This route crosses 2 airspaces whose floor is below FL 115:');
  });

  it('shows nothing, and asks nothing, for a document of another activity', async () => {
    const wrapper = await mountNotice({ type: 'o', activities: ['hiking'], geometry: { geom: point(6.1, 45.9) } });
    expect(wrapper.find('#airspaces').exists()).toBe(false);
    expect(fetchAirspaces).not.toHaveBeenCalled();
  });

  it('shows nothing where the document is in no airspace', async () => {
    const wrapper = await mountNotice(takeoff({ geometry: { geom: point(5.5, 45.9) } }));
    expect(wrapper.find('#airspaces').exists()).toBe(false);
  });

  it('shows nothing, without failing, when the API does not answer', async () => {
    fetchAirspaces.mockRejectedValueOnce(new Error('network'));
    const wrapper = await mountNotice(takeoff());
    expect(wrapper.find('#airspaces').exists()).toBe(false);
  });

  it('shows nothing for a document without a place', async () => {
    const wrapper = await mountNotice(takeoff({ geometry: null }));
    expect(wrapper.find('#airspaces').exists()).toBe(false);
    expect(fetchAirspaces).not.toHaveBeenCalled();
  });

  it('folds each airspace to a line when there are several, and shows one whole', async () => {
    const several = await mountNotice(takeoff());
    expect(several.findAll('details.airspaces-notice-airspace')).toHaveLength(2);
    expect(several.findAll('summary .airspaces-notice-name').map((name) => name.text())).toEqual([
      'ANNECY CTR',
      'GENEVE TMA',
    ]);

    fetchAirspaces.mockResolvedValueOnce([airspace('ctr', 'ANNECY CTR', [0, 1, 0])]);
    const one = await mountNotice(takeoff());
    expect(one.text()).toContain('This place is in 1 airspace whose floor is below FL 115:');
    expect(one.find('details').exists()).toBe(false);
    expect(one.find('.airspaces-notice-limits').exists()).toBe(true);
  });

  it('finds an airspace a track crosses between two of its points, both outside it', async () => {
    const line = JSON.stringify({
      type: 'LineString',
      coordinates: [fromLonLat([5.5, 45.9]), fromLonLat([5.6, 45.9]), fromLonLat([6.6, 45.9])],
    });
    fetchAirspaces.mockResolvedValueOnce([airspace('ctr', 'ANNECY CTR', [0, 1, 0])]);
    const wrapper = await mountNotice({
      type: 'o',
      activities: ['paragliding'],
      geometry: { geom: point(5.5, 45.9), geom_detail: line },
    });
    expect(wrapper.findAll('.airspaces-notice-name').map((name) => name.text())).toEqual(['ANNECY CTR']);
  });

  describe('when the document changes while its airspaces are asked', () => {
    // two answers the test settles in its own order
    const deferred = () => {
      let resolve!: (value: ReturnType<typeof airspace>[]) => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<ReturnType<typeof airspace>[]>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
    const first = takeoff();
    const second = takeoff({ geometry: { geom: point(6.2, 45.95) } });

    const switchDocuments = async () => {
      const [a, b] = [deferred(), deferred()];
      fetchAirspaces.mockReturnValueOnce(a.promise as never).mockReturnValueOnce(b.promise as never);
      const wrapper = await mountNotice(first);
      await wrapper.setProps({ document: second });
      return { wrapper, a, b };
    };
    const names = (wrapper: Awaited<ReturnType<typeof mountNotice>>) =>
      wrapper.findAll('.airspaces-notice-name').map((name) => name.text());

    it('keeps the answer of the second when that of the first comes later', async () => {
      const { wrapper, a, b } = await switchDocuments();
      b.resolve([airspace('ctr', 'ANNECY CTR', [0, 1, 0])]);
      await flushPromises();
      a.resolve([airspace('tma', 'GENEVE TMA', [5500, 1, 1])]);
      await flushPromises();
      expect(names(wrapper)).toEqual(['ANNECY CTR']);
    });

    it('keeps the answer of the second when the first fails later', async () => {
      const { wrapper, a, b } = await switchDocuments();
      b.resolve([airspace('ctr', 'ANNECY CTR', [0, 1, 0])]);
      await flushPromises();
      a.reject(new Error('network'));
      await flushPromises();
      expect(names(wrapper)).toEqual(['ANNECY CTR']);
    });

    it('keeps the answer of the second when that of the first comes before', async () => {
      const { wrapper, a, b } = await switchDocuments();
      a.resolve([airspace('tma', 'GENEVE TMA', [5500, 1, 1])]);
      await flushPromises();
      expect(wrapper.find('#airspaces').exists()).toBe(false);
      b.resolve([airspace('ctr', 'ANNECY CTR', [0, 1, 0])]);
      await flushPromises();
      expect(names(wrapper)).toEqual(['ANNECY CTR']);
    });
  });
});
