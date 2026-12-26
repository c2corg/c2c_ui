import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import SnowStationsImagesView from './SnowStationsImagesView.vue';
import { snowStations } from './snow-stations';

const mountView = async (path: string) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/snow-stations-images', name: 'snow-stations-images', component: { render: () => null } }],
  });
  await router.push(path);
  const wrapper = mount(SnowStationsImagesView, {
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      directives: { translate: {} },
      stubs: { FaIcon: true, HtmlHeader: true },
    },
  });
  return { wrapper, router };
};

const regionButton = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) =>
  wrapper.findAll('.region-toggle').find((button) => button.text().includes(label))!;

describe('SnowStationsImagesView', () => {
  it('lists the stations of a massif one after the other', () => {
    const massifs = snowStations.map((station) => `${station.region}/${station.massif}`);
    const groups = massifs.filter((massif, index) => massif !== massifs[index - 1]);
    expect(groups).toEqual([...new Set(massifs)]);
  });

  it('requests no chart until a region is opened, then only its charts', async () => {
    const { wrapper, router } = await mountView('/snow-stations-images');
    expect(wrapper.findAll('img')).toHaveLength(0);

    await regionButton(wrapper, 'Corse').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('img').map((img) => img.attributes('src'))).toEqual([
      'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/SPONDS.gif',
      'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/MANICS.gif',
    ]);
    expect(router.currentRoute.value.query.open).toBe('corsica');
  });

  it('opens the regions of the query, and expands then collapses them all', async () => {
    const { wrapper, router } = await mountView('/snow-stations-images?open=pyrenees,unknown');
    const pyrenees = snowStations.filter((station) => station.region === 'pyrenees');
    expect(wrapper.findAll('img')).toHaveLength(pyrenees.length);

    await wrapper.find('.buttons button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(snowStations.length);

    await wrapper.find('.buttons button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(0);
    expect(router.currentRoute.value.query.open).toBeUndefined();
  });

  it('follows the URL while the page stays: a link without regions closes them', async () => {
    const { wrapper, router } = await mountView('/snow-stations-images?open=corsica');
    expect(wrapper.findAll('img')).toHaveLength(2);

    await router.push('/snow-stations-images');
    await flushPromises();
    expect(wrapper.findAll('img')).toHaveLength(0);

    await regionButton(wrapper, 'Corse').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.open).toBe('corsica');
  });

  it('replaces a chart that fails to load', async () => {
    const { wrapper } = await mountView('/snow-stations-images?open=corsica');
    await wrapper.find('img').trigger('error');
    expect(wrapper.findAll('img')).toHaveLength(1);
    expect(wrapper.text()).toContain('Chart unavailable');
  });
});
