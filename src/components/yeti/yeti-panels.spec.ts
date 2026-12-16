// the panels of the yeti portal moved to <script setup lang="ts">: what their scripts do
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';

import DropdownContent from './DropdownContent.vue';
import Info from './Info.vue';
import LayerButton from './LayerButton.vue';
import SubPanelMeteo from './SubPanelMeteo.vue';
import SubPanelMethods from './SubPanelMethods.vue';
import Tabs from './Tabs.vue';
import { YETI_MAPLIBRE_KEY } from './yeti-maplibre';
import { useYetixStore } from './yetix';
import yetixEvents from './yetix-events';

// the store of each test, in the Pinia src/test-setup.ts activates
let Yetix: ReturnType<typeof useYetixStore>;
beforeEach(() => {
  Yetix = useYetixStore();
});

const globalProperties = {
  $gettext: (text: string) => text,
  $language: { current: 'fr' },
} as never;
const global = { config: { globalProperties }, stubs: { FaIcon: true }, directives: { translate: {} } };

afterEach(() => {
  yetixEvents.all.clear();
  document.body.innerHTML = '';
});

describe('DropdownContent and Info', () => {
  it('opens and closes its content', async () => {
    const wrapper = mount(DropdownContent, { slots: { default: 'Title', content: '<p>Content</p>' }, global });
    expect(wrapper.find('p').exists()).toBe(false);

    await wrapper.find('h3').trigger('click');
    expect(wrapper.find('p').exists()).toBe(true);
  });

  it('shows the icon of its type', () => {
    const FaIcon = defineComponent({ name: 'FaIcon', props: ['icon'], setup: () => () => h('i') });
    const iconOf = (type: string) =>
      mount(Info, { props: { type }, global: { ...global, stubs: { FaIcon } } })
        .findComponent(FaIcon)
        .props('icon');

    expect(iconOf('warning')).toBe('exclamation-circle');
    expect(iconOf('help')).toBe('question-circle');
  });
});

describe('LayerButton', () => {
  it('tells why it is disabled when clicked', async () => {
    const toast = vi.fn();
    const Toast = defineComponent({
      name: 'Toast',
      setup: (_, { expose }) => {
        expose({ toast });
        return () => h('div');
      },
    });
    const wrapper = mount(LayerButton, {
      props: { image: 'unknown.png', disabled: { condition: true, title: 'Zoom in', message: 'Too far' } },
      global: { ...global, stubs: { Toast } },
    });

    await wrapper.trigger('click');

    expect(toast).toHaveBeenCalledTimes(1);
    // an unknown image: no background
    expect(wrapper.find('.layer-image').attributes('style')).toContain('background-image: none');
  });
});

describe('Tabs', () => {
  it('switches to the adjacent tab with the arrow keys', async () => {
    const tabs = [
      { name: 'One', icon: 'a' },
      { name: 'Two', icon: 'b' },
    ];
    Yetix.setActiveTab(0);
    const wrapper = mount(Tabs, { props: { tabs }, global, attachTo: document.body });
    const [first, second] = wrapper.findAll('[role=tab]');

    await first.trigger('keydown', { key: 'ArrowRight' });
    expect(Yetix.activeTab).toBe(1);
    // the active tab gets the focus
    expect(document.activeElement).toBe(second.element);

    // no tab after the last one
    await second.trigger('keydown', { key: 'ArrowRight' });
    expect(Yetix.activeTab).toBe(1);

    await second.trigger('keydown', { key: 'ArrowLeft' });
    expect(Yetix.activeTab).toBe(0);
    wrapper.unmount();
  });
});

describe('SubPanelMeteo', () => {
  it('shows the weather of the point clicked on the map, and stops listening once closed', async () => {
    const wrapper = mount(SubPanelMeteo, { global: { ...global, stubs: { ...global.stubs, SubPanelTitle: true } } });
    expect(wrapper.find('iframe').exists()).toBe(false);

    yetixEvents.emit('lon-lat', { lon: 6.8, lat: 45.9 });
    await nextTick();
    expect(wrapper.find('iframe').attributes('src')).toMatch(
      /^https:\/\/www\.meteoblue\.com\/fr\/weather\/widget\/daily\/45\.9N6\.8E\?/
    );

    wrapper.unmount();
    expect(yetixEvents.all.get('lon-lat') ?? []).toHaveLength(0);
  });
});

