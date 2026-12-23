import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

const getAll = vi.fn();
const getTaggedTopics = vi.fn();

vi.mock('@/js/apis/c2c', () => ({ default: { outing: { getAll: (...args: unknown[]) => getAll(...args) } } }));
vi.mock('@/js/apis/forum', () => ({
  default: {
    getTaggedTopics: (...args: unknown[]) => getTaggedTopics(...args),
    topicUrl: (topic: { id: number; slug: string }) => `https://forum/t/${topic.slug}/${topic.id}`,
  },
}));

const { default: ItinevertView } = await import('./ItinevertView.vue');

const outing = (id: number, dateEnd = '2026-12-05') => ({
  document_id: id,
  type: 'o',
  date_start: '2026-12-05',
  date_end: dateEnd,
  locales: [{ title: `Outing ${id}` }],
});

const latest = [outing(1, '2026-12-06'), outing(2), outing(3)];
// one of the latest, a trip, a day, two trips
const multiDay = [
  outing(1, '2026-12-06'),
  outing(4, '2026-12-06'),
  outing(5),
  outing(6, '2026-12-07'),
  outing(7, '2026-12-08'),
  outing(8, '2026-12-06'),
];

const mountView = async (topics: unknown[] = []) => {
  getAll.mockImplementation((params: Record<string, string>) =>
    reactive({ data: { documents: params.odays ? multiDay : latest, total: 3 } })
  );
  getTaggedTopics.mockReset().mockResolvedValue(topics);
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
      'Recent trips with soft mobility',
      'Soft mobility events',
      'Prepare your outing without a car',
      'Partners',
    ]);
    expect(wrapper.findAll('.itinevert-feature')).toHaveLength(4);
    expect(wrapper.findAll('.itinevert-guide li')).toHaveLength(4);
  });

  it('shows the latest outings made with soft mobility', async () => {
    const wrapper = await mountView();

    expect(getAll).toHaveBeenCalledWith({ owpt: 'true', limit: 3 });
    const cards = wrapper.findAll('.itinevert-outings:not(.itinevert-trips) .outing');
    expect(cards.map((card) => card.text())).toEqual(['Outing 1', 'Outing 2', 'Outing 3']);
  });

  it('shows the latest trips with soft mobility, not the outings of a day nor the ones shown above', async () => {
    const wrapper = await mountView();

    expect(getAll).toHaveBeenCalledWith({ owpt: 'true', odays: '2', limit: 30 });
    expect(wrapper.findAll('.itinevert-trips .outing').map((card) => card.text())).toEqual([
      'Outing 4',
      'Outing 6',
      'Outing 7',
    ]);
  });

  it('shows the challenge of the season and the latest events of the forum', async () => {
    const event = { id: 362712, title: 'Soirée de clôture', slug: 'soiree', created_at: '2026-04-20T10:00:00Z' };
    const wrapper = await mountView([event]);

    expect(getTaggedTopics).toHaveBeenCalledWith('mobilite-douce');
    expect(wrapper.find('.itinevert-challenge h3').text()).toContain('Challenge Éco-mobilité Montagne');
    const link = wrapper.find('.itinevert-meetings-list a');
    expect(link.text()).toBe('Soirée de clôture');
    expect(link.attributes('href')).toBe('https://forum/t/soiree/362712');
  });

  it('says when no event is announced', async () => {
    const wrapper = await mountView();

    expect(wrapper.find('.itinevert-meetings-none').exists()).toBe(true);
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
