import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AvalancheBox from './AvalancheBox.vue';

import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';

// a route at Chamonix (EPSG:3857), up to 3000 m, in the Mont-Blanc massif
const route = {
  document_id: 1,
  type: 'r',
  activities: ['skitouring'],
  elevation_max: 3000,
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [765000, 5767000] }) },
};
// what findBulletinRegions gives: the EAWS region of the route, and its rating of today (danger 4)
const makeRegion = () => ({
  regionId: 'FR-03',
  name: 'Mont-Blanc (regions)',
  rating: { region: 'FR-03', date: '2026-01-01', danger: { max: 4 } },
  failed: false,
});
// 2 below 2400 m, 3 above
const bulletin = {
  bulletinID: 'b1',
  regions: [{ regionID: 'FR-03', name: 'Mont-Blanc' }],
  dangerRatings: [
    { mainValue: 'moderate', elevation: { upperBound: '2400' } },
    { mainValue: 'considerable', elevation: { lowerBound: '2400' } },
  ],
};

const findBulletinRegions = vi.fn();
vi.mock('@/components/yeti/bulletin-regions', () => ({
  findBulletinRegions: (...args: unknown[]) => findBulletinRegions(...args),
}));

// the day in local time, as the component reads it
const localDay = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

const mountBox = async (isMobile = false, document: object = route) => {
  const wrapper = mount(AvalancheBox, {
    props: { document: document as never },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string, values: Record<string, string> = {}) =>
            text.replace(/%\{(\w+)\}/g, (_, name) => values[name]),
          $language: { current: 'fr' },
          $dateUtils: { toLocalizedString: localDay },
          $screen: { isMobile },
        } as never,
      },
      directives: { translate: {} },
      stubs: {
        IconBra: { props: ['level'], template: '<i class="icon-bra-level">{{ level }}</i>' },
        IconYeti: true,
        FaIcon: true,
        RouterLink: { props: ['to'], template: '<a class="router-link" :data-to="JSON.stringify(to)"><slot /></a>' },
        BulletinDetail: {
          props: ['selected', 'bulletins', 'compact', 'historical'],
          template:
            '<div class="bulletin-detail" :data-compact="compact" :data-historical="historical">{{ selected.regionId }}</div>',
        },
        ModalCard: {
          template:
            '<div class="modal-card-stub"><p class="modal-title"><slot name="title" /></p><header class="modal-actions"><slot name="actions" /></header><slot /><footer v-if="$slots.footer" class="modal-footer"><slot name="footer" /></footer></div>',
          methods: { show: vi.fn() },
        },
      },
    },
  });
  // the regions, then the bulletins once the browser is idle
  await vi.waitFor(() => expect(getBulletins).toHaveBeenCalled());
  await flushPromises();
  return wrapper;
};

let getBulletins: ReturnType<typeof vi.fn>;

