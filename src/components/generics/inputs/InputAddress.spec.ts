import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPropositions = vi.fn();

vi.mock('@/js/apis/photon', () => ({
  default: { getPropositions: (...args: unknown[]) => getPropositions(...args) },
}));

const { default: InputAddress } = await import('./InputAddress.vue');
const { isFavourite, rememberPlace, toggleFavourite, useRecentPlaces } = await import('@/js/recent-places');

const grenoble = { label: 'Grenoble', lon: 5.7245, lat: 45.1876, insee: '38185', hub: 'stop_area:1' };
const voiron = { label: 'Voiron', lon: 5.5916, lat: 45.3642 };

const mountInput = () =>
  mount(InputAddress, {
    props: { showAddressPropositions: true, defaultAddress: '' },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $language: { current: 'fr' },
          $user: { isLogged: false },
        } as never,
      },
      stubs: { FaIcon: true },
    },
  });

describe('InputAddress', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    getPropositions.mockReset();
  });

  it('proposes the favourite places, then the recent ones, on focus', async () => {
    rememberPlace(grenoble);
    rememberPlace(voiron);
    toggleFavourite(voiron);
    const wrapper = mountInput();
    await wrapper.find('input').trigger('focus');

    expect(wrapper.findAll('.saved-places li').map((li) => li.find('.saved-place-text').text())).toEqual([
      'Voiron',
      'Grenoble',
    ]);
  });

  it('gives the place chosen with what is known of it', async () => {
    rememberPlace(grenoble);
    const wrapper = mountInput();
    await wrapper.find('input').trigger('focus');
    await wrapper.find('.saved-places li').trigger('mousedown');
    await flushPromises();

    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('Grenoble');
    expect(wrapper.emitted('update:props')!.at(-1)![0]).toMatchObject({
      geometry: { coordinates: [grenoble.lon, grenoble.lat] },
      place: { insee: '38185', hub: 'stop_area:1' },
    });
  });

  it('keeps an address chosen among the propositions, and adds it to the favourites', async () => {
    getPropositions.mockResolvedValue({
      data: { features: [{ geometry: { coordinates: [5.5916, 45.3642] }, properties: { name: 'Voiron' } }] },
    });
    const wrapper = mountInput();
    const input = wrapper.find('input');
    await input.trigger('focus');
    await input.setValue('Voir');
    await vi.runAllTimersAsync();
    await wrapper.find('.autocomplete-results li').trigger('mousedown');
    await flushPromises();

    expect(useRecentPlaces().recent.value[0]).toMatchObject(voiron);
    await wrapper.find('.geolocalisation.favourite').trigger('click');
    expect(isFavourite(voiron)).toBe(true);
  });

  it('proposes the places again when the text is erased', async () => {
    rememberPlace(grenoble);
    const wrapper = mountInput();
    const input = wrapper.find('input');
    await input.trigger('focus');
    await input.setValue('Gre');
    expect(wrapper.find('.saved-places').exists()).toBe(false);
    await input.setValue('');

    expect(wrapper.find('.saved-places').exists()).toBe(true);
  });
});
