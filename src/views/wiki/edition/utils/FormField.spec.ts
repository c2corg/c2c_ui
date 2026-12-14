import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import FormField from './FormField.vue';

import constants from '@/js/constants';
import genericComponents from '@/js/vue-plugins/generic-components';

const field = constants.objectDefinitions.outing.fields.ski_rating;

// the inputs are async components (loaded with the first one shown): rendered once their module is loaded
const mountSkiRating = async (attrs: Record<string, unknown> = {}) => {
  const wrapper = mount(FormField, {
    props: { document: { activities: ['skitouring'], ski_rating: null }, field },
    attrs,
    global: {
      plugins: [genericComponents], // the inputs, registered globally as in the app
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
      stubs: { MarkerHelper: true, FaIcon: true },
    },
  });
  await vi.waitFor(() => expect(wrapper.find('select, input').exists()).toBe(true));
  return wrapper;
};

// the outing form opens the cotometer from the "?" prefix of the ski rating field
describe('wiki FormField', () => {
  it('shows the prefix of its input, and emits click-prefix when it is clicked', async () => {
    const wrapper = await mountSkiRating({ prefix: '?' });

    const prefix = wrapper.find('.button.prefix');
    expect(prefix.exists()).toBe(true);
    expect(prefix.text()).toBe('?');

    await prefix.trigger('click');
    expect(wrapper.emitted('click-prefix')).toHaveLength(1);
  });

  it('has no prefix by default', async () => {
    const wrapper = await mountSkiRating();
    expect(wrapper.find('.button.prefix').exists()).toBe(false);
  });
});
