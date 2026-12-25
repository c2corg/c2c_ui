import { beforeEach, describe, expect, it, vi } from 'vitest';

import { httpResponse } from '@/js/apis/http-test-utils';
import { fromLonLat, toLonLat } from '@/js/geo/projection';

const stored = () => JSON.parse(window.localStorage.getItem('Yeti.preferences') ?? '{}');

// fresh modules for each test, as for each page load: Yetix is a singleton, and local-storage caches what it read
const loadYetix = async () => {
  vi.resetModules();
  const { mount } = await import('@vue/test-utils');
  const { useYetixStore } = await import('./yetix');
  const { createPinia, setActivePinia } = await import('pinia');
  setActivePinia(createPinia());
  const Yetix = useYetixStore();
  const { default: http } = await import('@/js/apis/http');
  vi.spyOn(http, 'get').mockResolvedValue(httpResponse({ data: 'got' }));
  const { h, nextTick } = await import('vue');
  return { Yetix, http, h, mount, nextTick };
};

describe('Yetix store', () => {
  beforeEach(() => window.localStorage.clear());

  it('exposes the default state', async () => {
    const { Yetix } = await loadYetix();

    expect(Yetix.BLEND_MODES_MAX_ZOOM).toBe(10);
    expect(Yetix.VALID_MINIMUM_MAP_ZOOM).toBe(13);
    expect(Yetix.featuresTitle).toBe('New route');
    expect(Yetix.hasFeatures).toBe(false);
    expect(Yetix.showYeti).toBe(false);
    expect(Yetix.method).toEqual({ type: null, orientation: [], potentialDanger: null, wetSnow: false, groupSize: 1 });
  });

  it('changes its state through its setters', async () => {
    const { Yetix } = await loadYetix();

    Yetix.setMethod('groupSize', 4);
    Yetix.setBra('high', 3);
    Yetix.setYetiOk(true);
    Yetix.setWinterRoutes([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } }]);

    expect(Yetix.method.groupSize).toBe(4);
    expect(Yetix.bra.high).toBe(3);
    expect(Yetix.yetiOk).toBe(true);
    expect(Yetix.showYeti).toBe(true);
    expect(Yetix.hasWinterRoutes).toBe(true);
  });

  it('stores the drawn route, rounded to the meter, and its title', async () => {
    const { Yetix } = await loadYetix();

    // in degrees: stored in web mercator metres, as before
    Yetix.setFeatures([
      [
        [...toLonLat([650000.4, 5750000.6]), 1200.2],
        [...toLonLat([650100, 5750100]), 1300],
      ],
    ]);
    Yetix.setFeaturesTitle('Pointe Percée');

    expect(Yetix.hasFeatures).toBe(true);
    expect(stored()['yeti-map-features']).toEqual([
      [
        [650000, 5750001, 1200],
        [650100, 5750100, 1300],
      ],
    ]);
    expect(stored()['yeti-map-features-title']).toBe('Pointe Percée');
  });

  it('stores the overlays shown', async () => {
    const { Yetix } = await loadYetix();
    Yetix.setDefault();

    Yetix.setShowNivoses(true);
    Yetix.setShowFfvl(false);
    Yetix.setShowAreas(true);
    Yetix.setDataAvalancheAll(true);

    expect(Yetix.showNivoses).toBe(true);
    const overlays = { nivoses: true, ffvl: false, areas: true, dataAvalancheAll: true };
    expect(stored()['yeti-map-layers-overlays']).toMatchObject(overlays);
    // the next visit
    Yetix.leave();
    Yetix.setDefault();
    expect([Yetix.showNivoses, Yetix.showFfvl, Yetix.showAreas, Yetix.dataAvalancheAll]).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it('keeps the overlays another tab stored meanwhile', async () => {
    const { Yetix } = await loadYetix();
    Yetix.setDefault();
    window.localStorage.setItem('Yeti.preferences', JSON.stringify({ 'yeti-map-layers-overlays': { nivoses: true } }));
    Yetix.setShowAreas(true);
    expect(stored()['yeti-map-layers-overlays']).toEqual({ nivoses: true, areas: true });
  });

  it('keeps the overlays of Yeti and those of the other maps apart', async () => {
    const { Yetix } = await loadYetix();
    // on another map
    Yetix.setShowRomma(true);
    expect(stored()['yeti-map-layers-overlays']).toBeUndefined();

    Yetix.setDefault();
    expect(Yetix.showRomma).toBeFalsy();
    Yetix.setShowNivoses(true);

    Yetix.leave();
    expect([Yetix.showRomma, Yetix.showNivoses]).toEqual([true, false]);
    Yetix.setShowNivoses(false);
    Yetix.setShowFlowcapt(true);

    Yetix.setDefault();
    expect(Yetix.showNivoses).toBe(true);
    expect(Yetix.showRomma).toBeFalsy();
    expect(Yetix.showFlowcapt).toBeFalsy();
  });

  it('gives the airspaces back to the other maps after a visit to Yeti', async () => {
    const { Yetix } = await loadYetix();
    // on a map of paragliding
    Yetix.setShowAirspaces(true);

    Yetix.setDefault();
    expect(Yetix.showAirspaces).toBe(false);

    Yetix.leave();
    expect(Yetix.showAirspaces).toBe(true);
  });

  it('shows the bulletins and the ski routes of a link without keeping the choice', async () => {
    window.localStorage.clear();
    const { Yetix } = await loadYetix();
    Yetix.setDefault();
    Yetix.setShowAvalancheBulletins(true, false);
    Yetix.setShowWinterRoute(true, false);
    expect([Yetix.showAvalancheBulletins, Yetix.showWinterRoute]).toEqual([true, true]);
    expect(stored()['yeti-map-layers-overlays']).toMatchObject({ avalanche: false, winterRoute: false });
    Yetix.setShowWinterRoute(true);
    expect(stored()['yeti-map-layers-overlays']).toMatchObject({ avalanche: false, winterRoute: true });
  });
  it('resets to defaults, then restores the stored overlays and route', async () => {
    window.localStorage.setItem(
      'Yeti.preferences',
      JSON.stringify({
        'yeti-map-layers-overlays': { avalanche: true, romma: true },
        'yeti-map-features': [
          [
            [1, 2, 3],
            [4, 5, 6],
          ],
        ],
        'yeti-map-features-title': 'Saved route',
      })
    );
    const { Yetix } = await loadYetix();
    Yetix.setMethod('groupSize', 4);
    Yetix.setMapZoom(12);

    Yetix.setDefault();

    expect(Yetix.method.groupSize).toBe(1);
    expect(Yetix.mapZoom).toBe(0);
    expect(Yetix.showAvalancheBulletins).toBe(true);
    expect(Yetix.showRomma).toBe(true);
    expect(Yetix.showNivoses).toBe(undefined);
    expect(Yetix.features).toHaveLength(1);
    // stored in web mercator metres, read in degrees: three values, the elevation once
    expect(Yetix.features[0].every((position) => position.length === 3)).toBe(true);
    expect(
      Yetix.features[0].map((position) => [...fromLonLat(position.slice(0, 2)).map(Math.round), position[2]])
    ).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(Yetix.features[0][0]).toEqual([expect.closeTo(1 / 111319.49, 7), expect.closeTo(2 / 111325.14, 7), 3]);
    expect(Yetix.featuresTitle).toBe('Saved route');
  });

  it('resets the state left by the previous visit', async () => {
    const { Yetix } = await loadYetix();
    Yetix.addLayerToYetiLayersSelector({ title: 'Risk', checked: true }, 0);
    Yetix.setYetiData('<xml />');
    Yetix.setYetiLegend({ items: [], attributions: [], comment: {} });
    Yetix.setDefault();

    // the defaults were shared, and changed in place by the selectors; the values null by default were kept
    expect(Yetix.yetiLayersSelector).toEqual([]);
    expect(Yetix.yetiData).toBe(null);
    expect(Yetix.yetiLegend).toBe(null);
  });

  it('calls the yeti API', async () => {
    const { Yetix, http } = await loadYetix();

    await expect(Yetix.fetchAreas()).resolves.toEqual(httpResponse({ data: 'got' }));
    expect(http.get).toHaveBeenCalledWith('https://api.ensg.eu/yeti-extent');
  });

  it('updates the components using it', async () => {
    const { Yetix, h, mount, nextTick } = await loadYetix();
    const wrapper = mount({ render: () => h('p', Yetix.showYeti ? `zoom ${Yetix.mapZoom}` : 'off') });
    expect(wrapper.text()).toBe('off');

    Yetix.setShowYeti(true);
    Yetix.setMapZoom(14);
    await nextTick();

    expect(wrapper.text()).toBe('zoom 14');
  });
});
