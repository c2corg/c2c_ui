import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import ItinevertNoResultView from './ItinevertNoResultView.vue';

const mountView = (error: Record<string, unknown>) =>
  mount(ItinevertNoResultView, {
    props: { error },
    global: {
      stubs: { FaIcon: true },
      directives: { translate: {} },
      config: { globalProperties: { $gettext: (value: string) => value } as never },
    },
  });

describe('ItinevertNoResultView', () => {
  it('tells when the public transport searches of the day are used up', () => {
    const wrapper = mountView({ id: 'navitia_budget_exceeded', message: 'navitia_budget_exceeded' });
    expect(wrapper.find('.no-result-found').text()).toBe('Public transport search is unavailable until tomorrow.');
  });

  it('tells when the public transport service is switched off', () => {
    const wrapper = mountView({ id: 'navitia_disabled', message: 'navitia_disabled' });
    expect(wrapper.find('.no-result-found').text()).toBe('Public transport data is currently unavailable.');
  });

  it('tells when the search has expired', () => {
    const wrapper = mountView({ id: 'unknown_job_id', message: 'unknown_job_id' });
    expect(wrapper.find('.no-result-found').text()).toBe('This search has expired, please search again.');
  });

  it('shows the message of an unknown error', () => {
    const wrapper = mountView({ id: 'job_error', message: 'Something broke' });
    expect(wrapper.find('.no-result-found').text()).toBe('Something broke');
  });
});
