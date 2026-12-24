import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getTaggedTopics = vi.fn();
// not a spy: vitest would leave the rejection of a spy unhandled
let forumDown = false;

vi.mock('@/js/apis/forum', () => ({
  default: {
    getTaggedTopics: (...args: unknown[]) => (forumDown ? Promise.reject(new Error('down')) : getTaggedTopics(...args)),
    topicUrl: (topic: { id: number; slug: string }) => `https://forum/t/${topic.slug}/${topic.id}`,
  },
}));

const { default: ItinevertEvents } = await import('./ItinevertEvents.vue');

const topic = (id: number) => ({ id, title: `Event ${id}`, slug: `event-${id}`, created_at: '2026-04-20T10:00:00Z' });

const mountEvents = async (props: Record<string, unknown> = {}) => {
  const wrapper = mount(ItinevertEvents, {
    props,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'fr' } } as never },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertEvents', () => {
  beforeEach(() => {
    forumDown = false;
    getTaggedTopics.mockReset();
  });

  it('lists the latest topics of the forum with the tag', async () => {
    getTaggedTopics.mockResolvedValue([topic(1), topic(2), topic(3), topic(4)]);
    const wrapper = await mountEvents({ count: 2, tag: 'events' });

    expect(getTaggedTopics).toHaveBeenCalledWith('events');
    const links = wrapper.findAll('a');
    expect(links.map((link) => link.text())).toEqual(['Event 1', 'Event 2']);
    expect(links[0].attributes('href')).toBe('https://forum/t/event-1/1');
  });

  it('formats the date in Chinese (zh_CN is not a locale identifier)', async () => {
    getTaggedTopics.mockResolvedValue([topic(1)]);
    const wrapper = mount(ItinevertEvents, {
      global: {
        config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'zh_CN' } } as never },
      },
    });
    await flushPromises();

    expect(wrapper.find('.itinevert-event-date').text()).toContain('2026');
  });

  it('uses the soft mobility tag by default', async () => {
    getTaggedTopics.mockResolvedValue([]);
    const wrapper = await mountEvents();

    expect(getTaggedTopics).toHaveBeenCalledWith('mobilite-douce');
    expect(wrapper.find('.itinevert-events-none').exists()).toBe(true);
  });

  it('shows none when the forum fails', async () => {
    forumDown = true;
    const wrapper = await mountEvents();

    expect(wrapper.find('.itinevert-events-none').exists()).toBe(true);
  });
});
