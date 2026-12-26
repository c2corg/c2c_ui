import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createRouter, createWebHashHistory } from 'vue-router';

import OutingsDownloader from './OutingsDownloader.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import utils from '@/js/utils';

describe('OutingsDownloader', () => {
  it('writes the links to camptocamp.org, whatever the base and the router of the build', async () => {
    const router = createRouter({
      history: createWebHashHistory('/c2c_ui/master/'),
      routes: [
        { path: '/', component: { render: () => null } },
        { path: '/outings/:id', name: 'outing', component: { render: () => null } },
      ],
    });
    vi.spyOn(c2c.outing as DocumentService, 'fullDownload').mockResolvedValue([]);
    const downloadCsv = vi.spyOn(utils, 'downloadCsv').mockImplementation(() => {});
    const wrapper = mount(OutingsDownloader, {
      props: { profileId: 5 },
      global: {
        plugins: [router],
        config: {
          globalProperties: {
            $gettext: (text: string) => text,
            $documentUtils: { getDocumentTitle: () => '' },
          } as never,
        },
        stubs: { 'fa-icon': true },
      },
    });

    await wrapper.find('button').trigger('click');
    await flushPromises();

    const url = downloadCsv.mock.calls[0][2]!.get('url') as unknown as (document: { document_id: number }) => string;
    expect(url({ document_id: 7 })).toBe('https://www.camptocamp.org/outings/7');
  });
});
