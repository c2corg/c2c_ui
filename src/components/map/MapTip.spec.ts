import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import MapTip from './MapTip.vue';
import { tipPreference } from './map-tip';

const mountTip = (opens?: 'down' | 'up') =>
  mount(MapTip, {
    props: { title: 'Which summit is that?', text: 'Hold up your phone.', ...(opens ? { opens } : {}) },
    global: { config: { globalProperties: { $gettext: (text: string) => text } as never } },
  });

describe('MapTip', () => {
  afterEach(() => localStorage.removeItem('SomeTip.preferences'));

  it('says what the button does, downwards from it unless it is low in the map', () => {
    const down = mountTip();
    expect(down.attributes('role')).toBe('dialog');
    expect(down.attributes('aria-label')).toBe('Which summit is that?');
    expect(down.find('.map-tip-title').text()).toBe('Which summit is that?');
    expect(down.text()).toContain('Hold up your phone.');
    expect(down.classes()).toContain('map-tip--down');
    expect(mountTip('up').classes()).toContain('map-tip--up');
  });

  it('is answered: got it, or try it', async () => {
    const wrapper = mountTip();
    const [dismiss, attempt] = wrapper.findAll('button');
    await dismiss.trigger('click');
    await attempt.trigger('click');
    expect(wrapper.emitted('dismiss')).toHaveLength(1);
    expect(wrapper.emitted('try')).toHaveLength(1);
  });

  it('is shown until answered on the device, read again for each map', () => {
    const first = tipPreference('SomeTip');
    expect(first.seen.value).toBe(false);
    first.dismiss();
    expect(first.seen.value).toBe(true);
    expect(JSON.parse(localStorage.getItem('SomeTip.preferences')!)).toEqual({ seen: true });
    expect(tipPreference('SomeTip').seen.value).toBe(true);
    // the storage cleared (another tab, the settings of the browser): shown again on the next map
    localStorage.removeItem('SomeTip.preferences');
    expect(tipPreference('SomeTip').seen.value).toBe(false);
  });
});
