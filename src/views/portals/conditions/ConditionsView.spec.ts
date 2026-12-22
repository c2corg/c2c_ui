import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import ConditionsView from './ConditionsView.vue';
import { dangerDay, newSnowOf, region } from './fixtures';

import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import partnerOutings from '@/js/apis/partner-outings-service';
import { getPreferences } from '@/js/vue-plugins/local-storage';

const interpolate = (text: string, params: Record<string, unknown>) =>
  text.replace(/%\{(\w+)\}/g, (_, name) => String(params[name]));

const preferences = () => getPreferences('Conditions');

const globalProperties = {
  $gettext: (text: string, params?: unknown) =>
    typeof params === 'object' ? interpolate(text, params as Record<string, unknown>) : text,
  $ngettext: (one: string, many: string, n: number, params?: Record<string, unknown>) =>
    interpolate(n === 1 ? one : many, { n, ...params }),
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
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mountView(url = '/conditions') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/conditions', name: 'conditions', component: ConditionsView }],
  });
  await router.push(url);
  const wrapper = mount(ConditionsView, {
    global: {
      plugins: [router],
      config: { globalProperties: { ...globalProperties, $language: reactive({ current: 'fr' }) } as never },
      stubs: { FaIcon: true, BulletinDetail: true, ProblemIcon: true, PartnerOutingRow: true },
    },
  });
  await flushPromises();
  return { wrapper, router };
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
});
