import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { Component } from 'vue';

import DataAvalancheSheet from './DataAvalancheSheet.vue';
import FfvlSheet from './FfvlSheet.vue';
import NetworkStationSheet from './NetworkStationSheet.vue';
import WeatherStationSheet from './WeatherStationSheet.vue';

import WeatherStationReport from '@/components/weather-stations/WeatherStationReport.vue';

const icon = 'data:image/svg+xml,icon';
const mountSheet = (component: Component, props: Record<string, unknown>) =>
  mount(component, {
    props: { icon, ...props },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $ngettext: (one: string, many: string, n: number) => (n === 1 ? one : many).replace('%{n}', String(n)),
        } as never,
      },
      stubs: { FaIcon: true, RouterLink: true, WeatherStationReport: true },
    },
  });
const linksOf = (wrapper: ReturnType<typeof mountSheet>) =>
  wrapper.findAll('a').map((link) => [link.text().trim(), link.attributes('href')]);

describe('the cards of the stations', () => {
  it('has the name of a ROMMA or FlowCapt station linked to its page, its network and its icon, and closes', async () => {
    const wrapper = mountSheet(NetworkStationSheet, {
      kind: 'romma',
      title: 'Col du Joly',
      properties: { url: 'https://romma.example/1' },
    });
    expect(linksOf(wrapper)).toEqual([['Col du Joly', 'https://romma.example/1']]);
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('ROMMA station');
    expect(wrapper.find('.document-sheet-icon img').attributes('src')).toBe(icon);
    await wrapper.find('.document-sheet-close').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('has the name, the elevation and the report of a weather station, and closes', async () => {
    const wrapper = mountSheet(WeatherStationSheet, {
      stationId: 'meteofrance:06073005',
      name: 'ISOLA 2000',
      station: { elevation: 1912 },
    });
    expect(wrapper.find('h2').text()).toBe('ISOLA 2000');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('Weather station · 1912\u00a0m');
    expect(wrapper.findComponent(WeatherStationReport).props('stationId')).toBe('meteofrance:06073005');
    await wrapper.find('.document-sheet-close').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
  });

  it('lets the user choose among several weather stations, with buttons', async () => {
    const choices = [
      { stationId: 'meteofrance:06073005', name: 'ISOLA 2000', station: { elevation: 1912 } },
      { stationId: 'meteofrance:06073400', name: 'ISOLA_NIVO', station: { elevation: 2100 } },
    ];
    const wrapper = mountSheet(WeatherStationSheet, { ...choices[0], choices });
    const buttons = wrapper.findAll('.weather-station-choices button');
    expect(buttons.map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([
      ['ISOLA 2000', 'true'],
      ['ISOLA_NIVO', 'false'],
    ]);

    await buttons[1].trigger('click');
    expect(wrapper.find('h2').text()).toBe('ISOLA_NIVO');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('Weather station · 2100\u00a0m');
    expect(wrapper.findComponent(WeatherStationReport).props('stationId')).toBe('meteofrance:06073400');
    expect(buttons[1].attributes('aria-pressed')).toBe('true');

    // another click on the map: its station
    await wrapper.setProps({ ...choices[0], choices: undefined });
    expect(wrapper.find('h2').text()).toBe('ISOLA 2000');
    expect(wrapper.find('.weather-station-choices').exists()).toBe(false);
  });

  it('has the history of an FFVL beacon, and its credit', () => {
    const wrapper = mountSheet(FfvlSheet, {
      properties: { name: 'Planfait', url: 'https://f.example/1', url_histo: 'https://f.example/h' },
    });
    expect(linksOf(wrapper)).toEqual([
      ['Planfait', 'https://f.example/1'],
      ['History', 'https://f.example/h'],
      ['© balisemeteo.com', 'https://balisemeteo.com'],
    ]);
  });

  it('has the place and the age of an avalanche, or its title alone', () => {
    const properties = { title: 'Accidental: Col du Palet', link: 'https://d.example/1' };
    const wrapper = mountSheet(DataAvalancheSheet, { properties, days: 3 });
    expect(wrapper.find('h2').text()).toBe('Col du Palet');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('Data-Avalanche · 3 days · Accidental');

    const untitled = mountSheet(DataAvalancheSheet, { properties: { title: 'Accidental' }, days: 1 });
    expect(untitled.find('h2').text()).toBe('Accidental');
    expect(untitled.find('.document-sheet-subtitle').text()).toBe('Data-Avalanche · 1 day');
  });
});
