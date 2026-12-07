import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';

import Gallery from './gallery/Gallery.vue';
import { type FakeMap, resetMocks, state } from './map/maplibre-mock';
import { mountMap } from './map/test-utils';

vi.mock('maplibre-gl', () => import('./map/maplibre-mock'));
// the specs don't load Font Awesome: a plain icon
vi.mock('@/js/icons', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/js/icons')>()),
  iconSvg: ({ iconName }: { iconName: string }) => `<svg data-icon="${iconName}" fill="currentColor"></svg>`,
}));

// Vue 2 array watchers ran when the array was changed in place: the watchers below must still run then (deep: 1)
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  }
);

describe('array watchers', () => {
  it('Gallery: an image added to the list goes to the image viewer', async () => {
    const images = reactive<{ document_id: number; filename: string; locales: { title: string }[] }[]>([]);
    const push = vi.fn();
    mount(Gallery, {
      props: { images },
      // Gallery reads $imageViewer in its script: a global property, not a mock
      global: {
        config: { globalProperties: { $imageViewer: { push } } as never },
        stubs: { Thumbnail: true, Swiper: true },
      },
    });

    images.push({ document_id: 1, filename: 'a.jpg', locales: [{ title: 'A' }] });
    await nextTick();

    expect(push).toHaveBeenCalledWith(images[0], 0, images);
  });

  it('C2cMap: a document added to the list is drawn', async () => {
    resetMocks();
    const documents = reactive<Record<string, unknown>[]>([]);
    const { wrapper } = await mountMap({ documents });
    await flushPromises();
    const map: FakeMap = state.maps[state.maps.length - 1];
    const drawn = () => (map.data.documents as { features: unknown[] }).features.length;
    expect(drawn()).toBe(0);

    documents.push({
      document_id: 1,
      type: 'w',
      geometry: { geom: '{"type":"Point","coordinates":[650000,5750000]}' },
    });
    await flushPromises();

    expect(drawn()).toBe(1);
    wrapper.unmount();
  });
});
