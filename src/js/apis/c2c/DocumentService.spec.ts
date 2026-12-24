import { afterEach, describe, expect, it, vi } from 'vitest';

import routeCooked from './fixtures/route-cooked.json';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { httpResponse } from '@/js/apis/http-test-utils';

const answer = (data: unknown) => vi.spyOn(c2c.http, 'get').mockResolvedValue(httpResponse({ data, status: 200 }));
const routes = c2c.route as DocumentService;

describe('DocumentService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('checks a document with the schema of its type', async () => {
    answer(routeCooked);
    await expect(routes.getCooked(routeCooked.document_id, 'fr')).resolves.toMatchObject({ data: routeCooked });

    // an unknown activity: an error in the tests (and in development), a report in production
    answer({ ...routeCooked, activities: ['surfing'] });
    await expect(routes.getCooked(routeCooked.document_id, 'fr')).rejects.toThrow('Unexpected response to GET');
  });

  it('accepts a merged document, which only gives the one it was merged into', async () => {
    const merged = { redirects_to: 12, available_langs: ['fr'] };
    answer(merged);

    await expect(routes.get(11)).resolves.toMatchObject({ data: merged });
    await expect(routes.getCooked(11, 'fr')).resolves.toMatchObject({ data: merged });
  });

  it('counts a read in the views of the document only when it is its page', async () => {
    const get = answer(routeCooked);
    await routes.getCooked(11, 'fr', { view: true });
    expect(get.mock.calls[0]![0]).toBe('/routes/11?cook=fr');
    // favourites, offline copies, prints, statistics...
    await routes.getCooked(11, 'fr');
    expect(get.mock.calls[1]![0]).toBe('/routes/11?cook=fr&view=0');
    // the editor, the map sheets...
    await routes.get(11, 'fr');
    expect(get.mock.calls[2]![1]).toMatchObject({ params: { l: 'fr', view: 0 } });
  });
});
