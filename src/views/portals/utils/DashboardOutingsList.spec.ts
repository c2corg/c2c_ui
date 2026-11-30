import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DashboardOutingsList from './DashboardOutingsList.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

const outings = c2c.outing as DocumentService;

const mountList = async (preferences: { activities: string[]; areas: { document_id: number }[]; langs: string[] }) => {
  vi.spyOn(c2c.userProfile.preferences, 'get').mockResolvedValue({ data: preferences } as never);
  const getAll = vi.spyOn(outings, 'getAll').mockResolvedValue({ data: { documents: [], total: 0 } } as never);

  shallowMount(DashboardOutingsList, {
    props: { isPersonal: true },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $user: { isLogged: true },
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
    },
  });
  await flushPromises();
  return getAll;
};

describe('DashboardOutingsList', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the personal outings in the langs of the feed preferences', async () => {
    const getAll = await mountList({
      activities: ['mountain_biking'],
      areas: [{ document_id: 14274 }],
      langs: ['fr', 'en'],
    });

    expect(getAll).toHaveBeenCalledWith(expect.objectContaining({ act: 'mountain_biking', a: '14274', l: 'fr,en' }));
  });

  it('shows the outings in all the langs when the preferences have none', async () => {
    const getAll = await mountList({ activities: [], areas: [], langs: [] });

    expect(getAll).toHaveBeenCalledWith(expect.objectContaining({ l: undefined }));
  });
});
