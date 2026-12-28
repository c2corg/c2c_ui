import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import MapBox from './MapBox.vue';

import utils from '@/js/utils';

describe('MapBox', () => {
  it('separates the areas with spaces', () => {
    const areas = ['France', 'Isère', 'Vercors'].map((name, i) => ({ document_id: i, name }));
    const wrapper = mount(MapBox, {
      props: { document: { type: 'r', document_id: 1, areas } },
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
          }),
        ],
        stubs: {
          DocumentLink: { props: ['document'], template: '<a>{{ document.name }}</a>' },
          IconArea: true,
          LazyMapView: true,
          MapLinks: true,
          ElevationProfile: true,
          FaIcon: true,
        },
        config: {
          globalProperties: {
            $gettext: (value: string) => value,
            $documentUtils: { getDocumentType: () => 'route' },
            $screen: { isMobile: false },
          } as never,
        },
      },
    });

    expect(wrapper.find('.has-text-centered').text()).toBe('France Isère Vercors');
  });

  afterEach(() => vi.restoreAllMocks());

  it('offers the layers of winter on the map of a route or an outing of winter only', () => {
    const snowOverlays = (type: string, activities: string[]) =>
      mount(MapBox, {
        props: { document: { type, document_id: 1, areas: [], activities, geometry: {} } },
        global: {
          plugins: [
            createRouter({
              history: createMemoryHistory(),
              routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
            }),
          ],
          stubs: {
            DocumentLink: true,
            IconArea: true,
            LazyMapView: { name: 'LazyMapView', props: { snowOverlays: Boolean }, render: () => null },
            MapLinks: true,
            ElevationProfile: true,
            FaIcon: true,
          },
          config: {
            globalProperties: {
              $gettext: (value: string) => value,
              $documentUtils: { getDocumentType: () => 'route' },
              $screen: { isMobile: false },
            } as never,
          },
        },
      })
        .findComponent({ name: 'LazyMapView' })
        .props('snowOverlays');

    expect(snowOverlays('r', ['skitouring'])).toBe(true);
    expect(snowOverlays('o', ['hiking', 'ice_climbing'])).toBe(true);
    expect(snowOverlays('r', ['hiking'])).toBe(false);
    // an image or a book may say an activity: not a route nor an outing
    expect(snowOverlays('b', ['skitouring'])).toBe(false);
  });

  it('shows the sensitive areas by default on the map of a route, a waypoint or an outing', () => {
    const shownByDefault = (type: string) =>
      mount(MapBox, {
        props: { document: { type, document_id: 1, areas: [], activities: [], geometry: {} } },
        global: {
          plugins: [
            createRouter({
              history: createMemoryHistory(),
              routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
            }),
          ],
          stubs: {
            DocumentLink: true,
            IconArea: true,
            LazyMapView: { name: 'LazyMapView', props: { protectionAreasByDefault: Boolean }, render: () => null },
            MapLinks: true,
            ElevationProfile: true,
            FaIcon: true,
          },
          config: {
            globalProperties: {
              $gettext: (value: string) => value,
              $documentUtils: { getDocumentType: () => 'route' },
              $screen: { isMobile: false },
            } as never,
          },
        },
      })
        .findComponent({ name: 'LazyMapView' })
        .props('protectionAreasByDefault');

    // seen without asking: the page of a route says "Please refer to the map" when the view has some
    expect(shownByDefault('r')).toBe(true);
    expect(shownByDefault('w')).toBe(true);
    expect(shownByDefault('o')).toBe(true);
    expect(shownByDefault('b')).toBe(false);
  });

  it('links to the notice of the sensitive areas under the map, once the map found some', async () => {
    const wrapper = mount(MapBox, {
      props: { document: { type: 'r', document_id: 1, areas: [], activities: [], geometry: {} } },
      attachTo: document.body,
      global: {
        plugins: [
          createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
          }),
        ],
        directives: { translate: {} },
        stubs: {
          DocumentLink: true,
          IconArea: true,
          LazyMapView: { name: 'LazyMapView', emits: ['has-protection-area'], render: () => null },
          MapLinks: true,
          ElevationProfile: true,
          FaIcon: true,
        },
        config: {
          globalProperties: {
            $gettext: (value: string) => value,
            $documentUtils: { getDocumentType: () => 'route' },
            $screen: { isMobile: false },
          } as never,
        },
      },
    });
    expect(wrapper.find('.protection-areas-link').exists()).toBe(false);

    wrapper.findComponent({ name: 'LazyMapView' }).vm.$emit('has-protection-area');
    await flushPromises();
    expect(wrapper.emitted('has-protection-area')).toHaveLength(1);
    const link = wrapper.find('.protection-areas-link a');
    expect(link.text()).toBe('Sensitive areas');

    // a click scrolls to the notice
    const notice = document.createElement('div');
    notice.id = 'sensitive-areas';
    notice.scrollIntoView = vi.fn();
    document.body.appendChild(notice);
    await link.trigger('click');
    expect(notice.scrollIntoView).toHaveBeenCalled();
    notice.remove();

    // the notice asks for an area: the page scrolls to the map
    const container = wrapper.find('.map-container').element;
    container.scrollIntoView = vi.fn();
    const showProtectionAreas = vi.fn();
    Object.assign(wrapper.findComponent({ name: 'LazyMapView' }).vm, { showProtectionAreas });
    (wrapper.vm as unknown as { showProtectionAreas: (ids: number[]) => void }).showProtectionAreas([1, 2]);
    expect(container.scrollIntoView).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('downloads the track as GPX and KML, in WGS 84', async () => {
    const download = vi.spyOn(utils, 'download').mockImplementation(() => undefined);
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: MapBox }] });
    await router.push('/routes/1/fr');
    const geom_detail = JSON.stringify({
      type: 'LineString',
      coordinates: [
        [730000, 5750000],
        [731000, 5751000],
      ],
    });
    const wrapper = mount(MapBox, {
      props: { document: { type: 'r', document_id: 1, areas: [], geometry: { geom_detail } } },
      global: {
        plugins: [router],
        stubs: {
          DocumentLink: true,
          IconArea: true,
          LazyMapView: true,
          MapLinks: true,
          ElevationProfile: true,
          FaIcon: true,
        },
        config: {
          globalProperties: {
            $gettext: (value: string) => value,
            $documentUtils: { getDocumentType: () => 'route', getDocumentTitle: () => 'Voie normale' },
            $screen: { isMobile: false },
          } as never,
        },
      },
    });

    for (const format of ['GPX', 'KML']) {
      await wrapper
        .findAll('button')
        .find((button) => button.text() === format)!
        .trigger('click');
      await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(format === 'GPX' ? 1 : 2));
    }
    await flushPromises();

    const [gpx, gpxName, gpxType] = download.mock.calls[0];
    expect([gpxName, gpxType]).toEqual(['1_Voie_normale.gpx', 'application/gpx+xml;charset=utf-8']);
    expect(gpx).toContain('<gpx');
    expect(gpx).toContain('<name>Voie normale</name>');
    expect(gpx).toMatch(/lat="45\.810\d*" lon="6\.557\d*"/);

    const [kml, kmlName] = download.mock.calls[1];
    expect(kmlName).toBe('1_Voie_normale.kml');
    expect(kml).toContain('<kml');
    expect(kml).toMatch(/6\.557\d*,45\.810\d*/);
  });

  describe('pinned map', () => {
    const fitMapToDocuments = vi.fn();
    const mountAt = async (path: string, width: number, movedByUser = false) => {
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', 900);
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:p(.*)*', component: MapBox }],
      });
      await router.push(path);
      const wrapper = mount(MapBox, {
        props: { document: { type: 'r', document_id: 1, areas: [] } },
        global: {
          plugins: [router],
          stubs: {
            DocumentLink: true,
            IconArea: true,
            LazyMapView: {
              template: '<div />',
              methods: { fitMapToDocuments, isMovedByUser: () => movedByUser },
            },
            MapLinks: true,
            ElevationProfile: true,
          },
          config: {
            globalProperties: {
              $gettext: (value: string) => value,
              $documentUtils: { getDocumentType: () => 'route' },
              $screen: { isMobile: false },
            } as never,
          },
        },
      });
      await flushPromises();
      return { router, wrapper };
    };

    afterEach(() => {
      vi.unstubAllGlobals();
      fitMapToDocuments.mockClear();
      document.body.style.paddingTop = '';
      document.body.style.paddingRight = '';
      document.documentElement.style.overflow = '';
      window.localStorage.removeItem('DocumentMap.preferences');
    });

    const clickPin = async (wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) => {
      wrapper.findComponent({ ref: 'mapInstance' }).vm.$emit('pin-to-top-clicked');
      await flushPromises();
    };

    it('fills the window after the two sides, then unpins', async () => {
      const { wrapper, router } = await mountAt('/routes/1/fr', 1400);
      const pins = [];
      for (let i = 0; i < 4; i++) {
        await clickPin(wrapper);
        pins.push(
          wrapper
            .find('.map-container')
            .classes()
            .find((name) => name.startsWith('pinned-to-')) ?? ''
        );
        if (i === 2) {
          expect(wrapper.find('#fullscreen-map-container').classes()).toContain('full-window');
          expect(wrapper.find('.map-container').classes()).not.toContain('pinned');
          expect(document.documentElement.style.overflow).toBe('hidden');
        }
      }

      // the whole window is no side
      expect(pins).toEqual(['pinned-to-right', 'pinned-to-top', '', '']);
      expect(router.currentRoute.value.query).toEqual({});
      expect(document.documentElement.style.overflow).toBe('');
      wrapper.unmount();
    });

    it('fills the window after the top on a phone', async () => {
      const { wrapper } = await mountAt('/routes/1/fr', 600);
      await clickPin(wrapper);
      await clickPin(wrapper);

      expect(wrapper.find('#fullscreen-map-container').classes()).toContain('full-window');
      wrapper.unmount();
    });

    it('fits the map to its documents on pin, unless the user moved it', async () => {
      // the fit is deferred with a timer, after the pin
      const later = () => new Promise((resolve) => setTimeout(resolve));
      const { wrapper } = await mountAt('/routes/1/fr', 1400);
      await clickPin(wrapper);
      await later();
      expect(fitMapToDocuments).toHaveBeenCalledTimes(1);
      wrapper.unmount();

      fitMapToDocuments.mockClear();
      const moved = await mountAt('/routes/1/fr', 1400, true);
      await clickPin(moved.wrapper);
      await later();
      expect(fitMapToDocuments).not.toHaveBeenCalled();
      moved.wrapper.unmount();
    });

    it('leaves the full window with Esc, and unlocks the page when it leaves', async () => {
      const { wrapper } = await mountAt('/routes/1/fr?pin=window', 1400);
      expect(wrapper.find('#fullscreen-map-container').classes()).toContain('full-window');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await flushPromises();
      expect(wrapper.find('#fullscreen-map-container').classes()).not.toContain('full-window');

      await clickPin(wrapper);
      await clickPin(wrapper);
      await clickPin(wrapper);
      expect(document.documentElement.style.overflow).toBe('hidden');
      wrapper.unmount();
      expect(document.documentElement.style.overflow).toBe('');
    });

    it('pins the map on the side of a shared link', async () => {
      const { wrapper } = await mountAt('/routes/1/fr?pin=right', 1400);

      expect(wrapper.find('.map-container').classes()).toContain('pinned-to-right');
      wrapper.unmount();
    });

    it('pins on the first side when the one of the link does not exist on a phone', async () => {
      const { wrapper } = await mountAt('/routes/1/fr?pin=right', 600);

      expect(wrapper.find('.map-container').classes()).toContain('pinned-to-top');
      wrapper.unmount();
    });

    it('does not keep the side the user pins the map on, nor a side stored before, for the next pages', async () => {
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { pin: 'right' } }));
      const { wrapper } = await mountAt('/routes/1/fr', 1400);
      expect(wrapper.find('.map-container').classes()).not.toContain('pinned-to-right');
      await clickPin(wrapper);
      expect(wrapper.find('.map-container').classes()).toContain('pinned-to-right');
      wrapper.unmount();

      const next = await mountAt('/routes/1/fr', 1400);
      expect(next.wrapper.find('.map-container').classes()).not.toContain('pinned');
      next.wrapper.unmount();
    });

    it('leaves the url to the map, when the user pins the map or when it is unpinned on leaving the page', async () => {
      const { wrapper, router } = await mountAt('/routes/1/fr#description', 1400);
      const replace = vi.spyOn(router, 'replace');
      await clickPin(wrapper);
      wrapper.unmount();
      await flushPromises();

      expect(replace).not.toHaveBeenCalled();
    });
  });

  describe('the position of the device on the map', () => {
    const shown = (coarse: boolean, width: number, height: number) => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }));
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', height);
      const wrapper = mount(MapBox, {
        props: { document: { type: 'r', document_id: 1, areas: [] } },
        global: {
          plugins: [
            createRouter({
              history: createMemoryHistory(),
              routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
            }),
          ],
          stubs: {
            LazyMapView: {
              name: 'LazyMapView',
              props: { showCenterOnGeolocation: Boolean, followPosition: Boolean },
              template: '<div class="map" />',
            },
            DocumentLink: true,
            IconArea: true,
            MapLinks: true,
            ElevationProfile: true,
            FaIcon: true,
          },
          config: {
            globalProperties: {
              $gettext: (value: string) => value,
              $documentUtils: { getDocumentType: () => 'route' },
              $screen: { isMobile: false },
            } as never,
          },
        },
      });
      const map = wrapper.findComponent({ name: 'LazyMapView' });
      const props = { button: map.props('showCenterOnGeolocation'), follow: map.props('followPosition') };
      wrapper.unmount();
      vi.unstubAllGlobals();
      return props;
    };

    it('is followed on touch screens: phones either way up, tablets', () => {
      expect(shown(true, 390, 844)).toEqual({ button: true, follow: true });
      expect(shown(true, 844, 390)).toEqual({ button: true, follow: true });
      expect(shown(true, 820, 1180)).toEqual({ button: true, follow: true });
    });

    it('is not offered on computers, even in a short window', () => {
      expect(shown(false, 1366, 650).button).toBe(false);
    });
  });
});
