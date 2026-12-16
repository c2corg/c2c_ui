import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import { nextTick } from 'vue';

import WinterRouteLayer from './WinterRouteLayer.vue';
import { mountInMap } from './test-utils';

import { useYetixStore } from '@/components/yeti/yetix';

// the store of each test, in the Pinia src/test-setup.ts activates
let Yetix: ReturnType<typeof useYetixStore>;
beforeEach(() => {
  Yetix = useYetixStore();
});

type LayerSelector = { id: string; checked: boolean; action(): void };

describe('WinterRouteLayer', () => {
  afterEach(() => Yetix.setShowWinterRoute(false));

  it('adds its layers to the map, and gives its selector', () => {
    const { wrapper, map } = mountInMap(WinterRouteLayer);

    expect(map.addLayer).toHaveBeenCalledTimes(2);
    expect(map.addLayer.mock.calls[0][0].get('name')).toBe('winterRouteLayer');
    expect((wrapper.emitted('layer')![0][0] as LayerSelector).id).toBe('winter-route');
  });

  it('shows its layers and their legend once selected', async () => {
    const { wrapper, map } = mountInMap(WinterRouteLayer);
    const [layer, selectedLayer] = map.addLayer.mock.calls.map(([layer]) => layer);
    expect(layer.getVisible()).toBe(false);

    (wrapper.emitted('layer')![0][0] as LayerSelector).action();
    await nextTick();

    expect(layer.getVisible()).toBe(true);
    expect(selectedLayer.getVisible()).toBe(true);
    expect(Yetix.winterRouteLegend).toHaveLength(2);
    expect((wrapper.emitted('layer')!.at(-1)![0] as LayerSelector).checked).toBe(true);
  });
});

// a winter route, as the WMS GetFeatureInfo of the layer answers it
const featureInfo = (id: number) => ({
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: `TRACERANDOHIVERNALEFUSION.${id}`,
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [id, id],
        ],
      },
      properties: { id, start: 'here', stop: 'there' },
    },
  ],
});

describe('WinterRouteLayer selection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Yetix.setWinterRoutes([]);
  });

  const mountWithView = () => {
    const { wrapper, map } = mountInMap(WinterRouteLayer);
    // a view, to build the GetFeatureInfo URL
    Object.assign(map, { getView: () => ({ getResolution: () => 10 }) });
    return wrapper.vm as unknown as { onMapClick(evt: object): void; onMapLooseClick(): void };
  };

  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
    }
  };

  const clickOn = async (layer: ReturnType<typeof mountWithView>, id: number) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => featureInfo(id) }))
    );
    layer.onMapClick({ coordinate: [0, 0], originalEvent: { shiftKey: false } });
    await settle();
  };

  const selectedIds = () => Yetix.winterRoutes.map((route) => route.properties.id);

  it('selects a route again once it was unselected (c2c_ui#5557)', async () => {
    const layer = mountWithView();

    await clickOn(layer, 1);
    expect(selectedIds()).toEqual([1]);
    // as WinterRouteLayerContent titles the selected routes
    Yetix.winterRoutes.forEach((route) => (route.properties.title = 'From here to there'));

    // unselect it by clicking elsewhere
    layer.onMapLooseClick();
    await settle();
    expect(selectedIds()).toEqual([]);

    await clickOn(layer, 1);
    expect(selectedIds()).toEqual([1]);

    // unselect it by selecting another one
    Yetix.winterRoutes.forEach((route) => (route.properties.title = 'From here to there'));
    await clickOn(layer, 2);
    expect(selectedIds()).toEqual([2]);

    Yetix.winterRoutes.forEach((route) => (route.properties.title = 'From here to there'));
    await clickOn(layer, 1);
    expect(selectedIds()).toEqual([1]);
  });
});
