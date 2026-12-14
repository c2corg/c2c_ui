import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { h } from 'vue';

import TranslatedParts from './TranslatedParts.vue';

describe('TranslatedParts', () => {
  it('fills the placeholders of the message with the slots of the same name', () => {
    const wrapper = mount({
      render: () =>
        h('p', [
          h(
            TranslatedParts,
            { message: '%{user}-k irteera berri bat sortu du %{when}' },
            { user: () => h('a', { href: '/profiles/1' }, 'Bruno') }
          ),
        ]),
    });
    expect(wrapper.find('a[href="/profiles/1"]').text()).toBe('Bruno');
    // a placeholder without slot stays as it is
    expect(wrapper.element.textContent).toBe('Bruno-k irteera berri bat sortu du %{when}');
  });
});
