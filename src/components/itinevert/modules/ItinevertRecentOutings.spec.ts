import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

const getAll = vi.fn();

vi.mock('@/js/apis/c2c', () => ({ default: { outing: { getAll: (...args: unknown[]) => getAll(...args) } } }));

const { default: ItinevertRecentOutings } = await import('./ItinevertRecentOutings.vue');

const outing = (id: number, dateEnd = '2026-12-05') => ({
  document_id: id,
  type: 'o',
  date_start: '2026-12-05',
  date_end: dateEnd,
  locales: [{ title: `Outing ${id}` }],
});

const mountOutings = async (props: Record<string, unknown>, documents: unknown[]) => {
  getAll.mockReset().mockReturnValue(reactive({ data: { documents, total: documents.length } }));
  const wrapper = mount(ItinevertRecentOutings, {
    props,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: {
        LoadingNotification: true,
        RouterLink: { props: ['to'], template: '<a class="all"><slot /></a>' },
        DocumentCard: { props: ['document'], template: '<div class="outing">{{ document.locales[0].title }}</div>' },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe('ItinevertRecentOutings', () => {
  beforeEach(() => getAll.mockReset());

  it('shows the latest outings with soft mobility', async () => {
    const wrapper = await mountOutings({ count: 3 }, [outing(1), outing(2), outing(3)]);

    expect(getAll).toHaveBeenCalledWith({ owpt: 'true', limit: 3 });
    expect(wrapper.findAll('.outing').map((card) => card.text())).toEqual(['Outing 1', 'Outing 2', 'Outing 3']);
  });

  it('shows the trips only, whatever the API sends', async () => {
    const wrapper = await mountOutings({ count: 2, minDays: 2 }, [
      outing(1),
      outing(4, '2026-12-06'),
      outing(5),
      outing(6, '2026-12-07'),
      outing(7, '2026-12-08'),
    ]);

    expect(getAll).toHaveBeenCalledWith({ owpt: 'true', odays: '2', limit: 30 });
    expect(wrapper.findAll('.outing').map((card) => card.text())).toEqual(['Outing 4', 'Outing 6']);
    expect(wrapper.find('.all').text()).toBe('All the trips with soft mobility');
  });

  it('says when there is no outing', async () => {
    const wrapper = await mountOutings({ count: 3 }, []);

    expect(wrapper.find('.itinevert-recent-none').exists()).toBe(true);
  });
});
