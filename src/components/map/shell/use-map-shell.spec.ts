import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, onBeforeUnmount, ref } from 'vue';

import { type FakeMap, resetMocks, state } from '../maplibre-mock';
import { mapGlobal } from '../test-utils';

import MapShell from './MapShell.vue';
import { anchorLayer, baseStyle, useMapShell } from './use-map-shell';

vi.mock('maplibre-gl', () => import('../maplibre-mock'));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
);

// an owner of a map: the shell, its style, its handlers
function mountShell(options: { show3d?: boolean } = {}) {
  const onClick = vi.fn();
  const showLayers = vi.fn();
  const hideOverlays = ref(false);
  const mapAtUnmount = vi.fn();
  let shell!: ReturnType<typeof useMapShell>;
  const wrapper = mount(
    defineComponent({
      setup() {
        shell = useMapShell({
          settings: 'TestMap',
          base: 'OpenTopoMap',
          slopes: ['Expert slopes'],
          style: () => ({
            version: 8,
            sources: baseStyle().sources,
            layers: [...baseStyle().layers, anchorLayer('top')],
          }),
          showLayers,
          hideOverlays: () => hideOverlays.value,
          onClick,
        });
        // the features take their layers off the map before it is removed
        onBeforeUnmount(() => mapAtUnmount(shell.map()));
        return () => h(MapShell, { shell, show3d: options.show3d, onToggle3d: () => shell.enter3d() });
      },
    }),
    { attachTo: document.body, global: mapGlobal() }
  );
  const map = () => state.maps.at(-1) as FakeMap;
  return { wrapper, map, shell: () => shell, onClick, showLayers, hideOverlays, mapAtUnmount };
}

beforeEach(resetMocks);
afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.removeItem('TestMap.preferences');
});

describe('useMapShell', () => {
  it('creates the map in the canvas of the shell, its layers shown once loaded, the owner ones after', async () => {
    const { wrapper, map, shell, showLayers } = mountShell();
    expect(map().container).toBe(wrapper.find('.c2c-map-canvas').element);
    expect(shell().map()).toBe(map());

    await shell().loaded();
    shell().showLayers();
    expect(map().layout.OpenTopoMap.visibility).toBe('visible');
    expect(map().layout['Expert slopes'].visibility).toBe('visible');
    expect(map().layout['grey-map'].visibility).toBe('visible');
    expect(showLayers).toHaveBeenCalled();

    // a layer added at a place of the style
    shell().addLayer({ id: 'added', type: 'background' }, 'top');
    expect(map().style.layers.at(-2)!.id).toBe('added');
    wrapper.unmount();
  });

  it('credits the layers shown, not the slopes while the overlays are hidden', async () => {
    const { wrapper, shell, hideOverlays } = mountShell();
    const credits = shell().attributions.value.length;
    expect(credits).toBe(2);
    expect(shell().legend.value.map((entry) => entry.id)).toEqual(['slopes']);

    hideOverlays.value = true;
    expect(shell().attributions.value).toHaveLength(1);
    expect(shell().legend.value).toEqual([]);
    wrapper.unmount();
  });

  it('gives the owner a click at once, a tap once no double tap can come, nothing in 3D', async () => {
    vi.useFakeTimers();
    const { wrapper, map, shell, onClick } = mountShell();
    const click = (originalEvent: object) => map().fire('click', { point: { x: 0, y: 0 }, originalEvent });

    click(new MouseEvent('click'));
    expect(onClick).toHaveBeenLastCalledWith(expect.anything(), { touch: false });

    click({ pointerType: 'touch' });
    expect(onClick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(250);
    expect(onClick).toHaveBeenLastCalledWith(expect.anything(), { touch: true });

    // the second tap of a double tap zooms
    click({ pointerType: 'touch' });
    map().fire('dblclick');
    vi.advanceTimersByTime(250);
    expect(onClick).toHaveBeenCalledTimes(2);

    shell().is3d.value = true;
    click(new MouseEvent('click'));
    expect(onClick).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    wrapper.unmount();
  });

  it('tilts the map on the terrain in 3D, its button asked for, and flattens it back', async () => {
    expect(mountShell().wrapper.find('.ol-control-3d').exists()).toBe(false);
    const { wrapper, map, shell } = mountShell({ show3d: true });
    await flushPromises();

    await wrapper.get('.ol-control-3d button').trigger('click');
    expect(shell().is3d.value).toBe(true);
    expect(map().terrain).toMatchObject({ source: 'terrain' });
    expect(map().pitch).toBe(60);
    expect(map().dragRotate.enabled).toBe(true);
    expect(map().layout.world.visibility).toBe('visible');
    expect(wrapper.get('.ol-control-3d').text()).toBe('2D');

    shell().leave3d();
    expect(map().terrain).toBeNull();
    expect(map().dragRotate.enabled).toBe(false);
    expect(map().layout.world.visibility).toBe('none');
    wrapper.unmount();
  });

  it('removes the map once the owner and its features are unmounted', () => {
    const { wrapper, map, shell, mapAtUnmount } = mountShell();
    const created = map();
    wrapper.unmount();
    expect(mapAtUnmount).toHaveBeenCalledWith(created);
    expect(created.removed).toBe(true);
    expect(shell().map()).toBeNull();
  });
});
