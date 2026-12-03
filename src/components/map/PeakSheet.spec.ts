import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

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

const mountSheet = (props: Partial<{ peak: SeenPeak; eye: number | null; fromDevice: boolean }> = {}) =>
  mount(PeakSheet, {
    props: { peak, eye: 2527, ...props },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'en' } } as never },
      stubs: { FaIcon: true, IconWaypointType: true },
    },
  });

// the facts of the sheet: [label, value] each
const factsOf = (wrapper: ReturnType<typeof mountSheet>) =>
  wrapper.findAll('.peak-sheet-facts > div').map((fact) => [fact.find('dt').text(), fact.find('dd').text()]);

describe('PeakSheet', () => {
  it('tells what the peak is, how far, how much higher and in which direction', () => {
    const wrapper = mountSheet();
    expect(wrapper.find('h2').text()).toBe('Aiguille du Midi');
    expect(wrapper.find('.peak-sheet-title span').text()).toBe('Summit · 3842 m');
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
    expect(lower.find('.peak-sheet-title span').text()).toBe('Pass · 2400 m');
    expect(factsOf(lower)[1]).toEqual(['Above the point', '−127 m']);
    // no elevation, or no eye
    expect(factsOf(mountSheet({ peak: { ...peak, elevation: null } })).map(([label]) => label)).toEqual([
      'Distance',
      'Direction',
    ]);
    expect(factsOf(mountSheet({ eye: null }))).toHaveLength(2);
    // at the sea
    expect(
      mountSheet({ peak: { ...peak, elevation: 0 } })
        .find('.peak-sheet-title span')
        .text()
    ).toBe('Summit · 0 m');
    // a waypoint of a route: its type
    expect(
      mountSheet({ peak: { ...peak, type: 'hut' } })
        .find('.peak-sheet-title span')
        .text()
    ).toBe('Hut · 3842 m');
  });

  it('closes, shows the peak on the map, opens its page', async () => {
    const wrapper = mountSheet();
    await wrapper.find('.peak-sheet-close').trigger('click');
    const [show, open] = wrapper.findAll('.peak-sheet-buttons .button');
    await show.trigger('click');
    await open.trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(wrapper.emitted('show')).toEqual([[[6.887, 45.879]]]);
    expect(wrapper.emitted('open')).toEqual([[42]]);
  });
});
