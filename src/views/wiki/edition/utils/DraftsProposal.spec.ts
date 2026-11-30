// The drafts a new outing form proposes to continue: all of them from nowhere, the matching ones from a route's page
import { mount, RouterLinkStub } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DraftsProposal from './DraftsProposal.vue';

import type { PendingOuting } from '@/pwa/outing-queue';

const state = vi.hoisted(() => ({
  pending: [] as PendingOuting[],
  query: {} as Record<string, string>,
}));
vi.mock('@/stores/outing-queue', () => ({ useOutingQueueStore: () => ({ pending: state.pending }) }));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({ query: state.query, params: { lang: 'fr' } }),
}));

const draft = (id: string, routes: number[], queuedAt = 1): PendingOuting => ({
  id,
  queuedAt,
  owner: 7,
  payload: {
    locales: [{ lang: 'fr', title: id }],
    associations: { routes: routes.map((document_id) => ({ document_id })) },
  } as PendingOuting['payload'],
  title: id,
  attempts: 0,
  lastError: null,
  needsRouteAssoc: false,
  routeNote: '',
  conflict: false,
  freezeReason: null,
  ambiguous: false,
});

function mountProposal() {
  return mount(DraftsProposal, {
    global: {
      stubs: { RouterLink: RouterLinkStub },
      config: {
        globalProperties: {
          $gettext: (s: string) => s,
          $language: { current: 'fr' },
          $documentUtils: { getDocumentType: (letter: string) => ({ r: 'route', w: 'waypoint' })[letter] },
        } as never,
      },
    },
  });
}

const links = (wrapper: ReturnType<typeof mountProposal>) =>
  wrapper.findAllComponents(RouterLinkStub).map((link) => ({ to: link.props('to'), text: link.text() }));

describe('DraftsProposal', () => {
  beforeEach(() => {
    state.pending = [];
    state.query = {};
  });

  it('shows nothing without drafts', () => {
    expect(mountProposal().html()).toBe('<!--v-if-->');
  });

  it('from nowhere, proposes the latest three drafts, and the page of all of them', () => {
    state.pending = [draft('a', [1], 1), draft('b', [], 4), draft('c', [2], 3), draft('d', [3], 2)];
    const found = links(mountProposal());

    expect(found.slice(0, 3).map((link) => (link.to as { query: unknown }).query)).toEqual([
      { draft: 'b' },
      { draft: 'c' },
      { draft: 'd' },
    ]);
    expect(found[3]).toMatchObject({ to: { name: 'drafts' } });
  });

  it("from a route's page, proposes its drafts, and those without a route, which get it", () => {
    state.query = { r: '5' };
    state.pending = [draft('same', [5], 3), draft('none', [], 2), draft('other', [6], 1)];
    const found = links(mountProposal());

    expect(found).toEqual([
      { to: { name: 'outing-add', params: { lang: 'fr' }, query: { draft: 'same' } }, text: 'Continue' },
      {
        to: { name: 'outing-add', params: { lang: 'fr' }, query: { draft: 'none', r: '5' } },
        text: 'Continue with this route',
      },
    ]);
  });

  it('from another document, proposes nothing', () => {
    state.query = { w: '8' };
    state.pending = [draft('a', [])];

    expect(links(mountProposal())).toEqual([]);
  });

  it('is put away to start a new outing', async () => {
    state.pending = [draft('a', [])];
    const wrapper = mountProposal();

    await wrapper.get('button').trigger('click');
    expect(wrapper.find('.drafts-proposal').exists()).toBe(false);
  });
});
