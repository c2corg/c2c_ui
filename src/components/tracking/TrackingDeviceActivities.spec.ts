import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TrackingDeviceActivities from './TrackingDeviceActivities.vue';

import trackingService from '@/js/apis/tracking-service';
import * as toastModule from '@/js/toast';

const mountList = async () => {
  const wrapper = shallowMount(TrackingDeviceActivities, {
    global: {
      directives: { translate: {} },
      config: { globalProperties: { $gettext: (text: string) => text, $user: { id: 42, lang: 'fr' } } as never },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('TrackingDeviceActivities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tells the user, and logs, when the activities cannot be retrieved', async () => {
    const error = new Error('down');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const toast = vi.spyOn(toastModule, 'toast').mockImplementation(() => undefined);
    vi.spyOn(trackingService, 'getActivities').mockRejectedValue(error);

    const wrapper = await mountList();

    expect(consoleError).toHaveBeenCalledWith('Error retrieving tracking activities :', error);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }));
    // not loading forever
    expect(wrapper.text()).toContain('No activity found');
  });

  it('does not notify the user when the activities are retrieved', async () => {
    const toast = vi.spyOn(toastModule, 'toast').mockImplementation(() => undefined);
    vi.spyOn(trackingService, 'getActivities').mockResolvedValue({ data: [] } as never);

    await mountList();

    expect(toast).not.toHaveBeenCalled();
  });
});
