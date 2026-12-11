import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import RecentOutingsBox from './RecentOutingsBox.vue';

import InputCheckbox from '@/components/generics/inputs/InputCheckbox.vue';
import service, { type PartnerOuting } from '@/js/apis/partner-outings-service';
import { fromLonLat } from '@/js/geo/projection';
import { c2cOuting, linkedOuting, partnerOuting, partnerRoute } from '@/views/portals/metaskirando/fixtures';

const config = vi.hoisted(() => ({ isBackendSelectable: false, urls: { name: 'demo' } }));
vi.mock('@/js/config', () => ({ default: config }));

const isDraftView = ref(false);
const isNormalView = ref(true);
vi.mock('@/js/composables/view-mode', () => ({ useViewMode: () => ({ isDraftView, isNormalView }) }));

const SUMMIT = [5.93, 45.11];
const point = ([lon, lat]: number[]) => JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });
// north of the summit, by metres on the ground
const north = (metres: number) => [SUMMIT[0], SUMMIT[1] + metres / 111195];

const c2cRow = { document_id: 9, type: 'o', quality: 'fine', date_end: '2026-01-02', activities: ['skitouring'] };
const waypoint = (outings: object[] = [c2cRow]) => ({
  document_id: 37371,
  type: 'w',
  geometry: { geom: point(SUMMIT) },
  associations: {
    recent_outings: { documents: outings, total: outings.length },
    all_routes: { documents: [], total: 0 },
  },
});
const route = {
  document_id: 46393,
  type: 'r',
  activities: ['skitouring'],
  geometry: { geom: point(north(-3000)), geom_detail: null },
  associations: {
    waypoints: [{ document_id: 37371, geometry: { geom: point(SUMMIT) } }],
    recent_outings: { documents: [], total: 0 },
  },
};

const located = (id: string, lonLat: number[], quality = 'summit_match') =>
  partnerOuting({ id, title: id, geometry: { geom: point(lonLat), quality } });
const interpolate = (text: string, rest: unknown[]) =>
  text.replace(/%\{(\w+)\}/g, (_, name) => String((rest.find((item) => typeof item === 'object') as never)?.[name]));
const answer = (items: PartnerOuting[]) => ({ total: items.length, items, sources: [] });

let getAll: ReturnType<typeof vi.spyOn>;
let getRoutes: ReturnType<typeof vi.spyOn>;

type Query = Record<string, unknown>;
// GET /partner-outings is asked twice by a waypoint: the outings close by (bbox) and the linked ones (w)
const queries = () => (getAll.mock.calls as unknown[][]).map((call) => call[0] as Query);
const proximityCalls = () => queries().filter((query: Query) => query.bbox);
const linkedCalls = () => queries().filter((query: Query) => query.w);
// the answer of the close outings, then that of the linked ones
const mockOutings = (close: PartnerOuting[], linked: PartnerOuting[] = []) =>
  getAll.mockImplementation(((query: Query) => Promise.resolve(answer(query.w ? linked : close))) as never);

// unmounted after each test: a box left mounted would ask again when the view mode of the next one changes
const mounted: { unmount: () => void }[] = [];