describe('SubPanelMethods', () => {
  it('sets the potential danger of the bulletin level', async () => {
    mount(SubPanelMethods, { global: { ...global, stubs: { ...global.stubs, SubPanelTitle: true, Info: true } } });

    Yetix.setBra('high', 3);
    await nextTick();
    expect(Yetix.method.potentialDanger).toBe(8);

    Yetix.setBra('high', 1);
    await nextTick();
    expect(Yetix.method.potentialDanger).toBe(2);
  });
});

describe('SubPanelCourse', () => {
  it('removes the features, and resets the simplify tool', async () => {
    const { default: SubPanelCourse } = await import('./SubPanelCourse.vue');
    Yetix.setFeatures([
      [
        [0, 0, 0],
        [1, 1, 0],
      ],
    ]);
    const initialize = vi.fn();
    const SimplifyTool = defineComponent({
      name: 'SimplifyTool',
      setup: (_, { expose }) => {
        expose({ initialize });
        return () => h('div');
      },
    });
    const removeFeatures = vi.fn();
    yetixEvents.on('removeFeatures', removeFeatures);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const wrapper = mount(SubPanelCourse, {
      global: {
        ...global,
        stubs: {
          ...global.stubs,
          SimplifyTool,
          ElevationProfile: true,
          FeaturesList: true,
          EditModeButton: true,
          SubPanelTitle: true,
          DropdownContent: { template: '<div><slot /><slot name="content" /></div>' },
          Info: true,
        },
      },
    });

    await wrapper.find('button[title="Delete route"]').trigger('click');

    expect(removeFeatures).toHaveBeenCalledTimes(1);
    expect(initialize).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  const courseStubs = {
    ...global.stubs,
    SimplifyTool: true,
    ElevationProfile: true,
    FeaturesList: true,
    EditModeButton: true,
    SubPanelTitle: true,
    DropdownContent: { template: '<div><slot /><slot name="content" /></div>' },
    Info: true,
  };
  const globalWithDates = {
    ...global,
    stubs: courseStubs,
    config: {
      globalProperties: {
        ...(globalProperties as object),
        $dateUtils: { toLocalizedString: () => '2025-01-02_03-04-05' },
      } as never,
    },
  };
  const gpx = (...points: string[]) =>
    `<gpx><trk><name>Col</name><trkseg>${points.map((p) => `<trkpt lat="${p}" lon="6"><ele>1200</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
  const upload = async (wrapper: ReturnType<typeof mount>, content: string) => {
    const input = wrapper.find('input[type="file"]');
    Object.defineProperty(input.element, 'files', {
      value: [{ name: 'track.gpx', text: () => Promise.resolve(content) }],
      configurable: true,
    });
    await input.trigger('change');
    await vi.waitFor(() => expect(wrapper.find('button.is-loading').exists()).toBe(false));
  };

  it('reads a GPS file as the route, with the title of its track, and fits the map to it', async () => {
    const { default: SubPanelCourse } = await import('./SubPanelCourse.vue');
    const fit = vi.fn();
    yetixEvents.on('fit-map-to-features', fit);
    const wrapper = mount(SubPanelCourse, { global: globalWithDates });

    await upload(wrapper, gpx('45', '45.1'));

    expect(Yetix.features).toEqual([
      [
        [6, 45, 1200],
        [6, 45.1, 1200],
      ],
    ]);
    expect(Yetix.featuresTitle).toBe('Col');
    expect(fit).toHaveBeenCalledOnce();
  });

  it('keeps the route when the file holds no track, or no line', async () => {
    const { default: SubPanelCourse } = await import('./SubPanelCourse.vue');
    const toast = await import('@/js/toast');
    const notice = vi.spyOn(toast, 'toast').mockImplementation(() => undefined as never);
    const route = [
      [
        [0, 0, 0],
        [1, 1, 0],
      ],
    ];
    const wrapper = mount(SubPanelCourse, { global: globalWithDates });
    // the upload button shows without a route: with one, the input is not shown
    Yetix.setFeatures([]);
    await nextTick();

    await upload(wrapper, '%PDF-1.7 not a GPS file');
    // a track of a single point draws no line
    await upload(wrapper, gpx('45'));
    expect(Yetix.features).toEqual([]);
    expect(notice).toHaveBeenCalledTimes(2);
    expect(notice).toHaveBeenCalledWith({ message: 'No data could be extracted from GPS file', type: 'is-danger' });
    Yetix.setFeatures(route);
    vi.restoreAllMocks();
  });

  it('exports the route as GPX or KML, in degrees', async () => {
    const { default: SubPanelCourse } = await import('./SubPanelCourse.vue');
    const { default: utils } = await import('@/js/utils');
    const download = vi.spyOn(utils, 'download').mockImplementation(() => undefined);
    Yetix.setFeatures([
      [
        [6, 45, 1200],
        [6.1, 45.1, 1300],
      ],
    ]);
    Yetix.setFeaturesTitle('Col');
    const wrapper = mount(SubPanelCourse, { global: globalWithDates });

    await wrapper.find('button.is-primary').trigger('click');
    expect(download).toHaveBeenLastCalledWith(
      expect.stringContaining('<rte><name>Col</name><rtept lat="45" lon="6"><ele>1200</ele></rtept>'),
      '2025-01-02_03-04-05.gpx',
      'application/gpx+xml;charset=utf-8'
    );

    await wrapper.find('#formatKML').setValue(true);
    await wrapper.find('button.is-primary').trigger('click');
    expect(download).toHaveBeenLastCalledWith(
      expect.stringContaining('<Placemark><name>Col</name><LineString><coordinates>6,45,1200 6.1,45.1,1300'),
      '2025-01-02_03-04-05.kml',
      'application/vnd.google-earth.kml+xml;charset=utf-8'
    );
    vi.restoreAllMocks();
  });

  it('has the profile of the shared map, and no simplify tool, since the editor of the map simplifies', async () => {
    const { default: SubPanelCourse } = await import('./SubPanelCourse.vue');
    Yetix.setFeatures([
      [
        [0, 0, 0],
        [1, 1, 0],
      ],
    ]);
    const stubs = {
      ...courseStubs,
      SimplifyTool: { template: '<i class="simplify" />' },
      RouteProfile: { template: '<i class="route-profile" />' },
      ElevationProfile: { template: '<i class="ol-profile" />' },
    };
    // the map YetiView mounted, whatever the preference says by now (another tab may have changed it)
    const shared = mount(SubPanelCourse, {
      global: { ...globalWithDates, stubs, provide: { [YETI_MAPLIBRE_KEY as symbol]: true } },
    });
    expect(shared.find('.route-profile').exists()).toBe(true);
    expect(shared.find('.ol-profile').exists()).toBe(false);
    expect(shared.find('.simplify').exists()).toBe(false);

    const openLayers = mount(SubPanelCourse, {
      global: { ...globalWithDates, stubs, provide: { [YETI_MAPLIBRE_KEY as symbol]: false } },
    });
    expect(openLayers.find('.route-profile').exists()).toBe(false);
    expect(openLayers.find('.ol-profile').exists()).toBe(true);
    expect(openLayers.find('.simplify').exists()).toBe(true);

    // the OpenLayers one when nothing is given, and not the preference
    const { getPreferences } = await import('@/js/vue-plugins/local-storage');
    const preferences = getPreferences('Yeti');
    try {
      preferences.set('yeti-maplibre', true);
      const alone = mount(SubPanelCourse, { global: { ...globalWithDates, stubs } });
      expect(alone.find('.simplify').exists()).toBe(true);
    } finally {
      preferences.set('yeti-maplibre', false);
    }
  });
});
