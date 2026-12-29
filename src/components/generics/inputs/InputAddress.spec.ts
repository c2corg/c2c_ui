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

  it('shows an address given after it is shown', async () => {
    const wrapper = mountInput();
    await wrapper.setProps({
      defaultAddress: { address: 'The address of my search', geometry: { coordinates: [5.7, 45.2] } },
    });

    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('The address of my search');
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

  it('acts on the buttons of a place kept with a click, which the keyboard activates too', async () => {
    rememberPlace(grenoble);
    rememberPlace(voiron);
    const wrapper = mountInput();
    await wrapper.find('input').trigger('focus');
    const buttons = wrapper.findAll('.saved-places li')[0].findAll('.saved-place-action');
    await buttons[0].trigger('click');
    expect(isFavourite(voiron)).toBe(true);
    const forget = wrapper.findAll('.saved-places li')[1].findAll('.saved-place-action')[1];
    await forget.trigger('click');

    expect(useRecentPlaces().recent.value.map((place) => place.label)).toEqual(['Voiron']);
  });

  it('keeps the places while the focus moves to one of their buttons, and closes them when it leaves', async () => {
    rememberPlace(grenoble);
    const wrapper = mountInput();
    const input = wrapper.find('input');
    await input.trigger('focus');
    const button = wrapper.find('.saved-place-action').element;
    await input.trigger('focusout', { relatedTarget: button });
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.find('.saved-places').exists()).toBe(true);

    await wrapper.find('.saved-place-action').trigger('focusout', { relatedTarget: document.body });
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.find('.saved-places').exists()).toBe(false);
  });

  it('does not offer to keep the text edited after an address was chosen', async () => {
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
    expect(wrapper.find('.geolocalisation.favourite').exists()).toBe(true);
    await input.setValue('Lyon');

    expect(wrapper.find('.geolocalisation.favourite').exists()).toBe(false);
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
