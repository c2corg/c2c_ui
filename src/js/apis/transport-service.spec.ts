import { afterEach, describe, expect, it, vi } from 'vitest';

import transport, { accessWaypointIds } from './transport-service';

import { httpResponse } from '@/js/apis/http-test-utils';

const answer = (stopareas: object[]) => Promise.resolve(httpResponse({ data: { stopareas } }));

describe('transport.getStopareasForDocuments', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gathers the stops of each document, and tells which documents have none', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(transport.http, 'get').mockImplementation((url: string) =>
      url.includes('/1/')
        ? answer([{ name: 'Gare', distance: 120 }, { name: 'Place' }])
        : url.includes('/2/')
          ? answer([])
          : Promise.reject(new Error('Network Error'))
    );

    const result = await transport.getStopareasForDocuments([
      { document_id: 1 },
      { document_id: 2 },
      { document_id: 3 },
    ]);

    expect(result.stopareas).toEqual([
      { name: 'Gare', distance: 120, document_id: 1 },
      { name: 'Place', distance: 0, document_id: 1 },
    ]);
    expect(result.documentResults).toEqual({ 1: true, 2: false, 3: false });
    expect(result.missingTransportForWaypoint).toBe(true);
  });

  it('answers at once without documents', async () => {
    const get = vi.spyOn(transport.http, 'get');

    await expect(transport.getStopareasForDocuments([])).resolves.toEqual({
      stopareas: [],
      missingTransportForWaypoint: false,
      documentResults: {},
    });
    expect(get).not.toHaveBeenCalled();
  });
});

describe('transport.isAnyReachable', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks the waypoints one after the other, up to the first reachable', async () => {
    const isReachable = vi
      .spyOn(transport, 'isReachable')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await transport.isAnyReachable([1, 2, 3])).toBe(true);
    expect(isReachable.mock.calls).toEqual([[1], [2]]);
  });

  it('is false for no waypoint, or none reachable', async () => {
    vi.spyOn(transport, 'isReachable').mockResolvedValue(false);

    expect(await transport.isAnyReachable([])).toBe(false);
    expect(await transport.isAnyReachable([1, 2])).toBe(false);
  });
});

describe('accessWaypointIds', () => {
  const access = (id: number) => ({ document_id: id, waypoint_type: 'access' as const });

  it('is an access waypoint itself', () => {
    expect(accessWaypointIds({ type: 'w', ...access(1), associations: { waypoints: [access(2)] } })).toEqual([1]);
  });

  it('is the access waypoints associated with a route, an outing or another waypoint', () => {
    const waypoints = [access(2), { document_id: 3, waypoint_type: 'summit' as const }, access(4)];
    expect(accessWaypointIds({ type: 'r', document_id: 1, associations: { waypoints } })).toEqual([2, 4]);
    expect(
      accessWaypointIds({ type: 'w', document_id: 1, waypoint_type: 'summit', associations: { waypoints } })
    ).toEqual([2, 4]);
    expect(accessWaypointIds({ type: 'o', document_id: 1 })).toEqual([]);
  });
});
