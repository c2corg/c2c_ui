// What the owner of a C2cMap adds to it (map-extension.ts): its layers at the anchors, the handlers of the clicks and
// hovers, the sections of the layer panel, the key of the settings. The map's own behaviour: C2cMap.spec.ts
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import C2cMap from './C2cMap.vue';
import type { MapLoaded, MapPointerHandler } from './map-extension';
import { type FakeMap, resetMocks, state } from './maplibre-mock';
import { mountMap as mount } from './test-utils';

import { fromLonLat } from '@/js/geo/projection';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));
vi.mock('@/js/apis/biodivsports-service', () => ({ default: { fetchData: vi.fn() } }));
vi.mock('@/js/apis/respectercestproteger-service', () => ({ default: { hasArea: vi.fn(), identify: vi.fn() } }));
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));

const mountMap = async (props: Record<string, unknown> = {}, path = '/') => {
  const mounted = await mount(props, C2cMap, path);
  await flushPromises();
  return { ...mounted, map: state.maps[state.maps.length - 1] };
};

const order = (map: FakeMap) => map.style.layers.map((layer) => layer.id);
const ownerLayer = (id: string) => ({ id, type: 'line' as const, source: 'owner', paint: {} });
const click = (map: FakeMap, lng = 6.8, lat = 45.9) =>
  map.fire('click', { point: { x: 10, y: 10 }, lngLat: { lng, lat }, originalEvent: {} });
const hover = (map: FakeMap) =>
  map.fire('mousemove', { point: { x: 10, y: 10 }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: { buttons: 0 } });

beforeEach(() => {
  resetMocks();
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'));
});
afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.removeItem('DocumentMap.preferences');
  vi.restoreAllMocks();
});

