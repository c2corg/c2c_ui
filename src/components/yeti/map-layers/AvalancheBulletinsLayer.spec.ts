import { flushPromises, mount } from '@vue/test-utils';
import Feature from 'ol/Feature';
import MultiPolygon from 'ol/geom/MultiPolygon';
import type Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import type Style from 'ol/style/Style';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import AvalancheBulletinsLayer from './AvalancheBulletinsLayer.vue';
import { fakeMap, provideFrom } from './test-utils';

import { useYetixStore } from '@/components/yeti/yetix';
import avalancheBulletins, { type RegionRating } from '@/js/apis/avalanche-bulletin-service';
import { fakeGettext } from '@/js/gettext-test-utils';

const getRegionFeatures = vi.fn();
vi.mock('@/js/apis/avalanche-regions', () => ({ getRegionFeatures: () => getRegionFeatures() }));

const region = (id: string, name = id) =>
  new Feature({
    id,
    name,
    country: 'FR',
    geometry: new Polygon([
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ]),
  });
const rating = (regionId: string, extra: Partial<RegionRating> = {}): RegionRating => ({
  regionId,
  mainDate: '2026-12-15',
  maxRating: 3,
  problems: ['wind_slab', 'gliding_snow'],
  validEnd: new Date(Date.now() + 3600_000).toISOString(),
  groupId: null,
  ...extra,
});

let Yetix: ReturnType<typeof useYetixStore>;
let getLatestRatings: ReturnType<typeof vi.spyOn>;
let getServices: ReturnType<typeof vi.spyOn>;

const mountLayer = async () => {
  const map = fakeMap();
  const wrapper = mount(AvalancheBulletinsLayer, {
    global: {
      provide: provideFrom(map),
      stubs: { FaIcon: true },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $language: { current: 'en' },
          $dateUtils: { toLocalizedString: (date: Date) => date.toISOString().slice(0, 16) },
        } as never,
      },
      directives: { translate: {} },
    },
  });
  await flushPromises();
  const group = map.addLayer.mock.calls[0][0];
  const [neutral, rated] = group.getLayers().getArray();
  // the styles of a region: undefined when the layer does not draw it
  const styles = (feature: Feature) => ({
    neutral: neutral.getStyleFunction()(feature, 1) as Style | undefined,
    rated: rated.getStyleFunction()(feature, 1) as Style | undefined,
  });
  return { wrapper, map, group, neutral, rated, styles };
};

