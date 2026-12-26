import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PartnerOutingsMap from './PartnerOutingsMap.vue';
import { c2cOuting, geometry, partnerOuting, track } from './fixtures';

import type { PartnerOuting } from '@/js/apis/partner-outings-service';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the map of the site, stubbed: what the wrapper gives it and what it tells back
const MapView = {
  name: 'LazyMapView',
  props: {
    documents: { type: Array, default: null },
    highlightedDocument: { type: Object, default: null },
    initialExtent: { type: Array, default: null },
    syncUrl: Boolean,
    showFilterControl: Boolean,
  },
  template: '<div class="map-view" />',
};

const mountMap = (props: Record<string, unknown> = {}) =>
  shallowMount(PartnerOutingsMap, {
    props: props as never,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { LazyMapView: MapView },
    },
  });

const outings: PartnerOuting[] = [
  c2cOuting({ geometry: geometry('route') }),
  partnerOuting({ geometry: geometry('start') }),
  partnerOuting({ id: 'skitour:2', source: 'skitour', geometry: geometry('area_centroid') }),
  partnerOuting({ id: 'gulliver:3', geometry: null }),
];

const mapView = (wrapper: ReturnType<typeof mountMap>) => wrapper.findComponent(MapView);
const documents = (wrapper: ReturnType<typeof mountMap>) => mapView(wrapper).props('documents') as C2cDocument[];

describe('PartnerOutingsMap', () => {
  it('gives the map of the site the outings as documents, the filter on its extent in the link', () => {
    const wrapper = mountMap({ outings, initialExtent: [1, 2, 3, 4] });
    expect(documents(wrapper).map((document) => document.id)).toEqual([
      'c2c:77',
      'gulliver:1',
      'skitour:2',
      'gulliver:3',
    ]);
    expect(mapView(wrapper).props()).toMatchObject({
      initialExtent: [1, 2, 3, 4],
      syncUrl: true,
      showFilterControl: true,
    });
    // ski outings: the avalanches, the bulletins and the ski routes are offered
    expect(mapView(wrapper).vm.$attrs['snow-overlays']).toBe('');
  });

  it('explains the colours of the located outings, and the approximate style only when some are', async () => {
    const wrapper = mountMap({ outings });
    const legend = wrapper.find('[data-test="legend"]');
    expect(legend.findAll('li').map((item) => item.text())).toContain('camptocamp');
    expect(legend.text()).toContain('Gulliver');
    expect(legend.text()).toContain('Skitour');
    expect(wrapper.find('[data-test="legend-approximate"]').exists()).toBe(true);

    await wrapper.setProps({ outings: [outings[1], outings[3]] });
    expect(wrapper.find('[data-test="legend"]').text()).not.toContain('camptocamp');
    expect(wrapper.find('[data-test="legend-approximate"]').exists()).toBe(false);
  });

  it('highlights the outing named by the list, and tells the list of the one under the pointer', async () => {
    const wrapper = mountMap({ outings, highlightedId: 'skitour:2' });
    expect((mapView(wrapper).props('highlightedDocument') as C2cDocument).id).toBe('skitour:2');

    mapView(wrapper).vm.$emit('highlight-document', documents(wrapper)[1]);
    mapView(wrapper).vm.$emit('highlight-document', null);
    expect(wrapper.emitted('highlight')).toEqual([['gulliver:1'], [null]]);
  });

  it('gives its extent after each move, and its centre after a move of the user only', () => {
    const wrapper = mountMap({ outings });
    const [x, y] = fromLonLat([7, 46]);
    const extent = [x - 1000, y - 1000, x + 1000, y + 1000];
    mapView(wrapper).vm.$emit('move', extent, false);
    expect(wrapper.emitted('move')).toEqual([[extent]]);
    expect(wrapper.emitted('center-change')).toBeUndefined();

    mapView(wrapper).vm.$emit('move', extent, true);
    const [center] = wrapper.emitted('center-change')![0] as [number[]];
    expect(center[0]).toBeCloseTo(7, 6);
    expect(center[1]).toBeCloseTo(46, 6);
  });

  describe('track', () => {
    const outing = outings[1];

    it('adds the track as a line of its outing, with the credit of its source', () => {
      const wrapper = mountMap({ outings, track: track(), trackOuting: outing });
      const line = documents(wrapper).at(-1)!;
      expect(line.id).toBe('gulliver:1');
      expect(JSON.parse(line.geometry!.geom_detail!).type).toBe('LineString');
      const credit = wrapper.find('[data-test="track-credit"]');
      expect(credit.text()).toBe('Track: Marco on gulliver.it (CC BY-SA 4.0)');
      expect(credit.find('a').attributes('href')).toBe('https://gulliver.it/gita/1/');
    });

    it('does not repeat a licence the attribution already names', () => {
      const attribution = '© Marco / gulliver.it — CC BY-SA 4.0';
      const wrapper = mountMap({ outings, track: track({ attribution }), trackOuting: outing });
      expect(wrapper.find('[data-test="track-credit"]').text()).toBe(`Track: ${attribution}`);
    });

    it('has no line nor credit without a track', () => {
      const wrapper = mountMap({ outings, track: null, trackOuting: outing });
      expect(documents(wrapper)).toHaveLength(outings.length);
      expect(wrapper.find('[data-test="track-credit"]').exists()).toBe(false);
    });
  });
});
