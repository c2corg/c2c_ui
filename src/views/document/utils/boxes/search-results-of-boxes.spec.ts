import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import RecentOutingsBox from './RecentOutingsBox.vue';
import RoutesBox from './RoutesBox.vue';

import SearchResults from '@/components/SearchResults.vue';
import service from '@/js/apis/partner-outings-service';

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { lang: 'fr' }, name: 'route' }) }));

const route = (document_id: number, title: string, activities = ['hiking']) => ({
  document_id,
  type: 'r',
  activities,
  locales: [{ lang: 'fr', title }],
});
const outing = (document_id: number, quality = 'medium') => ({ document_id, type: 'o', quality, locales: [] });

const TYPES: Record<string, string> = { r: 'route', w: 'waypoint', i: 'image', b: 'book' };

async function resultsOfBox(box: object, document: object, props: object = {}) {
  vi.spyOn(service, 'getRoutes').mockResolvedValue({ total: 0, items: [] });
  vi.spyOn(service, 'getAll').mockResolvedValue({ total: 0, items: [] } as never);
  const wrapper = mount(box, {
    props: { document, ...props },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $ngettext: (text: string) => text,
          $language: { current: 'fr' },
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $documentUtils: {
            getDocumentType: (type: string) => TYPES[type],
            getDocumentTitle: (doc: { locales: { title: string }[] }) => doc.locales[0].title,
            getDocumentsBbox: () => null,
          },
        } as never,
      },
      directives: { translate: {} },
      stubs: {
        RouterLink: true,
        PrettyRouteLink: { props: ['route'], template: '<span class="link">{{ route.document_id }}</span>' },
        PrettyOutingLink: { props: ['outing'], template: '<span class="link">{{ outing.document_id }}</span>' },
        AccordionItem: { template: '<div><slot name="content" /></div>' },
        AddLink: true,
        PrintButton: true,
        IconActivity: true,
      },
    },
  });
  await flushPromises();
  return wrapper.findAllComponents(SearchResults).map((list) => {
    const { documents, ...results } = list.props('results')!;
    const ids = documents.map((document) => document.document_id);
    // the links are in the list that gives them their context
    expect(list.findAll('.link').map((link) => Number(link.text()))).toEqual(ids);
    return { ids, ...results };
  });
}

afterEach(() => vi.restoreAllMocks());

describe('the routes box', () => {
  it('goes through the routes of a waypoint by activity, in the order of the box', async () => {
    const documents = [route(1, 'C', ['hiking', 'skitouring']), route(2, 'B'), route(3, 'A', ['skitouring'])];
    const results = await resultsOfBox(RoutesBox, {
      document_id: 5,
      type: 'w',
      associations: { all_routes: { documents, total: 800 } },
    });

    const complete = { documentType: 'route', start: 0, end: 2, total: 2 };
    expect(results).toHaveLength(2);
    expect(results).toContainEqual({ ...complete, ids: [2, 1], query: { w: 5, act: 'hiking' } });
    expect(results).toContainEqual({ ...complete, ids: [3, 1], query: { w: 5, act: 'skitouring' } });
  });

  it('has no search for the routes associated to a route, that the API cannot filter', async () => {
    const document = { document_id: 5, type: 'r', associations: { routes: [route(1, 'B'), route(2, 'A')] } };
    const results = await resultsOfBox(RoutesBox, document, { disableActivitySplit: true });

    expect(results).toEqual([{ documentType: 'route', ids: [2, 1], query: null, start: 0, end: 2, total: 2 }]);
  });
});

describe('the outings box', () => {
  const documents = [outing(3), outing(2, 'empty'), outing(1)];

  it('goes on with the older outings of a route, without the empty ones', async () => {
    const document = { document_id: 5, type: 'r', associations: { recent_outings: { documents, total: 91 } } };

    expect(await resultsOfBox(RecentOutingsBox, document)).toEqual([
      { documentType: 'outing', ids: [3, 1], query: { r: 5, qa: 'draft,great' }, start: 0, end: 0, total: 91 },
    ]);
  });

  it('asks for nothing more when the box has all the outings', async () => {
    const document = { document_id: 5, type: 'r', associations: { recent_outings: { documents, total: 3 } } };

    expect(await resultsOfBox(RecentOutingsBox, document)).toMatchObject([{ ids: [3, 1], end: 3, total: 3 }]);
  });

  it('has no search for the outings associated to an image', async () => {
    const document = { document_id: 5, type: 'i', associations: { outings: documents } };

    expect(await resultsOfBox(RecentOutingsBox, document, { includeEmptyOutings: true })).toMatchObject([
      { ids: [3, 2, 1], query: null, end: 3, total: 3 },
    ]);
  });
});
