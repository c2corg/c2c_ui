import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchRouteDocument, frameRouteDocument } from './route-document';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const answer = (geometry: Record<string, string | null>) =>
  vi
    .spyOn(c2c.route as DocumentService, 'getCooked')
    .mockResolvedValue({ data: { document_id: 1, geometry } } as never);
const map = () => ({ fitBounds: vi.fn(), setZoom: vi.fn(), getBearing: () => 20 });
const title = (document: C2cDocument) => `Route ${document.document_id}`;

afterEach(() => vi.restoreAllMocks());

describe('fetchRouteDocument', () => {
  it('gives the detailed geometry as lines in degrees, its title and its bounds', async () => {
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

    const { lines, title: loaded, bounds } = await fetchRouteDocument(12, 'fr', title);

    expect(getCooked).toHaveBeenCalledWith(12, 'fr');
    expect(loaded).toBe('Route 1');
    expect(lines).toHaveLength(1);
    expect(lines[0][1][0]).toBeCloseTo(6.2);
    expect(lines[0][1][2]).toBeCloseTo(1200);
    expect(bounds![0]).toBeCloseTo(6);
    expect(bounds![3]).toBeCloseTo(45.1);
  });
  it('gives the place of a route without detail', async () => {
    answer({
      geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }),
      geom_detail: null,
    });
    const { lines, bounds } = await fetchRouteDocument(12, 'fr', title);
    expect(lines).toEqual([]);
    expect(bounds![0]).toBeCloseTo(6);
    expect(bounds![1]).toBeCloseTo(45);
  });
  it('does not touch the map', async () => {
    answer({ geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6, 45]) }), geom_detail: null });
    const fake = map();
    await fetchRouteDocument(12, 'fr', title);
    expect(fake.fitBounds).not.toHaveBeenCalled();
  });
});

describe('frameRouteDocument', () => {
  it('fits the route, with a margin', () => {
    const fake = map();
    frameRouteDocument(fake as never, { lines: [[[6, 45, 0]]], title: '', bounds: [6, 45, 6.2, 45.1] }, 12);
    expect(fake.fitBounds).toHaveBeenCalledWith([6, 45, 6.2, 45.1], {
      padding: 50,
      maxZoom: 17,
      animate: false,
      bearing: 20,
    });
    expect(fake.setZoom).not.toHaveBeenCalled();
  });
  it('shows the place of a route without detail from far enough for the form to be usable', () => {
    const fake = map();
    frameRouteDocument(fake as never, { lines: [], title: '', bounds: [6, 45, 6, 45] }, 12);
    expect(fake.fitBounds).toHaveBeenCalledWith([6, 45, 6, 45], { animate: false, bearing: 20 });
    expect(fake.setZoom).toHaveBeenCalledWith(12);
  });
  it('leaves the map alone without bounds', () => {
    const fake = map();
    frameRouteDocument(fake as never, { lines: [], title: '', bounds: null }, 12);
    expect(fake.fitBounds).not.toHaveBeenCalled();
  });
});