describe('AvalancheBulletinsLayer', () => {
  beforeEach(() => {
    Yetix = useYetixStore();
    Yetix.setShowAvalancheBulletins(true);
    getRegionFeatures.mockResolvedValue([region('FR-03', 'Mont-Blanc'), region('FR-04'), region('IT-MeteoMont-1')]);
    getLatestRatings = vi.spyOn(avalancheBulletins, 'getLatestRatings').mockResolvedValue([rating('FR-03')]);
    getServices = vi.spyOn(avalancheBulletins, 'getServices').mockResolvedValue([]);
  });
  afterEach(() => {
    Yetix.setShowAvalancheBulletins(false);
    vi.restoreAllMocks();
    getRegionFeatures.mockReset();
  });

  it('colours a region by its numeric rating, the others neutral', async () => {
    getLatestRatings.mockResolvedValue([rating('FR-03', { maxRating: 3 }), rating('FR-04', { maxRating: 1 })]);
    const { styles, group } = await mountLayer();
    const [high, low, unrated] = group.getLayers().getArray()[0].getSource().getFeatures();

    const fill = (feature: Feature) => styles(feature).rated!.getFill()!.getColor() as string;
    expect(styles(high).neutral).toBeUndefined();
    // a rating read as 0 would give every region the colour of the level 0
    expect(fill(high)).not.toBe(fill(low));
    expect(fill(high)).toBe(fill(high));
    expect(styles(unrated).rated).toBeUndefined();
  });

  it('keeps a region with no rating neutral, and one whose bulletin is over', async () => {
    getLatestRatings.mockResolvedValue([
      rating('FR-03', { maxRating: null }),
      rating('FR-04', { validEnd: new Date(Date.now() - 1000).toISOString() }),
    ]);
    const { styles, group } = await mountLayer();
    const [noRating, over] = group.getLayers().getArray()[0].getSource().getFeatures();

    expect(styles(noRating).rated).toBeUndefined();
    expect(styles(noRating).neutral).toBeDefined();
    expect(styles(over).rated).toBeUndefined();
    expect(styles(over).neutral).toBeDefined();
  });

  it('draws a MeteoMont region only when it is covered', async () => {
    const { styles, group } = await mountLayer();
    const meteoMont = group.getLayers().getArray()[0].getSource().getFeatures()[2];
    expect(styles(meteoMont).neutral).toBeUndefined();
    expect(styles(meteoMont).rated).toBeUndefined();

    // a row with no danger still tells it is covered
    getLatestRatings.mockResolvedValue([rating('IT-MeteoMont-1', { maxRating: null })]);
    const covered = await mountLayer();
    const feature = covered.group.getLayers().getArray()[0].getSource().getFeatures()[2];
    expect(covered.styles(feature).neutral).toBeDefined();
  });

  it('asks again for what failed the next time the layer is shown, not for what it has', async () => {
    getRegionFeatures.mockRejectedValueOnce(new Error('503'));
    getLatestRatings.mockRejectedValueOnce(new Error('503'));
    getServices.mockRejectedValueOnce(new Error('503'));
    getServices.mockResolvedValue([{ regions: ['FR-03'], coverage: 'rating' } as never]);
    const { group } = await mountLayer();
    const source = group.getLayers().getArray()[0].getSource();
    expect(source.getFeatures()).toHaveLength(0);

    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();

    expect(source.getFeatures()).toHaveLength(3);
    expect(getRegionFeatures).toHaveBeenCalledTimes(2);
    expect(getLatestRatings).toHaveBeenCalledTimes(2);
    expect(getServices).toHaveBeenCalledTimes(2);

    // all there: shown again, nothing asked, no region drawn twice
    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect(getRegionFeatures).toHaveBeenCalledTimes(2);
    expect(getLatestRatings).toHaveBeenCalledTimes(2);
    expect(getServices).toHaveBeenCalledTimes(2);
    expect(source.getFeatures()).toHaveLength(3);
  });

  it('asks again for ratings or services that came back empty', async () => {
    getLatestRatings.mockResolvedValue([]);
    await mountLayer();
    expect(getLatestRatings).toHaveBeenCalledTimes(1);
    expect(getServices).toHaveBeenCalledTimes(1);

    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();
    expect(getLatestRatings).toHaveBeenCalledTimes(2);
    expect(getServices).toHaveBeenCalledTimes(2);
  });

  it('retries only the ratings when the regions are there', async () => {
    getLatestRatings.mockRejectedValueOnce(new Error('503'));
    const { group, styles } = await mountLayer();
    const source = group.getLayers().getArray()[0].getSource();
    // the regions are drawn, neutral
    expect(styles(source.getFeatures()[0]).neutral).toBeDefined();

    Yetix.setShowAvalancheBulletins(false);
    await nextTick();
    Yetix.setShowAvalancheBulletins(true);
    await flushPromises();

    expect(getRegionFeatures).toHaveBeenCalledTimes(1);
    expect(source.getFeatures()).toHaveLength(3);
    expect(styles(source.getFeatures()[0]).rated).toBeDefined();
  });

  it('asks again when the regions are not served yet (none), and fetches the ratings again once old', async () => {
    getRegionFeatures.mockResolvedValueOnce([]);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const { group } = await mountLayer();
      const source = group.getLayers().getArray()[0].getSource();
      expect(source.getFeatures()).toHaveLength(0);

      Yetix.setShowAvalancheBulletins(false);
      await nextTick();
      Yetix.setShowAvalancheBulletins(true);
      await flushPromises();
      expect(source.getFeatures()).toHaveLength(3);
      expect(getLatestRatings).toHaveBeenCalledTimes(1);

      // 20 minutes later: the ratings may have changed
      vi.setSystemTime(Date.now() + 20 * 60_000);
      Yetix.setShowAvalancheBulletins(false);
      await nextTick();
      Yetix.setShowAvalancheBulletins(true);
      await flushPromises();
      expect(getLatestRatings).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('the danger diamonds', () => {
    const iconOf = (iconLayer: { getStyleFunction: () => (f: Feature, r: number) => Style | undefined }, f: Feature) =>
      iconLayer.getStyleFunction()(f, 1);
    const pointOf = (style: Style, f: Feature) => (style.getGeometryFunction()(f) as Point).getCoordinates();

    it('puts one diamond, at a point inside the region, on each rated region only', async () => {
      getLatestRatings.mockResolvedValue([
        rating('FR-03', { maxRating: 3 }),
        rating('FR-04', { maxRating: null }),
        rating('IT-MeteoMont-1', { maxRating: 2 }),
      ]);
      const { group, neutral } = await mountLayer();
      const icons = group.getLayers().getArray()[2];
      const [rated, noRating, meteoMont] = neutral.getSource().getFeatures();

      // zoomed in only (the former layer drew them from zoom 8)
      expect(icons.getMinZoom()).toBeLessThan(8);
      expect(icons.getMinZoom()).toBeGreaterThan(7.9);
      const style = iconOf(icons, rated)!;
      expect(style.getImage()).toBeDefined();
      const [x, y] = pointOf(style, rated);
      expect(
        new Polygon([
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
          ],
        ]).intersectsCoordinate([x, y])
      ).toBe(true);
      expect(iconOf(icons, noRating)).toBeUndefined();
      expect(iconOf(icons, meteoMont)).toBeDefined();
    });

    it('draws no diamond when the region has no current rating, one per level otherwise', async () => {
      getLatestRatings.mockResolvedValue([rating('FR-03', { maxRating: 3 }), rating('FR-04', { maxRating: 3 })]);
      const { group, neutral } = await mountLayer();
      const icons = group.getLayers().getArray()[2];
      const [a, b, unrated] = neutral.getSource().getFeatures();

      expect(iconOf(icons, unrated)).toBeUndefined();
      // the same cached style for the same level
      expect(iconOf(icons, a)).toBe(iconOf(icons, b));
    });

    it('uses the interior point of the largest polygon of a multi-polygon region', async () => {
      const big = [
        [
          [10, 10],
          [20, 10],
          [20, 20],
          [10, 20],
          [10, 10],
        ],
      ];
      const small = [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ];
      const multi = new Feature({ id: 'FR-03', name: 'multi', geometry: new MultiPolygon([[small[0]], [big[0]]]) });
      getRegionFeatures.mockResolvedValue([multi]);
      const { group } = await mountLayer();
      const style = iconOf(group.getLayers().getArray()[2], multi)!;
      const [x, y] = pointOf(style, multi);

      expect(x).toBeGreaterThan(10);
      expect(x).toBeLessThan(20);
      expect(y).toBeGreaterThan(10);
      expect(y).toBeLessThan(20);
    });
  });

  describe('the popup of a region', () => {
    const click = async (id: string) => {
      const mounted = await mountLayer();
      const feature = mounted.group
        .getLayers()
        .getArray()[0]
        .getSource()
        .getFeatures()
        .find((f: Feature) => f.get('id') === id);
      (mounted.wrapper.vm as unknown as { onMapClick: (e: unknown, f: Feature) => void }).onMapClick(
        { coordinate: [0, 0] },
        feature
      );
      await nextTick();
      return mounted.wrapper;
    };

    it('names the danger level as text, shows its validity and the problems, with their names', async () => {
      const wrapper = await click('FR-03');

      expect(wrapper.find('svg[role="img"][aria-label="Danger level 3"]').exists()).toBe(true);
      expect(wrapper.text()).toContain('Mont-Blanc');
      expect(wrapper.text()).toContain('Validity date:');
      const problems = wrapper
        .findAll('.problems [title], .problems [aria-label]')
        .map((el) => el.attributes('title') ?? el.attributes('aria-label'));
      expect(problems).toEqual(['Wind slab', 'Gliding snow']);
    });

    it('shows the new rating in the open popup once the old ones are fetched again', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        getLatestRatings.mockResolvedValueOnce([rating('FR-03', { maxRating: 1 })]);
        const mounted = await mountLayer();
        const feature = mounted.neutral.getSource().getFeatures()[0];
        // 20 minutes later: asked again on the click, and the popup follows the answer
        vi.setSystemTime(Date.now() + 20 * 60_000);
        getLatestRatings.mockResolvedValue([
          rating('FR-03', { maxRating: 3, validEnd: new Date(Date.now() + 3600_000).toISOString() }),
        ]);
        (mounted.wrapper.vm as unknown as { onMapClick: (e: unknown, f: Feature) => void }).onMapClick(
          { coordinate: [0, 0] },
          feature
        );
        await nextTick();
        expect(mounted.wrapper.find('svg[role="img"]').attributes('aria-label')).toBe('Danger level 1');
        await flushPromises();
        expect(mounted.wrapper.find('svg[role="img"]').attributes('aria-label')).toBe('Danger level 3');
      } finally {
        vi.useRealTimers();
      }
    });

    it('has no level for a region with no rating', async () => {
      getLatestRatings.mockResolvedValue([rating('FR-03', { maxRating: null })]);
      const wrapper = await click('FR-03');

      expect(wrapper.find('svg[role="img"]').exists()).toBe(false);
      expect(wrapper.text()).toContain('No avalanche bulletin right now');
    });
  });
});
