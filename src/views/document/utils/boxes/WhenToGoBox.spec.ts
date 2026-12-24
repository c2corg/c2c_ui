import { flushPromises, shallowMount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import WhenToGoBox from './WhenToGoBox.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { CookedDocument } from '@/js/vue-plugins/document-utils';

vi.mock('@/js/apis/c2c', () => ({ default: { getRouteCrowding: vi.fn(), outing: { getAll: vi.fn() } } }));

const gettext = (text: string, params?: unknown) =>
  text.replace(/%\{(\w+)\}/g, (_, key: string) => String((params as Record<string, unknown>)?.[key] ?? ''));

// two quiet months, apart from each other: a list of two periods
const month = (number: number) => ({
  month: number,
  outings: 20,
  frequentation: { quiet: 10, some: 0, crowded: 0, overcrowded: 0 },
  in_season: true,
});

async function mountBox(language: string) {
  vi.mocked(c2c.getRouteCrowding).mockResolvedValue({
    data: { outings: 40, rated: 20, rank: 0.1, months: [month(4), month(9)] },
  } as never);
  vi.mocked((c2c.outing as DocumentService).getAll).mockResolvedValue({ data: { total: 0 } } as never);
  const wrapper = shallowMount(WhenToGoBox, {
    props: { document: { type: 'r', document_id: 1 } as CookedDocument },
    global: {
      stubs: { AccordionItem: { template: '<div><slot name="title" /><slot name="content" /></div>' } },
      config: {
        globalProperties: {
          $gettext: gettext,
          $ngettext: (_: string, plural: string, _n: number, params: unknown) => gettext(plural, params),
          $language: { current: language },
          // from 0, as dayjs
          $dateUtils: { month: (number: number) => `M${number + 1}` },
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
    },
  });
  await flushPromises();
  return wrapper;
}

describe('WhenToGoBox', () => {
  it('lists the recommended periods in the language', async () => {
    expect((await mountBox('en')).find('.when-to-go-period').text()).toContain('M4 and M9');
  });

  it('lists them in zh_CN, which Intl only knows as zh-CN', async () => {
    expect((await mountBox('zh_CN')).find('.when-to-go-period').text()).toContain('M4和M9');
  });
});
