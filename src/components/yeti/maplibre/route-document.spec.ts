import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadRouteDocument } from './route-document';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const answer = (geometry: Record<string, string | null>) =>
  vi
    .spyOn(c2c.route as DocumentService, 'getCooked')
    .mockResolvedValue({ data: { document_id: 1, geometry } } as never);
const map = () => ({ fitBounds: vi.fn(), setZoom: vi.fn() });
const title = (document: C2cDocument) => `Route ${document.document_id}`;

afterEach(() => vi.restoreAllMocks());

describe('loadRouteDocument', () => {
  it('gives the detailed geometry as lines in degrees, and frames the route', async () => {
    const getCooked = answer({
      geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }),
      geom_detail: JSON.stringify({
        type: 'LineString',
        coordinates: [
          [...fromLonLat([6, 45]), 1000],
          [...fromLonLat([6.2, 45.1]), 1200],
        ],
      }),
    });
    const fake = map();

    const { lines, title: loaded } = await loadRouteDocument(fake as never, 12, 'fr', title, 12);

    expect(getCooked).toHaveBeenCalledWith(12, 'fr');
    expect(loaded).toBe('Route 1');
    expect(lines).toHaveLength(1);
    expect(lines[0][1][0]).toBeCloseTo(6.2);
    expect(lines[0][1][2]).toBeCloseTo(1200);
    expect(fake.fitBounds).toHaveBeenCalledOnce();
    expect(fake.setZoom).not.toHaveBeenCalled();
  });
  it('shows the place of a route without detail, from far enough for the form to be usable', async () => {
    answer({
      geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }),
      geom_detail: null,
    });
    const fake = map();

    const { lines } = await loadRouteDocument(fake as never, 12, 'fr', title, 12);

    expect(lines).toEqual([]);
    const [[west, south]] = fake.fitBounds.mock.calls[0];
    expect(west).toBeCloseTo(6);
    expect(south).toBeCloseTo(45);
    expect(fake.setZoom).toHaveBeenCalledWith(12);
  });
});
