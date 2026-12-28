import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import ConditionsView from './ConditionsView.vue';
import RecentOutings from './RecentOutings.vue';
import { dangerDay, newSnowOf, region } from './fixtures';

import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import c2c from '@/js/apis/c2c';
import { httpResponse } from '@/js/apis/http-test-utils';
import partnerOutings from '@/js/apis/partner-outings-service';
import { getPosition } from '@/js/geolocation';
import { getPreferences } from '@/js/vue-plugins/local-storage';

vi.mock('@/js/geolocation', () => ({ getPosition: vi.fn() }));

const interpolate = (text: string, params: Record<string, unknown>) =>
  text.replace(/%\{(\w+)\}/g, (_, name) => String(params[name]));

const preferences = () => getPreferences('Conditions');

const globalProperties = {
  $gettext: (text: string, params?: unknown) =>
    typeof params === 'object' ? interpolate(text, params as Record<string, unknown>) : text,
  $ngettext: (one: string, many: string, n: number, params?: Record<string, unknown>) =>
    interpolate(n === 1 ? one : many, { n, ...params }),
  $dateUtils: { toLocalizedString: (date: Date) => date.toISOString() },
};

const latest = [
  dangerDay('AT-01', 2, { groupId: '1' }),
  dangerDay('AT-02', 2, { groupId: '1' }),
  dangerDay('FR-14', 3),
  dangerDay('FR-15', 4, { validEnd: '2026-12-22T12:00:00Z' }, '2026-12-22'),
  dangerDay('CH-4115', null),
];
const regions = [
  region('AT-01', 'Ötztal', { hasPdf: false }),
  region('AT-02', 'Zillertal', { hasPdf: false }),
  region('CH-4115', 'Verbier', { hasPdf: false }),
  region('FR-14', 'Oisans'),
  region('FR-15', 'Vercors'),
];

let outings: ReturnType<typeof vi.spyOn>;
let bulletins: ReturnType<typeof vi.spyOn>;
let snow: ReturnType<typeof vi.spyOn>;
let stations: ReturnType<typeof vi.spyOn>;

// the pages left would still listen to the document
enableAutoUnmount(afterEach);

beforeEach(() => {
  // cached in memory: cleared through the preferences, not the storage
  preferences().clear();
  // the date only: the promises of the requests run as usual
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-22T19:00:00+01:00'));
  // a wide screen: every column is shown
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(avalancheBulletins, 'getLatestDays').mockResolvedValue(latest);
  vi.spyOn(avalancheBulletins, 'getRegions').mockResolvedValue(regions);
  snow = vi
    .spyOn(avalancheBulletins, 'getSnowDays')
    .mockResolvedValue([{ region: 'FR-14', date: '2026-12-22', snow: newSnowOf(20, 40) }]);
  bulletins = vi.spyOn(avalancheBulletins, 'getBulletins').mockResolvedValue([]);
  outings = vi.spyOn(partnerOutings, 'getAll').mockResolvedValue({ items: [], total: 0 } as never);
  stations = vi
    .spyOn(c2c, 'getWeatherStations')
    .mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features: [] } })) as never
    );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mountView(url = '/conditions', stubs: Record<string, boolean> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/conditions', name: 'conditions', component: ConditionsView },
      { path: '/snow-stations', name: 'snow-stations', component: { render: () => null } },
    ],
  });
  await router.push(url);
  const wrapper = mount(ConditionsView, {
    global: {
      plugins: [router],
      config: { globalProperties: { ...globalProperties, $language: reactive({ current: 'fr' }) } as never },
      stubs: { FaIcon: true, BulletinDetail: true, ProblemIcon: true, PartnerOutingRow: true, ...stubs },
      // the site registers v-translate for BulletinDetail, when it is not stubbed
      directives: { translate: {} },
    },
  });
  await flushPromises();
  return { wrapper, router };
}

// the page reads the time again, as at each tick of its clock
async function timePasses(time: string) {
  vi.setSystemTime(new Date(time));
  document.dispatchEvent(new Event('visibilitychange'));
  await flushPromises();
}

type View = Awaited<ReturnType<typeof mountView>>['wrapper'];
const names = (wrapper: View, section: string) =>
  wrapper.findAll(`[data-section="${section}"] .region-name`).map((name) => name.text());

