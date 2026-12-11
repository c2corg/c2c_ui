import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';

import TrackingInvite from './TrackingInvite.vue';

import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const RouterLink = { props: ['to'], template: '<a :href="`/${to.name}`"><slot /></a>' };
const global = {
  config: { globalProperties: { $gettext: (text: string) => text } as never },
  directives: { translate: {} },
  stubs: { RouterLink },
};

describe('TrackingInvite', () => {
  beforeEach(() => window.localStorage.clear());

  it('links to the trackers page in a new tab, not to lose the edited document', () => {
    const link = mount(TrackingInvite, { global }).find('a');

    expect(link.attributes('href')).toBe('/trackers');
    expect(link.attributes('target')).toBe('_blank');
  });

  it('hides once dismissed on another device', async () => {
    const wrapper = mount(TrackingInvite, { global });

    useSyncedPreferencesStore().set('tracking_invite.dismissed', true);
    await nextTick();

    expect(wrapper.find('.tracking-invite').exists()).toBe(false);
  });

  it('can be dismissed for good', async () => {
    const wrapper = mount(TrackingInvite, { global });

    await wrapper.find('button.delete').trigger('click');

    expect(wrapper.find('.tracking-invite').exists()).toBe(false);
    const stored = JSON.parse(window.localStorage.getItem('SyncedPreferences.preferences')!);
    expect(stored.visitor.entries['tracking_invite.dismissed'].v).toBe(true);
    expect(mount(TrackingInvite, { global }).find('.tracking-invite').exists()).toBe(false);
  });
});