const mountBox = async (document: object = waypoint()) => {
  const wrapper = mount(RecentOutingsBox, {
    props: { document: document as never },
    global: {
      components: { InputCheckbox },
      config: {
        globalProperties: {
          $gettext: (text: string, ...rest: unknown[]) => interpolate(text, rest),
          $ngettext: (text: string, plural: string, n: number) => interpolate(n === 1 ? text : plural, [{ n }]),
          $language: { current: 'en' },
          $filters: { uppercaseFirstLetter: (text: string) => text.charAt(0).toUpperCase() + text.slice(1) },
          $documentUtils: {
            getDocumentsBbox: () => null,
            getDocumentType: (type: string) => ({ w: 'waypoint', r: 'route', i: 'image' })[type],
          },
        } as never,
      },
      directives: { translate: {} },
      stubs: {
        RouterLink: RouterLinkStub,
        PrettyOutingLink: { props: ['outing'], template: '<div class="c2c-outing">{{ outing.document_id }}</div>' },
        AddLink: { template: '<a class="add-link"><slot /></a>' },
        Activities: true,
        MarkerGpsTrace: true,
        FaIcon: true,
      },
    },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
};

const partnerTitles = (wrapper: Awaited<ReturnType<typeof mountBox>>) =>
  wrapper.findAll('[data-test="partner-outing"]').map((line) => line.text().replace(/\s+/g, ' '));

describe('RecentOutingsBox, the partner outings', () => {
  beforeEach(() => {
    config.isBackendSelectable = false;
    config.urls.name = 'demo';
    isDraftView.value = false;
    isNormalView.value = true;
    getAll = vi.spyOn(service, 'getAll');
    getRoutes = vi.spyOn(service, 'getRoutes').mockResolvedValue({ total: 0, items: [] });
    getAll.mockClear();
    getRoutes.mockClear();
    mockOutings([]);
  });
  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
  });

  it('lists the close outings of a waypoint under its own outings, from one request', async () => {
    mockOutings([
      located('At the summit', north(5)),
      // listed above already
      c2cOuting({ id: 'c2c:9', document_id: 9, geometry: { geom: point(SUMMIT), quality: 'start' } }),
      c2cOuting({ title: 'Close c2c', geometry: { geom: point(north(300)), quality: 'start' } }),
      located('Below', north(1200), 'start'),
      located('Far', north(5000), 'start'),
    ]);
    const wrapper = await mountBox();

    // one request for the outings close by, one for the linked ones
    expect(proximityCalls()).toHaveLength(1);
    expect(linkedCalls()).toHaveLength(1);
    const [query] = proximityCalls();
    expect(query.bbox).toHaveLength(4);
    // a waypoint lists every activity
    expect(query.act).toBeUndefined();
    expect(query.pl).toBe('en');

    // the c2c outings first, as before, then the subtitle and the partner outings
    expect(wrapper.find('.c2c-outing').text()).toBe('9');
    expect(wrapper.find('.partner-outings-title').text()).toBe('nearby, including other sites');
    const titles = partnerTitles(wrapper);
    expect(titles).toHaveLength(3);
    expect(titles[0]).toContain('At the summit');
    expect(titles[1]).toContain('Close c2c');
    expect(titles[2]).toContain('Below');
    // a c2c outing opens in the site, without the arrow of the other sites
    const lines = wrapper.findAll('[data-test="partner-outing"]');
    expect(lines[1].findComponent(RouterLinkStub).props('to')).toEqual({ name: 'outing', params: { id: 77 } });
    expect(lines[1].find('[data-test="external"]').exists()).toBe(false);
    expect(lines[0].find('[data-test="external"]').exists()).toBe(true);
    expect(wrapper.html().indexOf('c2c-outing')).toBeLessThan(wrapper.html().indexOf('partner-outings-title'));
    // no button for them, and the buttons of the box at its bottom
    expect(wrapper.findAll('.partner-outings .button')).toHaveLength(0);
    expect(wrapper.html().indexOf('data-test="partner-outings"')).toBeLessThan(wrapper.html().indexOf('add-section'));
  });

  it('shows the box for partner outings alone, and asks those of the activities of a route', async () => {
    mockOutings([located('On the summit', north(10))]);
    const wrapper = await mountBox(route);

    const [query] = proximityCalls();
    expect(query.act).toEqual(['skitouring']);
    expect(partnerTitles(wrapper)[0]).toContain('On the summit');
  });

  it('is the box of before when nothing is close, or when the API fails (404 of an older API)', async () => {
    mockOutings([located('Far', north(5000))]);
    let wrapper = await mountBox();
    expect(wrapper.find('[data-test="partner-outings"]').exists()).toBe(false);
    expect(wrapper.find('.c2c-outing').exists()).toBe(true);

    getAll.mockRejectedValue(Object.assign(new Error('Not Found'), { response: { status: 404 } }));
    wrapper = await mountBox();
    expect(wrapper.find('[data-test="partner-outings"]').exists()).toBe(false);

    // no c2c outing, no partner outing, no route to add one to: no box
    wrapper = await mountBox(waypoint([]));
    expect(wrapper.find('.box').exists()).toBe(false);
  });

  it('asks no close outings for a document without a location, and nothing for another type', async () => {
    await mountBox({ ...waypoint(), geometry: null });
    expect(proximityCalls()).toHaveLength(0);
    getAll.mockClear();
    await mountBox({ ...waypoint(), type: 'i' });
    expect(getAll).not.toHaveBeenCalled();
    expect(getRoutes).not.toHaveBeenCalled();
  });

  it('is shown on the production backend too', async () => {
    mockOutings([located('At the summit', north(5))]);
    config.urls.name = 'prod';
    expect((await mountBox()).find('[data-test="partner-outings"]').exists()).toBe(true);
  });

  it('asks nothing outside of the normal view (edit preview, version, printing)', async () => {
    isNormalView.value = false;
    await mountBox();
    expect(getAll).not.toHaveBeenCalled();
  });

  describe('the other sites', () => {
    const otherSites = (wrapper: Awaited<ReturnType<typeof mountBox>>) => wrapper.find('[data-test="other-sites"]');

    it('lists the partner outings linked to a waypoint, between the c2c ones and those close by', async () => {
      mockOutings(
        [located('gulliver:1', north(5)), located('Only close', north(100))],
        [
          linkedOuting({ id: 'gulliver:1', title: 'Linked and close' }),
          linkedOuting({ id: 'skitour:2', title: 'At the start' }),
          linkedOuting({ id: 'skitour:3', title: 'Elsewhere' }),
          // the c2c outings of the routes of the waypoint are in the c2c list above
          c2cOuting({ id: 'c2c:9', document_id: 9 }),
          linkedOuting({ id: 'gulliver:1', title: 'Twice in the answer' }),
        ]
      );
      const wrapper = await mountBox();

      const [query] = linkedCalls();
      expect(query.w).toBe(37371);
      expect(query.sources).toEqual(expect.not.arrayContaining(['c2c']));
      expect(query.sources).toContain('skitour');
      expect(query.date).toMatch(/^\d{4}-\d{2}-\d{2},\d{4}-\d{2}-\d{2}$/);
      // the waypoint page asks its partner routes to the box of its routes only
      expect(getRoutes).not.toHaveBeenCalled();

      const lines = otherSites(wrapper).findAll('[data-test="partner-outing"]');
      expect(lines.map((line) => line.text().replace(/\s+/g, ' '))).toEqual([
        expect.stringContaining('Linked and close'),
        expect.stringContaining('At the start'),
        expect.stringContaining('Elsewhere'),
      ]);
      expect(otherSites(wrapper).find('.other-sites-title').text()).toBe('Other sites');

      // each outing once: the close ones leave out those of the section
      expect(wrapper.find('[data-test="partner-outings"]').text()).not.toContain('gulliver:1');
      expect(wrapper.find('[data-test="partner-outings"]').text()).toContain('Only close');
      const html = wrapper.html();
      expect(html.indexOf('c2c-outing')).toBeLessThan(html.indexOf('data-test="other-sites"'));
      expect(html.indexOf('data-test="other-sites"')).toBeLessThan(html.indexOf('data-test="partner-outings"'));
    });

    it('shows ten rows, then the others on request, the button staying to fold them', async () => {
      mockOutings(
        [located('skitour:11', north(5)), located('skitour:3', north(6))],
        Array.from({ length: 12 }, (_, i) => linkedOuting({ id: `skitour:${i}`, title: `Outing ${i}` }))
      );
      const wrapper = await mountBox();
      const rows = () => otherSites(wrapper).findAll('[data-test="partner-outing"]');
      const more = () => otherSites(wrapper).find('[data-test="other-sites-more"]');

      expect(rows()).toHaveLength(10);
      expect(more().text()).toBe('Show 2 more outings');
      // only the outings shown leave the list of those close by: the eleventh is there until it is shown
      expect(wrapper.find('[data-test="partner-outings"]').text()).toContain('skitour:11');
      expect(wrapper.find('[data-test="partner-outings"]').text()).not.toContain('skitour:3');

      await more().trigger('click');
      expect(rows()).toHaveLength(12);
      expect(more().text()).toBe('Show fewer');
      expect(more().attributes('aria-expanded')).toBe('true');
      expect(wrapper.find('[data-test="partner-outings"]').exists()).toBe(false);
    });

    it('shows the box for them alone', async () => {
      mockOutings([], [linkedOuting()]);
      const wrapper = await mountBox(waypoint([]));
      expect(otherSites(wrapper).text()).toContain('Grand Arc');
    });

    it('forgets an answer that comes after the view changed', async () => {
      let release: (value: unknown) => void = () => undefined;
      getAll.mockImplementation(((query: Query) =>
        query.w ? new Promise((resolve) => (release = resolve)) : Promise.resolve(answer([]))) as never);
      const wrapper = await mountBox();
      isNormalView.value = false;
      await flushPromises();
      release(answer([linkedOuting()]));
      await flushPromises();
      expect(otherSites(wrapper).exists()).toBe(false);
    });

    it('is the box of before when the API fails, even on the sources it does not know (400)', async () => {
      getAll.mockImplementation(((query: Query) =>
        query.w ? Promise.reject(new Error('Network')) : Promise.resolve(answer([]))) as never);
      expect(otherSites(await mountBox()).exists()).toBe(false);

      // a 400 for `sources`: asked again without them, the c2c outings dropped
      getAll.mockImplementation(((query: Query) =>
        query.sources
          ? Promise.reject(Object.assign(new Error('Bad Request'), { response: { status: 400 } }))
          : Promise.resolve(answer(query.w ? [c2cOuting(), linkedOuting()] : []))) as never);
      const wrapper = await mountBox();
      expect(otherSites(wrapper).findAll('[data-test="partner-outing"]')).toHaveLength(1);
    });

    it('lists the partner outings following the partner routes that match a route, from its main waypoint', async () => {
      getRoutes.mockResolvedValue({ total: 1, items: [partnerRoute()] });
      mockOutings(
        [],
        [
          linkedOuting({ id: 'skitour:1', title: 'On the route' }),
          linkedOuting({
            id: 'skitour:2',
            title: 'On another route',
            routes: [{ id: 'skitour:99', source: 'skitour', url: null, title: 'Other' }],
          }),
          linkedOuting({ id: 'skitour:3', title: 'No route', routes: [] }),
        ]
      );
      const wrapper = await mountBox(route);

      expect(getRoutes).toHaveBeenCalledTimes(1);
      expect(getRoutes.mock.calls[0][0]).toMatchObject({ r: 46393, pl: 'en' });
      // the API has no route filter on the outings: those of the summit of the partner route, then filtered here
      expect(linkedCalls()).toHaveLength(1);
      expect(linkedCalls()[0]).toMatchObject({ w: 37371, pl: 'en' });
      const lines = otherSites(wrapper).findAll('[data-test="partner-outing"]');
      expect(lines).toHaveLength(1);
      expect(lines[0].text()).toContain('On the route');
      // with the date, as every outing line
      expect(lines[0].text()).toContain('2026-02-14');
    });

    it('asks no outings for a route without partner route', async () => {
      const wrapper = await mountBox(route);
      expect(getRoutes).toHaveBeenCalledTimes(1);
      expect(linkedCalls()).toHaveLength(0);
      expect(otherSites(wrapper).exists()).toBe(false);
    });
  });
});
