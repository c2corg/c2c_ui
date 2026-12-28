import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { createRouter, createWebHistory, type Router } from 'vue-router';

import { useBackKeepsPage } from './back-keeps-page';

const page = { render: () => h('div') };

async function mountLayer() {
  const router: Router = createRouter({
    history: createWebHistory(),
    routes: ['home', 'routes'].map((name) => ({ path: `/${name}`, name, component: page })),
  });
  await router.push('/home');
  await router.push('/routes');
  const open = ref(true);
  const close = vi.fn(() => (open.value = false));
  const Layer = defineComponent({ setup: () => (useBackKeepsPage(open, close), () => h('div')) });
  const wrapper = mount(Layer, { global: { plugins: [router] } });
  return { router, open, close, wrapper };
}

const back = async () => {
  history.back();
  await vi.waitFor(() => new Promise((resolve) => setTimeout(resolve, 20)));
  await flushPromises();
};

describe('useBackKeepsPage', () => {
  let wrapper: Awaited<ReturnType<typeof mountLayer>>['wrapper'] | undefined;
  afterEach(() => wrapper?.unmount());

  it('closes the layer on back, and keeps the address with the filters set in it', async () => {
    const layer = await mountLayer();
    wrapper = layer.wrapper;
    await layer.router.push('/routes?act=hiking');
    expect(layer.close).not.toHaveBeenCalled();

    await back();
    expect(layer.close).toHaveBeenCalledOnce();
    expect(layer.router.currentRoute.value.fullPath).toBe('/routes?act=hiking');
    expect(location.search).toBe('?act=hiking');
  });

  it('lets back leave the page once the layer is closed', async () => {
    const layer = await mountLayer();
    wrapper = layer.wrapper;
    layer.open.value = false;

    await back();
    expect(layer.close).not.toHaveBeenCalled();
    expect(layer.router.currentRoute.value.path).toBe('/home');
  });
});
