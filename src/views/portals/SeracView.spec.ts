import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SeracView from './SeracView.vue';
import DashboardArticleLink from './utils/DashboardArticleLink.vue';

import XreportCard from '@/components/cards/XreportCard.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

// as BaseApi: a promise with the answer in its data
const answer = (data: unknown) => Object.assign(Promise.resolve({ data }), { data, error: null }) as never;

const mountView = async () => {
  const getAll = vi
    .spyOn(c2c.xreport as DocumentService, 'getAll')
    .mockReturnValue(answer({ documents: [1, 2, 3, 4, 5].map((document_id) => ({ document_id })), total: 646 }));
  const ids = [697210, 11, 16, 12, 19, 15, 13, 18, 14, 17];
  vi.spyOn(c2c.article as DocumentService, 'get').mockReturnValue(
    answer({ associations: { articles: ids.map((document_id) => ({ document_id })) } })
  );

  const wrapper = shallowMount(SeracView, {
    global: {
      directives: { translate: {} },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, getAll };
};

describe('SeracView', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the five latest reports', async () => {
    const { wrapper, getAll } = await mountView();

    expect(getAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 5 }));
    expect(wrapper.findAllComponents(XreportCard)).toHaveLength(5);
  });

  it('shows the eight latest analyses, without the presentation of SERAC', async () => {
    const { wrapper } = await mountView();

    const links = wrapper.findAllComponents(DashboardArticleLink);
    expect(links.map((link) => link.props('article').document_id)).toEqual([19, 18, 17, 16, 15, 14, 13, 12]);
  });
});