describe('AvalancheBox', () => {
  beforeEach(() => {
    // a new object each time: the box writes the bulletins and the failure onto its regions
    findBulletinRegions.mockImplementation(async () => [makeRegion()]);
    getBulletins = vi.spyOn(avalancheBulletins, 'getBulletins').mockResolvedValue([bulletin] as never) as never;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fetches the bulletins of the regions of the route in the background, and gives the danger at its elevation', async () => {
    const wrapper = await mountBox();

    expect(getBulletins).toHaveBeenCalledWith('FR-03', 'latest', 'fr', expect.any(AbortSignal));
    // 3 at 3000 m, not the max (4) of the rating
    expect(wrapper.find('.icon-bra-level').text()).toBe('3');
    // the official bulletin, not the ENSG page; YETI on its bulletin
    expect(wrapper.find('a[href]').attributes('href')).toMatch(/\/avalanche\/bulletins\/FR-03\/pdf$/);
    expect(JSON.parse(wrapper.find('.router-link').attributes('data-to')!).query).toEqual({ bulletin: 'FR-03' });

    const signal = getBulletins.mock.calls[0][3] as AbortSignal;
    wrapper.unmount();
    expect(signal.aborted).toBe(true);
  });

  it('tells the page the danger and its regions', async () => {
    const wrapper = await mountBox();

    expect(wrapper.emitted('summary')!.at(-1)).toEqual([{ level: 3, regions: 'Mont-Blanc' }]);
  });

  it('puts the links of the full bulletin in the header of its popup, with no footer', async () => {
    const wrapper = await mountBox();
    const links = wrapper.findAll('.modal-actions a');

    expect(links).toHaveLength(2);
    const official = links[0];
    expect(official.attributes('href')).toMatch(/\/avalanche\/bulletins\/FR-03\/pdf$/);
    expect(official.attributes('target')).toBe('_blank');
    expect(official.attributes('rel')).toBe('noopener');
    expect(JSON.parse(links[1].attributes('data-to')!).query).toEqual({ bulletin: 'FR-03' });
    expect(wrapper.find('.modal-footer').exists()).toBe(false);
  });

  it('names a region by the bulletin, else by the regions of the API, else by its id', async () => {
    // no bulletin yet (being fetched): the name of the regions of the API
    getBulletins.mockReturnValue(new Promise(() => {}));
    const pending = await mountBox();
    expect(pending.find('.avalanche-box').text()).toContain('Mont-Blanc (regions)');
    pending.unmount();

    // the bulletin names it
    getBulletins.mockClear();
    getBulletins.mockResolvedValue([bulletin] as never);
    const bulletinNamed = await mountBox();
    expect(bulletinNamed.find('.avalanche-box').text()).toContain('Mont-Blanc');
    expect(bulletinNamed.find('.avalanche-box').text()).not.toContain('(regions)');
    bulletinNamed.unmount();

    // neither has a name
    findBulletinRegions.mockImplementation(async () => [{ ...makeRegion(), name: undefined }]);
    getBulletins.mockClear();
    getBulletins.mockReturnValue(new Promise(() => {}));
    const unnamed = await mountBox();
    // the label of the region itself, not the id the modal's stub of the detail prints
    expect(unnamed.find('.avalanche-box .has-text-centered > span').text()).toBe('FR-03');
  });

  it('unfolds on a long hover, not a short one; a click pins it', async () => {
    const wrapper = await mountBox();
    vi.useFakeTimers();
    const box = wrapper.find('.avalanche-box');
    const unfolded = () => wrapper.find('.bulletin-panel').exists();

    await box.trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(300);
    await box.trigger('pointerleave');
    vi.advanceTimersByTime(1000);
    await flushPromises();
    expect(unfolded()).toBe(false);

    await box.trigger('pointerenter', { pointerType: 'mouse' });
    vi.advanceTimersByTime(600);
    await flushPromises();
    expect(unfolded()).toBe(true);
    // a digest in the column of a large screen
    expect(wrapper.find('.bulletin-panel .bulletin-detail').attributes('data-compact')).toBe('true');

    // pinned: stays open when the pointer leaves
    await wrapper.find('.bulletin-toggle').trigger('click');
    await box.trigger('pointerleave');
    vi.advanceTimersByTime(1000);
    await flushPromises();
    expect(unfolded()).toBe(true);
    expect(wrapper.find('.bulletin-toggle').attributes('aria-expanded')).toBe('true');

    await wrapper.find('.bulletin-toggle').trigger('click');
    expect(unfolded()).toBe(false);
  });

  it('opened before the browser is idle: fetches the bulletins at once, once', async () => {
    getBulletins.mockReturnValue(new Promise(() => {}));
    const wrapper = mount(AvalancheBox, {
      props: { document: route as never },
      global: {
        config: {
          globalProperties: {
            $gettext: (t: string) => t,
            $language: { current: 'fr' },
            $screen: { isMobile: false },
          } as never,
        },
        directives: { translate: {} },
        stubs: {
          IconBra: true,
          IconYeti: true,
          FaIcon: true,
          RouterLink: true,
          BulletinDetail: {
            props: ['bulletins'],
            template: '<div class="bulletin-detail">{{ bulletins === null }}</div>',
          },
          ModalCard: true,
        },
      },
    });
    await vi.waitFor(() => expect(wrapper.find('.bulletin-toggle').exists()).toBe(true));
    await wrapper.find('.bulletin-toggle').trigger('click');
    expect(getBulletins).toHaveBeenCalledTimes(1);
    // being fetched by the box, not by the detail
    expect(wrapper.find('.bulletin-panel .bulletin-detail').text()).toBe('true');

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(getBulletins).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('unfolds the whole bulletin by the button on a phone (no hover)', async () => {
    const wrapper = await mountBox(true);
    await wrapper.find('.avalanche-box').trigger('pointerenter', { pointerType: 'touch' });
    expect(wrapper.find('.bulletin-panel').exists()).toBe(false);

    await wrapper.find('.bulletin-toggle').trigger('click');
    expect(wrapper.find('.bulletin-panel .bulletin-detail').attributes('data-compact')).toBe('false');
  });

  describe('on an outing', () => {
    const outing = {
      document_id: 2,
      type: 'o',
      activities: ['skitouring'],
      date_start: '2026-02-10',
      date_end: '2026-02-11',
      elevation_max: 2000,
      geometry: route.geometry,
      associations: { routes: [{ document_id: 1, elevation_max: 3000, geometry: route.geometry }] },
    };
    const mountOuting = (document: object = outing) => mountBox(false, document);

    it('fetches the bulletin of its first day, and gives the danger at its elevation', async () => {
      const wrapper = await mountOuting();

      expect(getBulletins).toHaveBeenCalledWith('FR-03', '2026-02-10', 'fr', expect.any(AbortSignal));
      expect(getBulletins).not.toHaveBeenCalledWith('FR-03', 'latest', 'fr', expect.any(AbortSignal));
      // 2 at 2000 m (the route goes up to 3000 m), not the 4 of the rating of today
      expect(wrapper.find('.icon-bra-level').text()).toBe('2');
      // no official bulletin (the PDF is the latest), nor YETI (it shows the latest too) but in the banner
      expect(wrapper.find('a[href]').exists()).toBe(false);
      expect(wrapper.find('.box-link').exists()).toBe(false);
      // so nothing in the header of the popup, and no footer
      expect(wrapper.find('.modal-actions').text()).toBe('');
      expect(wrapper.find('.modal-actions').element.children).toHaveLength(0);
      expect(wrapper.find('.modal-footer').exists()).toBe(false);
    });

    it('warns that the bulletin of a past day is not the latest, in the box and its popup', async () => {
      vi.useFakeTimers({ now: new Date('2026-02-11T12:00:00'), toFake: ['Date'] });
      const wrapper = await mountOuting();
      const banners = wrapper.findAll('.past-bulletin');

      expect(banners).toHaveLength(2);
      for (const banner of banners) {
        expect(banner.text()).toContain('Past bulletin: 2026-02-10');
        // YETI around the outing, without a route: it would replace the one the reader prepares there
        expect(JSON.parse(banner.find('.router-link').attributes('data-to')!)).toEqual({
          name: 'yeti',
          query: { bulletin: 'FR-03', bbox: '763000,5765000,767000,5769000' },
        });
      }
      expect(wrapper.find('.modal-title .modal-day').text()).toContain('2026-02-10');
    });

    it('shows in YETI all the routes of an outing without geometry', async () => {
      const other = { geom: JSON.stringify({ type: 'Point', coordinates: [775000, 5760000] }) };
      const wrapper = await mountOuting({
        ...outing,
        geometry: null,
        associations: { routes: [{ geometry: route.geometry }, { geometry: other }] },
      });
      const link = JSON.parse(wrapper.find('.past-bulletin .router-link').attributes('data-to')!);
      expect(link.query.bbox).toBe('763000,5758000,777000,5769000');
    });

    it('warns once the day of the outing is over, on a page that stays open', async () => {
      vi.useFakeTimers({ now: new Date('2026-02-10T23:50:00'), toFake: ['Date'] });
      const wrapper = await mountOuting();
      expect(wrapper.find('.past-bulletin').exists()).toBe(false);

      vi.setSystemTime(new Date('2026-02-11T00:01:00'));
      document.dispatchEvent(new Event('visibilitychange'));
      await flushPromises();
      expect(wrapper.find('.past-bulletin').exists()).toBe(true);
    });

    it('says in its title which day the risk is for', async () => {
      const several = await mountOuting();
      expect(several.find('.title').text()).toBe('Avalanche risk on the first day of the outing');
      getBulletins.mockClear();
      const one = await mountOuting({ ...outing, date_end: outing.date_start });
      expect(one.find('.title').text()).toBe('Avalanche risk on the day of the outing');
      getBulletins.mockClear();
      const ofRoute = await mountBox();
      expect(ofRoute.find('.title').text()).toBe('Avalanche risk');
      expect(ofRoute.find('.past-bulletin').exists()).toBe(false);
    });

    it('takes the elevation of its route without one, and its regions from the routes without geometry', async () => {
      const wrapper = await mountOuting({ ...outing, elevation_max: null, geometry: null });
      expect(wrapper.find('.icon-bra-level').text()).toBe('3');
      // looked up with the geometry of the route, not none
      expect(findBulletinRegions).toHaveBeenCalledWith([route.geometry]);
    });

    it('gives the bulletin of its day, even today: neither flagged expired, nor the latest PDF or YETI', async () => {
      const today = localDay(new Date());
      const wrapper = await mountOuting({ ...outing, date_start: today });
      await wrapper.find('.bulletin-toggle').trigger('click');

      expect(getBulletins).toHaveBeenCalledWith('FR-03', today, 'fr', expect.any(AbortSignal));
      // the bulletin of its day, not flagged expired once it ends (at 18:00, the outing still today)
      expect(wrapper.find('.bulletin-detail').attributes('data-historical')).toBe('true');
      expect(wrapper.find('.past-bulletin').exists()).toBe(false);
      expect(wrapper.find('a[href]').exists()).toBe(false);
      expect(wrapper.find('.router-link').exists()).toBe(false);
    });

    it('is hidden until its bulletins are there', async () => {
      getBulletins.mockReturnValue(new Promise(() => {}));
      const wrapper = await mountOuting();
      expect(wrapper.find('.avalanche-box').exists()).toBe(false);
    });

    it('is hidden when the bulletins cannot be fetched', async () => {
      getBulletins.mockRejectedValue(new Error('500'));
      const wrapper = await mountOuting();
      expect(wrapper.find('.avalanche-box').exists()).toBe(false);
    });

    it('is hidden when no bulletin is stored for the day', async () => {
      getBulletins.mockResolvedValue([]);
      const wrapper = await mountOuting();
      expect(wrapper.find('.avalanche-box').exists()).toBe(false);
    });

    it('shows the day of the bulletin when it is not the one of the outing', async () => {
      getBulletins.mockResolvedValue([{ ...bulletin, customData: { ALBINA: { mainDate: '2026-02-11' } } }]);
      const wrapper = await mountOuting();
      expect(wrapper.text()).toContain('2026-02-11');
    });

    it('is not shown for other activities', async () => {
      const wrapper = mount(AvalancheBox, {
        props: { document: { ...outing, activities: ['hiking'] } as never },
        global: { config: { globalProperties: { $gettext: (t: string) => t, $language: { current: 'fr' } } as never } },
      });
      expect(wrapper.find('.avalanche-box').exists()).toBe(false);
    });
  });
});
