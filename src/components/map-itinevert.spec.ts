// the map and Itinévert components moved to <script setup lang="ts">: what their scripts do
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import DropdownButton from './generics/DropdownButton.vue';
import ItinevertFilterView from './itinevert/ItinevertFilterView.vue';
import ItinevertLoadingView from './itinevert/ItinevertLoadingView.vue';
import ItinevertPageSelector from './itinevert/ItinevertPageSelector.vue';
import BiodivInformation from './map/BiodivInformation.vue';
import GpsFileUpload from './map/GpsFileUpload.vue';
import LayerButton from './map/LayerButton.vue';
import SwissProtectionAreaInformation from './map/SwissProtectionAreaInformation.vue';

import { MAX_ROUTE_THRESHOLD } from '@/js/apis/itinevert-service';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const globalProperties = {
  $gettext: fakeGettext,
  $ngettext: fakeNgettext,
  $language: { current: 'de' },
  $filters: { uppercaseFirstLetter: (text: string) => text },
  $dateUtils: {
    month: (index: number) => MONTHS[index],
    // one run of months, possibly across the new year
    hasSinglePeriod: (period: boolean[]) => {
      const runs = period.map(Number).join('').split(/0+/).filter(Boolean).length;
      return runs <= 1 || (runs === 2 && period[0] && period[11]);
    },
  },
};
const ModalWindow = defineComponent({
  name: 'ModalWindow',
  setup: (_, { expose, slots }) => {
    expose({ show() {} });
    return () => h('div', [slots.header?.(), slots.default?.()]);
  },
});
const InputSlider = defineComponent({
  name: 'InputSlider',
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup: () => () => h('i'),
});
const global = {
  config: { globalProperties: globalProperties as never },
  components: { ModalWindow, InputSlider },
  stubs: { FaIcon: true },
  directives: { translate: {} },
};

describe('ItinevertLoadingView', () => {
  it('shows the progress in percent', () => {
    const percent = (progress: number, total: number) =>
      mount(ItinevertLoadingView, { props: { progress, total, isSpinner: false }, global }).text();

    expect(percent(5, 20)).toContain('25');
    expect(percent(5, 0)).toContain('0');
  });
});

describe('ItinevertPageSelector', () => {
  it('pages through the documents, and changes the number per page', async () => {
    const wrapper = mount(ItinevertPageSelector, {
      props: { documents: { total: 75 }, offset: 30, limit: 30 },
      global: { ...global, components: { ...global.components, DropdownButton } },
    });
    expect(wrapper.text()).toContain('31-60');

    const [previous, next] = wrapper.findAll('.pagination-link:not(.is-disabled)');
    await previous.trigger('click');
    await next.trigger('click');
    await wrapper.findAll('.dropdown-item')[2].trigger('click');

    expect(wrapper.emitted('paginate')).toEqual([[[0, 30]], [[60, 30]], [[30, 100]]]);
  });
});

describe('ItinevertFilterView', () => {
  it('counts the routes, and allows the results under the maximum', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { render: () => null } }],
    });
    await router.push('/?act=skitouring');
    const wrapper = mount(ItinevertFilterView, {
      props: { filteredRoutes: { total: MAX_ROUTE_THRESHOLD + 1 } },
      global: { ...global, plugins: [router], stubs: { ...global.stubs, QueryItem: true, DropdownButton: true } },
    });
    const showResults = () => wrapper.findAll('.filter-buttons button')[1];

    expect(wrapper.text().replace(/\s+/g, ' ')).toContain(`${MAX_ROUTE_THRESHOLD + 1} / ${MAX_ROUTE_THRESHOLD} routes`);
    expect(showResults().attributes('disabled')).toBeDefined();

    await wrapper.setProps({ filteredRoutes: { total: 12 } });
    expect(showResults().attributes('disabled')).toBeUndefined();
    await showResults().trigger('click');
    expect(wrapper.emitted('computeJourneyReachableRoutes')).toHaveLength(1);
  });
});

