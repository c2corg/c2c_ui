import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';

import SectionLinks from './SectionLinks.vue';

const outings = ref(false);
const Page = defineComponent({
  components: { SectionLinks },
  setup: () => ({ outings }),
  template: `<div class="section">
    <section-links />
    <div><h2 class="title is-2"><span> Description </span></h2></div>
    <div class="box image-box" />
    <div class="modal"><h2 class="title is-2">Images</h2></div>
    <div v-if="outings" class="box"><div class="title is-2">Last outings</div></div>
  </div>`,
});

describe('SectionLinks', () => {
  let wrapper: ReturnType<typeof mount>;
  afterEach(() => wrapper.unmount());

  it('links to the sections of the page, also those that come later, once there are enough', async () => {
    outings.value = false;
    wrapper = mount(Page, {
      attachTo: document.body,
      global: { config: { globalProperties: { $gettext: (text: string) => text } as never } },
    });
    expect(wrapper.find('.section-links').isVisible()).toBe(false);

    outings.value = true;
    await vi.waitFor(() => expect(wrapper.findAll('.section-links button')).toHaveLength(3));
    expect(wrapper.find('.section-links').isVisible()).toBe(true);
    expect(wrapper.findAll('.section-links button').map((link) => link.text())).toEqual([
      'Description',
      'Images',
      'Last outings',
    ]);

    const target = wrapper.find('.box:last-child .title').element as HTMLElement;
    target.scrollIntoView = vi.fn();
    await wrapper.findAll('.section-links button')[2].trigger('click');
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
  });
});