describe('ConditionsView', () => {
  it('lists the regions, those sharing a bulletin in one row, after the starred ones', async () => {
    preferences().set('stars', ['FR-14', 'FR-99']);
    const { wrapper } = await mountView();

    expect(snow).toHaveBeenCalledWith('2026-12-15', '2026-12-22', expect.anything());
    // a starred region without bulletin stays listed, only there
    expect(names(wrapper, 'starred')).toEqual(['FR-99', 'Oisans']);
    // by country name (Autriche, France, Suisse), then region name
    expect(names(wrapper, 'all')).toEqual(['Ötztal', 'Oisans', 'Vercors', 'Verbier']);
    expect(wrapper.find('[data-section="all"]').text()).toContain('Zillertal');
    // no position: nothing near
    expect(wrapper.find('[data-section="nearest"]').exists()).toBe(false);
  });

  it('marks what is over, and never shows a missing figure as 0', async () => {
    const { wrapper } = await mountView();

    expect(wrapper.find('[data-section="all"] [data-row="FR-15"]').text()).toContain('expired');
    expect(wrapper.find('[data-section="all"] [data-row="CH-4115"]').text()).toContain('no rating');
    expect(wrapper.find('[data-section="all"] [data-row="CH-4115"]').text()).not.toMatch(/\b0\b/);
  });

  it('writes the filters and the sort in the URL, and reads them from it', async () => {
    const { wrapper, router } = await mountView('/conditions?c=FR&sort=-danger');

    expect(names(wrapper, 'all')).toEqual(['Oisans', 'Vercors']);
    expect(wrapper.find('th.col-danger').attributes('aria-sort')).toBe('descending');

    await wrapper.find('[data-test="text-filter"]').setValue('ver');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ q: 'ver', c: 'FR', sort: '-danger' });
    expect(names(wrapper, 'all')).toEqual(['Vercors']);

    await wrapper.find('[data-test="text-filter"]').setValue('nothing like it');
    await wrapper.find('[data-test="clear-filters"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ sort: '-danger' });

    await router.push('/conditions?q=oisans');
    await flushPromises();
    expect(names(wrapper, 'all')).toEqual(['Oisans']);
  });

  it('keeps the stars and the altitude in the browser', async () => {
    const { wrapper } = await mountView();

    await wrapper.find('[data-row="FR-14"] [aria-pressed="false"]').trigger('click');
    expect(names(wrapper, 'starred')).toEqual(['Oisans']);

    await wrapper.find('[data-test="altitude"]').setValue('2500');
    expect(preferences().get('stars')).toEqual(['FR-14']);
    expect(preferences().get('altitude')).toBe(2500);
  });

  it('unfolds a row: its bulletin of the day shown, the outings only once asked', async () => {
    const { wrapper } = await mountView();
    const toggle = wrapper.find('[data-row="FR-14"] .row-toggle');
    expect(toggle.attributes('aria-expanded')).toBe('false');

    await toggle.trigger('click');
    await flushPromises();
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(bulletins).toHaveBeenCalledWith('FR-14', '2026-12-23', 'fr', expect.anything());
    expect(wrapper.find('[data-test="new-snow"]').text()).toContain('20–40 cm');
    expect(wrapper.find('[data-test="new-snow"]').text()).toContain('1 of 3 days');
    expect(outings).not.toHaveBeenCalled();

    await wrapper.find('[data-test="outings-toggle"]').trigger('click');
    await flushPromises();
    expect(outings).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'FR-14', limit: 20, pl: 'fr' }),
      expect.anything()
    );
    expect(wrapper.text()).toContain('No outing in the last 14 days');
  });

  it('shows the stations of the unfolded massif, asking for the list only then, and once', async () => {
    const station = (name: string, regionId: string) => ({
      geometry: { type: 'Point', coordinates: [6, 45] },
      properties: {
        id: name,
        provider: 'meteofrance',
        name,
        country: 'FR',
        elevation: 2000,
        sensors: [],
        attribution: 'Météo-France',
        license: 'Licence Ouverte 2.0',
        region: regionId,
      },
    });
    stations.mockImplementation(
      () =>
        Promise.resolve(
          httpResponse({
            data: { type: 'FeatureCollection', features: [station('ALPE', 'FR-14'), station('COL', 'FR-15')] },
          })
        ) as never
    );
    const { wrapper } = await mountView();
    expect(stations).not.toHaveBeenCalled();

    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.st-station-name').map((name) => name.text())).toEqual(['ALPE']);
    expect(wrapper.find('.st-massif-name').exists()).toBe(false);
    expect(wrapper.find('[data-test="all"]').attributes('href')).toBe('/snow-stations#FR-14');
    const link = wrapper.find('[data-test="stations"] .st-station-link');
    expect(link.attributes('href')).toMatch(/^\/snow-stations#station=/);

    await wrapper.find('[data-row="FR-15"] .row-toggle').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.st-station-name').map((name) => name.text())).toEqual(['ALPE', 'COL']);
    expect(stations).toHaveBeenCalledTimes(1);
  });

  it('shows a few stations of a massif, those with a current snow depth first, the others on demand', async () => {
    const features = Array.from({ length: 7 }, (_, index) => ({
      geometry: { type: 'Point', coordinates: [6, 45] },
      properties: {
        id: `S${index}`,
        provider: 'meteofrance',
        name: `S${index}`,
        country: 'FR',
        elevation: 3000 - index * 100,
        sensors: [],
        attribution: 'Météo-France',
        license: 'Licence Ouverte 2.0',
        region: 'FR-14',
        // the lowest one has a current snow depth, the one above an old one
        latest:
          index < 5
            ? {}
            : { snow_depth: { value: 80, time: index === 6 ? '2026-12-22T18:00:00Z' : '2026-12-10T18:00:00Z' } },
      },
    }));
    stations.mockImplementation(
      () => Promise.resolve(httpResponse({ data: { type: 'FeatureCollection', features } })) as never
    );
    const { wrapper } = await mountView();
    const names = () => wrapper.findAll('.st-station-name').map((name) => name.text());

    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await flushPromises();
    expect(names()).toEqual(['S0', 'S1', 'S2', 'S5', 'S6']);

    await wrapper.find('[data-test="more-stations"]').trigger('click');
    expect(names()).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
    expect(wrapper.find('[data-test="more-stations"]').exists()).toBe(false);
  });

  it('says the day of the recent outings', async () => {
    const outing = (id: string, date: string) => ({ id, date, title: `Outing ${id}` });
    outings.mockResolvedValue({
      items: [outing('1', '2026-12-21'), outing('2', '2026-12-21'), outing('3', '2026-12-19')],
      total: 30,
    } as never);
    const { wrapper } = await mountView();
    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await wrapper.find('[data-test="outings-toggle"]').trigger('click');
    await flushPromises();

    const days = wrapper.findAll('[data-test="outings-day"]').map((day) => day.text());
    expect(days).toEqual(['lundi 21 décembre', 'samedi 19 décembre']);
    expect(wrapper.findAllComponents({ name: 'PartnerOutingRow' })).toHaveLength(3);
    expect(wrapper.text()).toContain('The 3 latest of 30 outings');
  });

  it('does not ask for the bulletin again while the page stays open, nor when the figures change', async () => {
    const { wrapper } = await mountView();
    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await flushPromises();

    // the time is read again: every row is computed again
    vi.setSystemTime(new Date('2026-12-22T19:01:00+01:00'));
    document.dispatchEvent(new Event('visibilitychange'));
    await wrapper.find('[data-test="altitude"]').setValue('2500');
    await flushPromises();
    expect(bulletins).toHaveBeenCalledTimes(1);
  });

  it('marks a bulletin that ends while the page stays open', async () => {
    const { wrapper } = await mountView();
    const row = () => wrapper.find('[data-section="all"] [data-row="FR-14"]').text();
    expect(row()).not.toContain('expired');

    vi.setSystemTime(new Date('2026-12-23T18:00:00+01:00'));
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(row()).toContain('expired');
  });

  it('loads the names again on a retry when those of another language failed', async () => {
    const { wrapper } = await mountView();
    const getRegions = vi.mocked(avalancheBulletins.getRegions).mockRejectedValueOnce(new Error('down'));
    wrapper.vm.$.appContext.config.globalProperties.$language.current = 'de';
    await flushPromises();
    expect(wrapper.find('[data-test="partial"]').exists()).toBe(true);

    await wrapper.find('[data-test="partial"] button').trigger('click');
    await flushPromises();
    expect(getRegions).toHaveBeenLastCalledWith('de', expect.anything());
    expect(wrapper.find('[data-test="partial"]').exists()).toBe(false);
  });

  it('asks for the region of a group before fetching anything about it', async () => {
    const { wrapper } = await mountView();

    await wrapper.find('[data-row="group-1-2026-12-23"] .row-toggle').trigger('click');
    await flushPromises();
    expect(bulletins).not.toHaveBeenCalled();

    await wrapper.find('[data-region="AT-02"]').trigger('click');
    await flushPromises();
    expect(bulletins).toHaveBeenCalledWith('AT-02', '2026-12-23', 'fr', expect.anything());
  });

  it('still shows the danger without the names and the snow, and loads them on a retry', async () => {
    vi.mocked(avalancheBulletins.getRegions).mockRejectedValueOnce(new Error('down'));
    snow.mockRejectedValueOnce(new Error('down'));
    const { wrapper } = await mountView();

    expect(wrapper.find('[data-test="partial"]').text()).toContain('could not be loaded');
    expect(names(wrapper, 'all')).toContain('FR-14');

    await wrapper.find('[data-test="partial"] button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="partial"]').exists()).toBe(false);
    expect(names(wrapper, 'all')).toContain('Oisans');
    expect(avalancheBulletins.getLatestDays).toHaveBeenCalledTimes(1);
  });

  it('says when the danger could not be loaded', async () => {
    vi.mocked(avalancheBulletins.getLatestDays).mockRejectedValueOnce(new Error('down'));
    const { wrapper } = await mountView();
    expect(wrapper.find('table').exists()).toBe(false);

    await wrapper.find('[data-test="error"] button').trigger('click');
    await flushPromises();
    expect(wrapper.find('table').exists()).toBe(true);
  });

  it('keeps the starred massifs out of season', async () => {
    vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValue([]);
    preferences().set('stars', ['FR-14']);
    const { wrapper } = await mountView();

    expect(wrapper.find('[data-test="no-bulletin"]').exists()).toBe(true);
    expect(wrapper.find('[data-row="FR-14"]').text()).toContain('no current bulletin');
    expect(wrapper.find('[data-section="all"]').exists()).toBe(false);
  });

  it('flags the open bulletin once it is over', async () => {
    bulletins.mockResolvedValue([
      { bulletinID: '1', regions: [], validTime: { endTime: '2026-12-22T19:05:00+01:00' } },
    ] as never);
    const { wrapper } = await mountView('/conditions', { BulletinDetail: false });
    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await flushPromises();
    const panel = () => wrapper.find('.bulletin-detail').text();
    expect(panel()).not.toContain('Validity date expired');

    await timePasses('2026-12-22T19:06:00+01:00');
    expect(panel()).toContain('Validity date expired');
    expect(bulletins).toHaveBeenCalledTimes(1);
  });

  it('keeps the altitude of a link followed on the page, even the default one', async () => {
    const { wrapper, router } = await mountView();
    await router.push('/conditions?alt=2000');
    await flushPromises();
    await wrapper.find('[data-test="text-filter"]').setValue('ver');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ q: 'ver', alt: '2000' });
  });

  it('says nothing of a late failure to locate once the position is known', async () => {
    const answers: { resolve: (position: object) => void; reject: (error: Error) => void }[] = [];
    vi.mocked(getPosition).mockImplementation(
      () => new Promise((resolve, reject) => answers.push({ resolve: resolve as never, reject }))
    );
    const locate = async (first: 'success' | 'failure') => {
      answers.length = 0;
      const { wrapper } = await mountView();
      await wrapper.find('[data-test="position"]').trigger('click');
      await wrapper.find('[data-test="position"]').trigger('click');
      const succeed = () => answers[1].resolve({ longitude: 6, latitude: 45 });
      const fail = () => answers[0].reject(new Error('Location refused'));
      for (const answer of first === 'success' ? [succeed, fail] : [fail, succeed]) {
        answer();
        await flushPromises();
      }
      expect(wrapper.find('[data-section="nearest"]').exists()).toBe(true);
      expect(wrapper.text()).not.toContain('Location refused');
    };

    await locate('success');
    await locate('failure');
  });

  it('asks for the outings again in another language, ignoring the answers for the former one', async () => {
    const titled = (title: string) => ({ items: [{ id: title, date: '2026-12-21', title }], total: 1 }) as never;
    let answerFrench!: (value: never) => void;
    outings.mockImplementationOnce(() => new Promise<never>((resolve) => (answerFrench = resolve)));
    const { wrapper } = await mountView();
    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    const toggle = () => wrapper.find('[data-test="outings-toggle"]').trigger('click');
    const language = (current: string) => (wrapper.vm.$.appContext.config.globalProperties.$language.current = current);
    const shown = () =>
      wrapper
        .findComponent(RecentOutings)
        .findAllComponents({ name: 'PartnerOutingRow' })
        .map((row) => (row.props() as { outing: { title: string } }).outing.title);
    await toggle();

    outings.mockResolvedValue(titled('Deutsch'));
    language('de');
    await flushPromises();
    answerFrench(titled('Français'));
    await flushPromises();
    expect(outings).toHaveBeenLastCalledWith(expect.objectContaining({ pl: 'de' }), expect.anything());
    expect(shown()).toEqual(['Deutsch']);

    // closed: asked again only once opened
    await toggle();
    outings.mockResolvedValue(titled('Italiano'));
    language('it');
    await flushPromises();
    expect(outings).toHaveBeenCalledTimes(2);
    await toggle();
    await flushPromises();
    expect(outings).toHaveBeenLastCalledWith(expect.objectContaining({ pl: 'it' }), expect.anything());
    expect(shown()).toEqual(['Italiano']);
  });

  it('ignores the failure of an obsolete request of the names, even in the same language', async () => {
    const requests: { resolve: (list: typeof regions) => void; reject: (error: Error) => void }[] = [];
    vi.mocked(avalancheBulletins.getRegions).mockImplementation(
      () => new Promise((resolve, reject) => requests.push({ resolve, reject }))
    );
    const { wrapper } = await mountView();
    const { $language } = wrapper.vm.$.appContext.config.globalProperties;
    $language.current = 'de';
    await flushPromises();
    $language.current = 'fr';
    await flushPromises();
    expect(requests).toHaveLength(3);

    requests[2].resolve(regions);
    requests[0].reject(new Error('down'));
    requests[1].resolve([]);
    await flushPromises();
    expect(wrapper.find('[data-test="partial"]').exists()).toBe(false);
    expect(names(wrapper, 'all')).toContain('Oisans');
  });

  it('asks for the danger and the snow again once old, only while the page is visible', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const getLatestDays = vi.mocked(avalancheBulletins.getLatestDays);
    const { wrapper } = await mountView();

    await timePasses('2026-12-22T19:16:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue('visible');
    getLatestDays.mockResolvedValue([dangerDay('FR-14', 5)]);
    await timePasses('2026-12-22T19:16:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(2);
    expect(snow).toHaveBeenCalledTimes(2);
    expect(names(wrapper, 'all')).toEqual(['Oisans']);

    await timePasses('2026-12-22T19:30:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(2);
  });

  it('keeps what is shown when asking again fails, and waits before the next try', async () => {
    const getLatestDays = vi.mocked(avalancheBulletins.getLatestDays);
    const { wrapper } = await mountView();
    getLatestDays.mockRejectedValue(new Error('down'));
    snow.mockRejectedValue(new Error('down'));

    await timePasses('2026-12-22T19:16:00+01:00');
    await timePasses('2026-12-22T19:17:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('[data-row="FR-14"]').text()).toContain('20–40');
    expect(names(wrapper, 'all')).toContain('Oisans');

    await timePasses('2026-12-22T19:32:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(3);
  });

  it('does not overlap the requests asked again', async () => {
    const getLatestDays = vi.mocked(avalancheBulletins.getLatestDays);
    await mountView();
    getLatestDays.mockImplementation(() => new Promise(() => {}));

    await timePasses('2026-12-22T19:16:00+01:00');
    await timePasses('2026-12-22T19:40:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(2);
  });

  it('keeps a row open through a new publication, and reloads its bulletin only when it changed', async () => {
    const { wrapper } = await mountView();
    await wrapper.find('[data-section="all"] [data-row="group-1-2026-12-23"] .row-toggle').trigger('click');
    await wrapper.find('[data-region="AT-02"]').trigger('click');
    await flushPromises();

    await timePasses('2026-12-22T19:16:00+01:00');
    expect(bulletins).toHaveBeenCalledTimes(1);

    const published = { groupId: '2', validEnd: '2026-12-24T16:00:00+00:00' };
    vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValue([
      dangerDay('AT-01', 3, published, '2026-12-24'),
      dangerDay('AT-02', 3, published, '2026-12-24'),
    ]);
    await timePasses('2026-12-22T19:32:00+01:00');
    const row = wrapper.find('[data-row="group-2-2026-12-24"] .row-toggle');
    expect(row.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('[data-region="AT-02"]').attributes('aria-pressed')).toBe('true');
    expect(bulletins).toHaveBeenCalledTimes(2);
    expect(bulletins).toHaveBeenLastCalledWith('AT-02', '2026-12-24', 'fr', expect.anything());
  });

  it('drops the open bulletin as soon as it is published again, then until a retry if that fails', async () => {
    const bulletin = (bulletinID: string) => [{ bulletinID, regions: [] }] as never;
    bulletins.mockResolvedValue(bulletin('former'));
    const { wrapper } = await mountView();
    await wrapper.find('[data-row="FR-14"] .row-toggle').trigger('click');
    await flushPromises();
    const panel = wrapper.findComponent({ name: 'BulletinDetail' });
    expect(panel.props()).toMatchObject({ bulletins: [{ bulletinID: 'former' }] });
    let fail!: (error: Error) => void;
    bulletins.mockImplementationOnce(() => new Promise<never>((_resolve, reject) => (fail = reject)));
    bulletins.mockResolvedValue(bulletin('new'));
    vi.mocked(avalancheBulletins.getLatestDays).mockResolvedValue([dangerDay('FR-14', 4)]);

    await timePasses('2026-12-22T19:16:00+01:00');
    expect(bulletins).toHaveBeenCalledTimes(2);
    // pending: the loading state, the row still open
    expect(panel.props()).toMatchObject({ bulletins: null, failed: false });
    expect(wrapper.find('[data-row="FR-14"] .row-toggle').attributes('aria-expanded')).toBe('true');

    fail(new Error('down'));
    await flushPromises();
    expect(panel.props()).toMatchObject({ bulletins: null, failed: true });

    await wrapper.find('.detail-bulletin > button').trigger('click');
    await flushPromises();
    expect(bulletins).toHaveBeenCalledTimes(3);
    expect(panel.props()).toMatchObject({ bulletins: [{ bulletinID: 'new' }], failed: false });
    expect(wrapper.find('.detail-bulletin > button').exists()).toBe(false);
  });

  it('gives up a refresh that stalls, so that the next one and a retry still go through', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-22T19:00:00+01:00'));
    const getLatestDays = vi.mocked(avalancheBulletins.getLatestDays);
    vi.mocked(avalancheBulletins.getRegions).mockRejectedValueOnce(new Error('down'));
    const { wrapper } = await mountView();
    // never settles by itself: rejects when aborted, as fetch does
    snow.mockImplementationOnce(
      (_from: string, _to: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('canceled'))))
    );

    await timePasses('2026-12-22T19:16:00+01:00');
    await vi.advanceTimersByTimeAsync(30_000);
    // as a failed one: what was there stays, without a word about it
    expect(wrapper.find('[data-row="FR-14"]').text()).toContain('20–40');
    expect(wrapper.find('[data-test="partial"]').text()).not.toContain('snow');

    getLatestDays.mockResolvedValue([dangerDay('FR-14', 5)]);
    await timePasses('2026-12-22T19:32:00+01:00');
    expect(getLatestDays).toHaveBeenCalledTimes(3);
    expect(wrapper.find('[data-section="all"] [data-row="FR-14"]').text()).toContain('5');

    await wrapper.find('[data-test="partial"] button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-test="partial"]').exists()).toBe(false);
    expect(names(wrapper, 'all')).toEqual(['Oisans']);
  });
});