describe('BiodivInformation', () => {
  const mountPeriod = (period: boolean[]) =>
    mount(BiodivInformation, {
      props: { data: { name: 'Zone', description: 'a<br>b &amp; c', period } },
      global,
    });
  const periodOf = (period: boolean[]) => mountPeriod(period).find('.biodiv-months').attributes('aria-label');
  const months = (...indexes: number[]) => MONTHS.map((_, index) => indexes.includes(index));

  it('names the period, across the new year too', () => {
    expect(periodOf(months(...MONTHS.map((_, index) => index)))).toBe('whole year');
    expect(periodOf(months(11, 0, 1))).toBe('dec to feb');
    expect(periodOf(months(0, 5))).toBe('jan, jun');
  });

  it('shows the twelve months, those of the period marked', () => {
    const calendar = mountPeriod(months(11, 0, 1)).findAll('.biodiv-month');
    expect(calendar.map((month) => month.text()).join('')).toBe('JFMAMJJASOND');
    expect(calendar.map((month) => month.classes('is-sensitive'))).toEqual(
      MONTHS.map((_, i) => [0, 1, 11].includes(i))
    );
    expect(calendar[0].attributes('title')).toBe('Jan: Sensitive period');
    expect(calendar[2].attributes('title')).toBe('Mar: Non sensitive period');
  });

  it('decodes the description, a paragraph per line', () => {
    expect(
      mountPeriod(months(0))
        .findAll('.area-description p')
        .map((p) => p.text())
    ).toEqual(['a', 'b & c']);
  });

  it("gives our advice for an area that Biodiv'Sports does not describe", () => {
    const wrapper = mount(BiodivInformation, {
      props: { data: { title: 'Zone', kind: 'grouse', description: '', period: months(0) } },
      global,
    });
    expect(wrapper.find('.area-description').text()).toContain('keep to the existing tracks');
  });

  it('shows its contact, cleaned of what could run, and its links', () => {
    const wrapper = mount(BiodivInformation, {
      props: {
        data: {
          name: 'Zone',
          period: months(0),
          contact: 'Office<br /><br />04 00 00 00 00<img src=x onerror="alert(1)">',
          infoUrl: 'https://biodiv-sports.fr/area/1',
          kmlUrl: 'https://biodiv-sports.fr/area/1.kml',
        },
      },
      global,
    });
    expect(wrapper.find('.area-contact').text()).toContain('04 00 00 00 00');
    expect(wrapper.find('.area-contact').html()).not.toContain('onerror');
    expect(wrapper.find('.area-contact br').exists()).toBe(true);
    expect(wrapper.findAll('.area-links a').map((link) => link.attributes('href'))).toEqual([
      'https://biodiv-sports.fr/area/1',
      'https://biodiv-sports.fr/area/1.kml',
    ]);
    // none without one
    expect(mountPeriod(months(0)).find('.area-contact').exists()).toBe(false);
  });

  it('is a sheet of the map, as those of the documents, with its header', () => {
    const wrapper = mountPeriod(months(0));
    expect(wrapper.find('.document-sheet.map-document-sheet').exists()).toBe(true);
    // its status: recommended without regulations
    expect(wrapper.find('.area-header').text()).toBe('Recommended area');
  });

  describe('flying', () => {
    const mountArea = (data: Record<string, unknown>) =>
      mount(BiodivInformation, { props: { data: { name: 'Zone', period: months(0), ...data } }, global });
    const rules = [
      { code: 'DOGS-FORBIDDEN', name: 'Dogs forbidden' },
      { code: 'PARAGLIDING-FORBIDDEN', name: 'Paragliding forbidden' },
      { code: 'NON-MOTORIZED-AIRCRAFT-REGULATED', name: 'Non-motorized aircraft regulated' },
    ];

    it('shows the kind of the area, and its status in its colour on the map', () => {
      const wrapper = mountArea({ title: 'Zone', kind: 'grouse' });
      expect(wrapper.find('.biodiv-kind').text()).toBe('Grouse and ptarmigan');
      // the area of a species: a recommendation, yellow
      expect(wrapper.find('.area-header').text()).toBe('Recommended area');
      expect(wrapper.find('.biodiv-kind-color').attributes('style')).toContain('rgb(251, 201, 0)');
      // a reserve: a regulation, red
      const reserve = mountArea({ kind: 'nature-reserve', status: 'regulated' });
      expect(reserve.find('.area-header').text()).toBe('Regulated area');
      expect(reserve.find('.biodiv-kind-color').attributes('style')).toContain('rgb(251, 52, 24)');
      expect(mountArea({ title: 'Zone' }).find('.biodiv-kind').text()).toBe('Other sensitive area');
    });

    it("titles an area by its name, or by its kind when Biodiv'Sports has no name for it", () => {
      expect(mountArea({ title: 'Réserve des Bauges', kind: 'hunting-reserve' }).text()).toContain(
        'Réserve des Bauges'
      );
      const unnamed = mountArea({ title: null, kind: 'hunting-reserve' });
      expect(unnamed.find('h2').text()).toBe('Hunting reserve or research area');
      // once
      expect(unnamed.find('.biodiv-kind').exists()).toBe(false);
    });

    it('shows the minimum overflight height of an area that concerns flying', () => {
      const height = (data: Record<string, unknown>) => mountArea(data).find('.biodiv-aerial').text();
      expect(height({ practices: [3, 1], elevation: 300 })).toBe('Minimum overflight height: 300 m');
      // a height of 0 m is a height
      expect(height({ practices: [3], elevation: 0 })).toBe('Minimum overflight height: 0 m');
    });

    it('does not say an area concerns flying only: one of every practice concerns the others too', () => {
      // all the practices of Biodiv'Sports and no height, as the wildlife quiet zone Les Brûlats
      const everyPractice = mountArea({ practices: [1, 2, 3, 5, 6], elevation: null });
      expect(everyPractice.find('.biodiv-aerial').exists()).toBe(false);
      expect(everyPractice.text()).not.toContain('flying');
      const withoutHeight = mountArea({ practices: [3] });
      expect(withoutHeight.find('.biodiv-aerial').exists()).toBe(false);
    });

    it('shows no height for the other areas, or without practices', () => {
      expect(mountArea({ practices: [1, 2], elevation: 300 }).text()).not.toContain('overflight height');
      expect(mountArea({ elevation: 300 }).text()).not.toContain('overflight height');
    });

    it('shows the regulations about flying, then all of them in a folded list, those about flying first', () => {
      const wrapper = mountArea({ practices: [3], rules });
      expect(wrapper.findAll('.biodiv-aerial-rules li').map((li) => li.text())).toEqual([
        'Paragliding forbidden',
        'Non-motorized aircraft regulated',
      ]);
      expect(wrapper.findAll('details li').map((li) => li.text())).toEqual([
        'Paragliding forbidden',
        'Non-motorized aircraft regulated',
        'Dogs forbidden',
      ]);
    });

    it("shows a regulation without a name by its code (Biodiv'Sports in English or Italian)", () => {
      const wrapper = mountArea({
        practices: [3],
        rules: [
          { code: 'MOTORIZED-AIRCRAFT-REGULATED', name: null },
          { code: 'HORSE-FORBIDDEN', name: null },
        ],
      });
      expect(wrapper.findAll('.biodiv-aerial-rules li').map((li) => li.text())).toEqual([
        'Motorized aircraft regulated',
      ]);
      expect(wrapper.findAll('details li').map((li) => li.text())).toEqual([
        'Motorized aircraft regulated',
        'Horse forbidden',
      ]);
    });

    it('has no list of regulations without any', () => {
      expect(
        mountArea({ practices: [3] })
          .find('details')
          .exists()
      ).toBe(false);
    });
  });
});

