import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getCooked = vi.fn();

vi.mock('@/js/apis/c2c', () => ({
  default: {
    article: { getCooked: (...args: unknown[]) => getCooked(...args) },
  },
}));

const mountView = async (articleId: number | undefined) => {
  vi.resetModules();
  vi.doMock('@/js/config', () => ({ default: { urls: { itinevertArticleId: articleId } } }));
  const { default: ItinevertView } = await import('./ItinevertView.vue');
  const wrapper = mount(ItinevertView, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' } } as never },
      stubs: {
        HtmlHeader: true,
        FaIcon: true,
        RouterLink: { props: ['to'], template: '<a class="edit"><slot /></a>' },
        Markdown: {
          props: ['content', 'documentId'],
          template: '<div class="markdown" :data-id="documentId" v-html="content" />',
        },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertView', () => {
  beforeEach(() => {
    getCooked.mockReset().mockResolvedValue({
      data: { cooked: { title: 'Itinévert, the article', description: '<p>Cooked article</p>' } },
    });
  });

  afterEach(() => vi.doUnmock('@/js/config'));

  it('says the page is not written yet in an environment without its article', async () => {
    const wrapper = await mountView(undefined);

    expect(getCooked).not.toHaveBeenCalled();
    expect(wrapper.find('.markdown').exists()).toBe(false);
    expect(wrapper.find('.notification.is-info').exists()).toBe(true);
    expect(wrapper.find('.edit').exists()).toBe(false);
  });

  it('shows the cooked article once it is written, with a link to edit it', async () => {
    const wrapper = await mountView(12345);

    expect(getCooked).toHaveBeenCalledWith(12345, 'fr');
    expect(wrapper.find('h1').text()).toBe('Itinévert, the article');
    expect(wrapper.find('.markdown').html()).toContain('Cooked article');
    expect(wrapper.find('.markdown').attributes('data-id')).toBe('12345');
    expect(wrapper.find('.notification.is-info').exists()).toBe(false);
    expect(wrapper.find('.edit').text()).toBe('Edit this page');
  });

  it('tells when the page cannot be loaded', async () => {
    getCooked.mockRejectedValue(new Error('down'));
    const wrapper = await mountView(12345);

    expect(wrapper.find('.notification.is-danger').exists()).toBe(true);
    expect(wrapper.find('.markdown').exists()).toBe(false);
  });
});