describe('C2cMap, for its owner', () => {
  describe('loaded', () => {
    it('gives the map and the anchors of the layer stack once the style is loaded, once', async () => {
      const { wrapper, map } = await mountMap();
      const events = wrapper.emitted('loaded') as [MapLoaded][];
      expect(events).toHaveLength(1);
      expect(events[0][0].map).toBe(map);
      const { anchors } = events[0][0];
      // from the bottom: the protection areas, the lines of the documents, their markers, the top, under the names
      const stack = order(map);
      expect(stack.indexOf(anchors.overlays!)).toBeGreaterThan(stack.indexOf('protection-fill'));
      expect(stack.indexOf(anchors.lines!)).toBeGreaterThan(stack.indexOf(anchors.overlays!));
      expect(stack.indexOf(anchors.points!)).toBeGreaterThan(stack.indexOf(anchors.lines!));
      expect(stack.indexOf(anchors.top!)).toBeGreaterThan(stack.indexOf(anchors.points!));
      // the sheet of the map: its owner's cards and its own share it
      expect(events[0][0].sheet).toMatchObject({ open: expect.any(Function), close: expect.any(Function) });
      wrapper.unmount();
    });
    it('keeps the layers added at the anchors where they are when the base layer, the slopes or 2D and 3D change', async () => {
      const { wrapper, map } = await mountMap({ show3d: true });
      const { anchors } = (wrapper.emitted('loaded') as [MapLoaded][])[0][0];
      map.addSource('owner', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      for (const anchor of ['overlays', 'lines', 'points', 'top'] as const)
        map.addLayer(ownerLayer(`owner-${anchor}`), anchors[anchor]);
      const before = order(map);
      const placed = () => {
        const stack = order(map);
        return {
          overlays: stack.indexOf('owner-overlays') + 1 === stack.indexOf(anchors.overlays!),
          lines: stack.indexOf('owner-lines') + 1 === stack.indexOf(anchors.lines!),
          points: stack.indexOf('owner-points') + 1 === stack.indexOf(anchors.points!),
          top: stack.indexOf('owner-top') + 1 === stack.indexOf(anchors.top!),
        };
      };
      const everywhere = { overlays: true, lines: true, points: true, top: true };
      expect(placed()).toEqual(everywhere);

      const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      expect(placed()).toEqual(everywhere);

      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(state.maps).toHaveLength(1);
      expect(placed()).toEqual(everywhere);

      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(placed()).toEqual(everywhere);
      // the map's own layers are still in their order
      expect(order(map).filter((id) => !id.startsWith('owner-'))).toEqual(
        before.filter((id) => !id.startsWith('owner-'))
      );
      // and it did not tell the owner again: nothing was rebuilt
      expect(wrapper.emitted('loaded')).toHaveLength(1);
      wrapper.unmount();
    });
    it('gives the map to the owner through getMap, null once it is gone', async () => {
      const { wrapper, map } = await mountMap();
      const exposed = wrapper.vm as unknown as { getMap: () => unknown };
      expect(exposed.getMap()).toBe(map);
      wrapper.unmount();
      expect(exposed.getMap()).toBeNull();
    });
  });

  describe('the handlers of the clicks and hovers', () => {
    type Exposed = { addPointerHandler: (handler: MapPointerHandler) => () => void };
    const add = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper'], handler: MapPointerHandler) =>
      (wrapper.vm as unknown as Exposed).addPointerHandler(handler);
    const outingsDocument = {
      document_id: 1,
      type: 'o',
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.8, 45.9]) }) },
    };

    it('gives the click to the handler of the owner, with the features of its layers, before the documents', async () => {
      const { wrapper, map } = await mountMap({ documents: [outingsDocument] });
      map.rendered = [{ layer: { id: 'owner-points' }, properties: { name: 'hut' }, geometry: { type: 'Point' } }];
      const onClick = vi.fn(() => true);
      add(wrapper, { priority: 50, layers: ['owner-points'], onClick });
      map.addSource('owner', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'owner-points', type: 'circle', source: 'owner' });

      click(map);

      expect(onClick).toHaveBeenCalledOnce();
      expect(onClick.mock.calls[0]).toMatchObject([
        { lngLat: { lng: 6.8, lat: 45.9 } },
        [{ properties: { name: 'hut' } }],
      ]);
      // asked for its own layers only, and the last: the documents, after it, did not look for theirs
      expect(map.queried.at(-1)).toEqual(['owner-points']);
      wrapper.unmount();
    });
    it('goes on to the next handler, and to the documents, while one returns nothing', async () => {
      const { wrapper, map } = await mountMap();
      const calls: string[] = [];
      add(wrapper, { priority: 70, onClick: () => void calls.push('second') });
      add(wrapper, { priority: 60, onClick: () => void calls.push('first') });
      add(wrapper, { priority: 80, onClick: () => (calls.push('third'), true) });
      add(wrapper, { priority: 90, onClick: () => void calls.push('never') });
      click(map);
      expect(calls).toEqual(['first', 'second', 'third']);
      wrapper.unmount();
    });
    it('leaves the clicks to the editor first, as the map does for the documents', async () => {
      const edit = { geometry: { point: null, lines: [] }, pointEditable: false, linesEditable: true, key: 'new' };
      const { wrapper, map } = await mountMap({ edit });
      const onClick = vi.fn(() => true);
      add(wrapper, { priority: 50, onClick });
      click(map, 6.8, 45.9);
      expect(onClick).not.toHaveBeenCalled();
      expect(wrapper.emitted('edit')).toHaveLength(1);
      wrapper.unmount();
    });
    it('gives the clicks to the handlers of the owner in 3D too, and not to the documents', async () => {
      const { wrapper, map } = await mountMap({ show3d: true, documents: [outingsDocument] });
      const onClick = vi.fn(() => true);
      add(wrapper, { priority: 50, onClick });
      await wrapper.find('.ol-control-3d button').trigger('click');
      await flushPromises();
      expect(map.pitch).toBeGreaterThan(0);
      click(map);
      expect(onClick).toHaveBeenCalledOnce();
      wrapper.unmount();
    });
    it('runs the handlers of the hovers in order, as the clicks', async () => {
      const { wrapper, map } = await mountMap();
      const onHover = vi.fn(() => true);
      const before = vi.fn();
      add(wrapper, { priority: 50, onHover });
      add(wrapper, { priority: 40, onHover: before });
      hover(map);
      expect(before).toHaveBeenCalledOnce();
      expect(onHover).toHaveBeenCalledOnce();
      wrapper.unmount();
    });
    it('tells the handler that had the pointer, with nothing under it, when another takes it', async () => {
      const { wrapper, map } = await mountMap();
      let first = true;
      // the handler of priority 40 has the pointer the first time, the one of 50 the second
      const low = vi.fn(() => first);
      const high = vi.fn(() => !first);
      add(wrapper, { priority: 40, onHover: low });
      add(wrapper, { priority: 50, onHover: high });
      hover(map);
      expect(low).toHaveBeenCalledTimes(1);
      first = false;
      hover(map);
      // 40 lost the pointer without being asked again: it is, with no feature under it
      expect(low).toHaveBeenCalledTimes(3);
      expect(low).toHaveBeenLastCalledWith(expect.anything(), []);
      // and 50 has the last word, after the cleanup of 40 (its cursor is not taken away with the highlight of 40)
      expect(high).toHaveBeenCalledTimes(2);
      expect(high.mock.invocationCallOrder[1]).toBeGreaterThan(low.mock.invocationCallOrder[2]);
      wrapper.unmount();
    });
    it('stops giving the events to a handler that was removed', async () => {
      const { wrapper, map } = await mountMap();
      const onClick = vi.fn();
      const remove = add(wrapper, { priority: 50, onClick });
      click(map);
      remove();
      click(map);
      expect(onClick).toHaveBeenCalledOnce();
      wrapper.unmount();
    });

    it('clears an overlay cursor on mouseout and when its handler is removed', async () => {
      const { wrapper, map } = await mountMap();
      map.addSource('owner', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'owner-points', type: 'circle', source: 'owner' });
      map.rendered = [{ layer: { id: 'owner-points' }, properties: { name: 'hut' }, geometry: { type: 'Point' } }];
      const { style } = map.getCanvas();
      const remove = add(wrapper, {
        priority: 50,
        layers: ['owner-points'],
        onHover: (_event, hits) => {
          style.cursor = hits.length ? 'pointer' : '';
          return !!hits.length;
        },
      });

      hover(map);
      expect(style.cursor).toBe('pointer');
      map.fire('mouseout');
      expect(style.cursor).toBe('');
      hover(map);
      expect(style.cursor).toBe('pointer');
      remove();
      expect(style.cursor).toBe('');
      wrapper.unmount();
    });
  });

  describe('the attributions', () => {
    const credits = (wrapper: Awaited<ReturnType<typeof mountMap>>['wrapper']) =>
      wrapper.findAll('.ol-attribution li:not(.c2c-map-edit-link)').map((li) => li.text());

    it('lists those of its owner after those of its layers, and follows them', async () => {
      const { wrapper } = await mountMap({ extraAttributions: ['Service A'] });
      const own = credits(wrapper);
      expect(own.at(-1)).toBe('Service A');
      await wrapper.setProps({ extraAttributions: ['Service A', 'Service B'] });
      expect(credits(wrapper).slice(-2)).toEqual(['Service A', 'Service B']);
      await wrapper.setProps({ extraAttributions: [] });
      expect(credits(wrapper)).toEqual(own.slice(0, -1));
      wrapper.unmount();
    });
  });

  describe('the layer panel', () => {
    const owner = (props: Record<string, unknown> = {}) =>
      defineComponent({
        components: { C2cMap },
        setup: () => () =>
          h(C2cMap, props, {
            'layer-sections': () => [h('header', 'Mine'), h('div', { class: 'layer-group owner-group' }, 'tiles')],
          }),
      });

    it('shows the sections of the owner before the common ones', async () => {
      const mounted = await mount({}, owner());
      await flushPromises();
      const headers = mounted.wrapper
        .findAll('.ol-control-layer-switcher-layers > header')
        .map((el) => (el.element.querySelector('span') ?? el.element).textContent!.trim());
      expect(headers.slice(0, 2)).toEqual(['Mine', 'Base layer']);
      expect(mounted.wrapper.find('.owner-group').text()).toBe('tiles');
      mounted.wrapper.unmount();
    });
    it('shows the sections in the order its owner asks for, the others after them', async () => {
      const headers = async (props: Record<string, unknown>) => {
        const mounted = await mount({}, owner(props));
        await flushPromises();
        const texts = mounted.wrapper
          .findAll('.ol-control-layer-switcher-layers > header')
          .map((el) => (el.element.querySelector('span') ?? el.element).textContent!.trim());
        mounted.wrapper.unmount();
        return texts;
      };
      const common = await headers({});
      // the order of the panel without a choice: the owner, base layers, slopes, overlays
      expect(common.slice(0, 2)).toEqual(['Mine', 'Base layer']);
      const asked = await headers({ layerSections: ['overlays', 'owner', 'slopes', 'basemaps'] });
      expect(asked.indexOf('Overlays')).toBeLessThan(asked.indexOf('Mine'));
      expect(asked.indexOf('Mine')).toBeLessThan(asked.findIndex((text) => text.startsWith('Slopes')));
      expect(asked.findIndex((text) => text.startsWith('Slopes'))).toBeLessThan(asked.indexOf('Base layer'));
      // the same sections, once each
      expect([...asked].sort()).toEqual([...common].sort());
      // one left out comes after the others
      const partial = await headers({ layerSections: ['overlays'] });
      expect(partial[0]).toBe('Overlays');
      expect(partial.slice(1, 3)).toEqual(['Mine', 'Base layer']);
    });
    it('puts the panel in the page when it has a place for it, shown for good, without the button of the map', async () => {
      const target = document.createElement('div');
      target.id = 'layers-tab';
      document.body.appendChild(target);
      const mounted = await mount({ layerPanelTarget: '#layers-tab' }, owner({ layerPanelTarget: '#layers-tab' }));
      await flushPromises();
      const panel = target.querySelector<HTMLElement>('.ol-control-layer-switcher')!;
      expect(panel).not.toBeNull();
      expect(panel.classList.contains('ol-control-layer-switcher--embedded')).toBe(true);
      expect(panel.style.display).not.toBe('none');
      expect(panel.querySelector('.ol-control-layer-switcher-close')).toBeNull();
      expect(panel.querySelector('.ol-control-layer-switcher-title')).toBeNull();
      expect(panel.querySelector('.layer-button')).not.toBeNull();
      expect(mounted.wrapper.find('.ol-control-layer-switcher-button').exists()).toBe(false);
      mounted.wrapper.unmount();
    });
    it('keeps the panel and the button in the map in the full screen of the map, and puts the panel back in the page after', async () => {
      const target = document.createElement('div');
      target.id = 'layers-tab';
      document.body.appendChild(target);
      const mounted = await mount({ layerPanelTarget: '#layers-tab' }, owner({ layerPanelTarget: '#layers-tab' }));
      await flushPromises();
      const root = mounted.wrapper.element as HTMLElement;
      let fullscreenElement: Element | null = null;
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
      const change = async (element: Element | null) => {
        fullscreenElement = element;
        document.dispatchEvent(new Event('fullscreenchange'));
        await flushPromises();
      };
      try {
        expect(target.querySelector('.ol-control-layer-switcher')).not.toBeNull();
        await change(root);
        // the fullscreen element is the map: the panel is in it, with its button, not in the page
        expect(target.querySelector('.ol-control-layer-switcher')).toBeNull();
        expect(root.querySelector('.ol-control-layer-switcher-button')).not.toBeNull();
        const panel = root.querySelector<HTMLElement>('.ol-control-layer-switcher')!;
        expect(panel).not.toBeNull();
        expect(panel.classList.contains('ol-control-layer-switcher--embedded')).toBe(false);
        expect(panel.style.display).toBe('none');
        await mounted.wrapper.find('.ol-control-layer-switcher-button button').trigger('click');
        expect(panel.style.display).not.toBe('none');
        await change(null);
        const back = target.querySelector<HTMLElement>('.ol-control-layer-switcher')!;
        expect(back).not.toBeNull();
        expect(back.classList.contains('ol-control-layer-switcher--embedded')).toBe(true);
        expect(back.style.display).not.toBe('none');
        expect(root.querySelector('.ol-control-layer-switcher-button')).toBeNull();
      } finally {
        delete (document as unknown as Record<string, unknown>).fullscreenElement;
        mounted.wrapper.unmount();
      }
    });
  });

  describe('the key of the settings', () => {
    const stored = () => JSON.parse(window.localStorage.getItem('DocumentMap.preferences') ?? '{}');

    it('keeps the choices under the names of the owner, not those of the document pages', async () => {
      const { wrapper } = await mountMap({ rememberSettings: true, settingsKey: 'portal-' });
      const [baseLayers, slopesLayers] = wrapper.findAll('.ol-control-layer-switcher .layer-group');
      await baseLayers.findAll(':scope > *')[2].trigger('click');
      await slopesLayers.findAll(':scope > *')[1].trigger('click');
      expect(stored()['portal-settings']).toEqual({ category: 'ortho', slopes: 'ign' });
      expect(stored().settings).toBeUndefined();
      wrapper.unmount();
    });
    it('reads them back, and not those of the document pages', async () => {
      window.localStorage.setItem(
        'DocumentMap.preferences',
        JSON.stringify({ settings: { slopes: 'ign' }, 'portal-settings': { layer: 'esri' } })
      );
      const { wrapper, map } = await mountMap({ rememberSettings: true, settingsKey: 'portal-' });
      expect(map.layout['ESRI World Imagery'].visibility).toBe('visible');
      expect(wrapper.findAll('.ol-control-layer-switcher .layer-group')[1].findAll(':scope > .selected')).toHaveLength(
        0
      );
      wrapper.unmount();
    });
  });
});
