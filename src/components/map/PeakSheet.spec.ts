import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import PeakSheet from './PeakSheet.vue';
import type { SeenPeak } from './panorama';

const RAD = Math.PI / 180;
const peak: SeenPeak = {
  id: 42,
  title: 'Aiguille du Midi',
  type: 'summit',
  elevation: 3842,
  lon: 6.887,
  lat: 45.879,
  azimuth: 148.4 * RAD,
  angle: 10 * RAD,
  distance: 7234,
};

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/waypoints/:id', name: 'waypoint', component: { render: () => null } },
    { path: '/:path(.*)*', component: { render: () => null } },
  ],
});

const mountSheet = (props: Partial<{ peak: SeenPeak; eye: number | null; fromDevice: boolean }> = {}) =>
  mount(PeakSheet, {
    props: { peak, eye: 2527, ...props },
    global: {
      plugins: [router],
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'en' } } as never },
      stubs: { FaIcon: true, IconWaypointType: true },
    },
  });

// the facts of the sheet: [label, value] each
const factsOf = (wrapper: ReturnType<typeof mountSheet>) =>
  wrapper.findAll('.document-sheet-facts > div').map((fact) => [fact.find('dt').text(), fact.find('dd').text()]);

describe('PeakSheet', () => {
  it('tells what the peak is, how far, how much higher and in which direction', () => {
    const wrapper = mountSheet();
    expect(wrapper.find('h2').text()).toBe('Aiguille du Midi');
    expect(wrapper.find('.document-sheet-subtitle').text()).toBe('Summit · 3842 m');
    expect(factsOf(wrapper)).toEqual([
      ['Distance', '7.2 km'],
      ['Above the point', '+1315 m'],
      ['Direction', 'SE 148°'],
    ]);
  });

  it('says above you from the device, and nothing of the height without one', () => {
    expect(factsOf(mountSheet({ fromDevice: true }))[1]).toEqual(['Above you', '+1315 m']);
    // a pass under the eye
    const lower = mountSheet({ peak: { ...peak, type: 'pass', elevation: 2400 } });
    expect(lower.find('.document-sheet-subtitle').text()).toBe('Pass · 2400 m');
    expect(factsOf(lower)[1]).toEqual(['Below the point', '127 m']);
    expect(factsOf(mountSheet({ peak: { ...peak, elevation: 2400 }, fromDevice: true }))[1]).toEqual([
      'Below you',
      '127 m',
    ]);
    // no elevation, or no eye
    expect(factsOf(mountSheet({ peak: { ...peak, elevation: null } })).map(([label]) => label)).toEqual([
      'Distance',
      'Direction',
    ]);
    expect(factsOf(mountSheet({ eye: null }))).toHaveLength(2);
    // at the sea
    expect(
      mountSheet({ peak: { ...peak, elevation: 0 } })
        .find('.document-sheet-subtitle')
        .text()
    ).toBe('Summit · 0 m');
    // a waypoint of a route: its type
    expect(
      mountSheet({ peak: { ...peak, type: 'hut' } })
        .find('.document-sheet-subtitle')
        .text()
    ).toBe('Hut · 3842 m');
  });

  it('closes, shows the peak on the map, and has its page as the link of its title', async () => {
    const wrapper = mountSheet();
    await wrapper.find('.document-sheet-close').trigger('click');
    await wrapper.find('.document-sheet-buttons .button').trigger('click');
    expect(wrapper.find('h2 a').attributes('href')).toBe('/waypoints/42');
    // no button for the page
    expect(wrapper.findAll('.document-sheet-buttons .button')).toHaveLength(1);
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(wrapper.emitted('show')).toEqual([[[6.887, 45.879]]]);

    // a plain click leaves the view; Ctrl, Cmd and the like are the browser's
    await wrapper.find('h2 a').trigger('click', { ctrlKey: true });
    expect(wrapper.emitted('open')).toBeUndefined();
    await wrapper.find('h2 a').trigger('click');
    expect(wrapper.emitted('open')).toEqual([[42]]);
  });
});
