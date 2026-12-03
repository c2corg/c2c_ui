import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import AvalancheBulletinsLayer from './AvalancheBulletinsLayer.vue';
import NivosesLayer from './NivosesLayer.vue';
import { mountInMap } from './test-utils';

import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import ol from '@/js/libs/ol';

vi.mock('@/components/yeti/yetix', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/components/yeti/yetix')>();
  return {
    ...original,
    useYetixStore: () => {
      const Yetix = original.useYetixStore();
      // no request for the areas
      Yetix.fetchAreas = () => new Promise(() => {});
      return Yetix;
    },
  };
});

describe('yeti map layer links', () => {
  it('link to the http(s) addresses of the data only', async () => {
    const { wrapper } = mountInMap(NivosesLayer);
    const feature = new ol.Feature({
      geometry: new ol.geom.Point([650000, 5750000]),
      name: 'Beacon',
      massif: 'Mont-Blanc',
      url1: 'javascript:alert(1)',
      url2: 'https://www.meteo.example/nivose',
      selectedStyle: new ol.style.Style({ image: new ol.style.Icon({ src: 'data:,selected' }) }),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (wrapper.vm as any).onMapClick({}, feature);
    await nextTick();

    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('https://www.meteo.example/nivose');
    expect(hrefs.join(' ')).not.toMatch(/javascript/);
  });

  it('keep the link of the official bulletin, relative with the dev proxy', async () => {
    vi.spyOn(avalancheBulletins, 'pdfUrl').mockReturnValue('/api-prod/avalanche-bulletins/regions/FR-03/latest/pdf');
    const { wrapper } = mountInMap(AvalancheBulletinsLayer);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const vm = wrapper.vm as any;

    vm.overlayData = {
      ...vm.overlayData,
      regionId: 'FR-03',
      urls: [
        { title: 'Evil', url: 'javascript:alert(1)' },
        { title: 'Other', url: 'https://www.bulletin.example/fr-03' },
      ],
    };
    await nextTick();

    expect(vm.overlayUrls).toEqual([
      { title: 'Météo-France', url: '/api-prod/avalanche-bulletins/regions/FR-03/latest/pdf' },
      { title: 'Evil', url: undefined },
      { title: 'Other', url: 'https://www.bulletin.example/fr-03' },
    ]);
  });
});
