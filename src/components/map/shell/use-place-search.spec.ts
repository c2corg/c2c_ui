import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';

import { FakeMap } from '../maplibre-mock';
import { mapGlobal } from '../test-utils';

import { usePlaceSearch } from './use-place-search';

import photon from '@/js/apis/photon';

vi.mock('maplibre-gl', () => import('../maplibre-mock'));
vi.mock('@/js/apis/photon', () => ({ default: { getPropositions: vi.fn(() => ({ data: { features: [] } })) } }));

describe('usePlaceSearch', () => {
  function mountSearch() {
    const map = new FakeMap({
      style: { version: 8, sources: {}, layers: [] },
      container: document.createElement('div'),
    });
    const onRecenter = vi.fn();
    let search!: ReturnType<typeof usePlaceSearch>;
    mount(
      defineComponent({
        setup() {
          search = usePlaceSearch({ map: () => map as never }, { onRecenter });
          return () => null;
        },
      }),
      { global: mapGlobal() }
    );
    return { map, search, onRecenter };
  }

  it('searches from 3 letters, near the centre of the map', () => {
    const { search } = mountSearch();
    search.search('Ch');
    expect(search.shown.value).toBe(false);

    search.search('Cham');
    expect(search.shown.value).toBe(true);
    expect(photon.getPropositions).toHaveBeenCalledWith('Cham', 'fr', [expect.closeTo(6.8), 45.9]);
  });

  it('recenters on the extent of a place, else on its point, and tells the owner', () => {
    const { map, search, onRecenter } = mountSearch();
    search.recenterOn({
      geometry: { coordinates: [6.87, 45.92] },
      properties: { extent: [6.8, 46, 6.9, 45.8] } as never,
    });
    // from W N E S to W S E N
    expect(map.cameras.at(-1)).toEqual({ bounds: [6.8, 45.8, 6.9, 46] });

    search.recenterOn({ geometry: { coordinates: [6.87, 45.92] }, properties: {} });
    expect(map.cameras.at(-1)).toEqual({ center: [6.87, 45.92], zoom: 15 });
    expect(onRecenter).toHaveBeenCalledTimes(2);
    expect(search.shown.value).toBe(false);
  });
});