describe('SwissProtectionAreaInformation', () => {
  it('shows the texts in the language of the user, or in French', () => {
    const textOf = (current: string) =>
      mount(SwissProtectionAreaInformation, {
        props: {
          data: {
            layerBodId: 'ch.bafu.wrz-jagdbanngebiete_select',
            properties: { best_de: 'Weggebot', best_fr: 'Obligation de rester sur les chemins' },
          },
        },
        global: { ...global, config: { globalProperties: { ...globalProperties, $language: { current } } as never } },
      }).text();

    expect(textOf('de')).toContain('Fauna protection site');
    expect(textOf('de')).not.toContain('Fauna protection site:');
    expect(textOf('de')).toContain('Weggebot');
    expect(textOf('en')).toContain('Obligation de rester sur les chemins');
  });
});

describe('GpsFileUpload', () => {
  it('emits the chosen file, its name with it, and empties the input', async () => {
    const wrapper = mount(GpsFileUpload, { global });
    const input = wrapper.find('input');
    const file = new File(['<gpx />'], 'track.gpx', { type: 'application/gpx+xml' });
    Object.defineProperty(input.element, 'files', { value: [file] });

    await input.trigger('change');
    expect(wrapper.emitted('file')).toEqual([[file]]);
    expect(input.element.value).toBe('');
  });

  it('lets only GPS files be chosen, but any file on iOS, which has no file type for GPX', () => {
    expect(mount(GpsFileUpload, { global }).find('input').attributes('accept')).toContain('.gpx');

    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: '' });
    try {
      expect(mount(GpsFileUpload, { global }).find('input').attributes('accept')).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('LayerButton', () => {
  it('starts from the opacity of the layer, and changes it', async () => {
    const wrapper = mount(LayerButton, {
      props: { layer: { title: 'Esri', image: 'esri.jpg' }, opacity: 0.4, selected: true },
      global,
    });

    await wrapper.find('.layer-button-config').trigger('click');
    const slider = wrapper.findComponent({ name: 'InputSlider' });
    expect(slider.props('modelValue')).toBe(40);

    slider.vm.$emit('update:modelValue', 70);
    await nextTick();
    expect(wrapper.emitted('update:opacity')).toEqual([[0.7]]);

    // unselected: the slider closes
    await wrapper.setProps({ selected: false });
    await flushPromises();
    expect(wrapper.findComponent({ name: 'InputSlider' }).exists()).toBe(false);
  });

  it('has no slider without an opacity', () => {
    const wrapper = mount(LayerButton, { props: { layer: { title: 'Esri' }, selected: true }, global });

    expect(wrapper.find('.layer-button-config').exists()).toBe(false);
  });
});

describe('ItinevertWizard', () => {
  it('enables the search once the activity, the mountain range and the start are set', async () => {
    const { default: ItinevertWizard } = await import('./itinevert/ItinevertWizard.vue');
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { render: () => null } }],
    });
    await router.push('/');
    const wrapper = mount(ItinevertWizard, {
      global: {
        ...global,
        plugins: [router],
        stubs: {
          ...global.stubs,
          InputRadioButton: true,
          InputActivity: true,
          InputAddress: true,
          InputAutocomplete: true,
          ItinevertBanner: true,
        },
      },
    });
    const wizard = wrapper.vm as unknown as {
      isSearchEnabled: boolean;
      formData: {
        activities: string[];
        mountainRange: { selected: unknown };
        startingPoint: { selectedAddress: unknown };
      };
    };
    expect(wizard.isSearchEnabled).toBe(false);

    wizard.formData.activities = ['skitouring'];
    wizard.formData.mountainRange.selected = { document_id: 1 };
    expect(wizard.isSearchEnabled).toBe(false);

    wizard.formData.startingPoint.selectedAddress = { geometry: { coordinates: [6, 45] } };
    expect(wizard.isSearchEnabled).toBe(true);
  });
});
