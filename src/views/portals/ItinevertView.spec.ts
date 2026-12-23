import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

const getAll = vi.fn();

vi.mock('@/js/apis/c2c', () => ({ default: { outing: { getAll: (...args: unknown[]) => getAll(...args) } } }));

const { default: ItinevertView } = await import('./ItinevertView.vue');

const outing = (id: number) => ({ document_id: id, type: 'o', locales: [{ title: `Outing ${id}` }] });

const mountView = async () => {
  getAll.mockReturnValue(reactive({ data: { documents: [outing(1), outing(2), outing(3)], total: 3 } }));
  const wrapper = mount(ItinevertView, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' } } as never },
      stubs: {
        HtmlHeader: true,
        FaIcon: true,
        LoadingNotification: true,
        ItinevertLandingSearch: true,
        RouterLink: { props: ['to'], template: '<a><slot /></a>' },
        DocumentCard: { props: ['document'], template: '<div class="outing">{{ document.locales[0].title }}</div>' },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertView', () => {
  it('has the sections of the mockup', async () => {
    const wrapper = await mountView();
    const titles = wrapper.findAll('h2').map((h2) => h2.text());

    expect(titles).toEqual([
      'Ideas from your town',
      'On Camptocamp, you can',
      'They went there without a car',
      'Prepare your outing without a car',
      'Partners',
    ]);
    expect(wrapper.findAll('.itinevert-feature')).toHaveLength(4);
    expect(wrapper.findAll('.itinevert-guide li')).toHaveLength(4);
  });

  it('shows the latest outings made with soft mobility', async () => {
    const wrapper = await mountView();

    expect(getAll).toHaveBeenCalledWith({ owpt: 'true', limit: 3 });
    expect(wrapper.findAll('.outing').map((card) => card.text())).toEqual(['Outing 1', 'Outing 2', 'Outing 3']);
  });

  it('links to the page of each town of the mockup', async () => {
    const wrapper = await mountView();

    expect(wrapper.findAll('.itinevert-city-link')).toHaveLength(22);
  });

  it('shows the logo of every partner', async () => {
    const wrapper = await mountView();
    const logos = wrapper.findAll('.itinevert-partner-logo');

    expect(logos.map((logo) => logo.attributes('alt'))).toEqual([
      'Fondation Petzl',
      'FFCAM',
      'Mountain Wilderness France',
      'Protect Our Winters France',
      'Alpes-là',
    ]);
  });
});
