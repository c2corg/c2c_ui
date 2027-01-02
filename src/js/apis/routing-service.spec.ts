import { afterEach, describe, expect, it, vi } from 'vitest';

import { HttpClient } from './http';
import routingService from './routing-service';

const answer = (coordinates?: number[][]) => ({
  data: { features: coordinates ? [{ geometry: { type: 'LineString', coordinates } }] : [] },
});

describe('routingService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks the way between two places, and gives its positions', async () => {
    const get = vi.spyOn(HttpClient.prototype, 'get').mockResolvedValue(
      answer([
        [6, 45, 1200],
        [6.01, 45.01, 1300],
      ]) as never
    );
    expect(await routingService.findPath([6.00000049, 45, NaN], [6.01, 45.01])).toEqual([
      [6, 45],
      [6.01, 45.01],
    ]);
    expect(get.mock.calls[0][1]!.params).toMatchObject({ lonlats: '6.000000,45.000000|6.010000,45.010000' });
  });

  it('leaves out the positions that change nothing to the way', async () => {
    vi.spyOn(HttpClient.prototype, 'get').mockResolvedValue(
      answer([
        [6, 45],
        [6.0001, 45.00001],
        [6.0002, 45],
        [6.0002, 45.0002],
      ]) as never
    );
    expect(await routingService.findPath([6, 45], [6.0002, 45.0002])).toEqual([
      [6, 45],
      [6.0002, 45],
      [6.0002, 45.0002],
    ]);
  });

  it('gives null without a way, or when the engine does not answer', async () => {
    const get = vi.spyOn(HttpClient.prototype, 'get').mockResolvedValue(answer() as never);
    expect(await routingService.findPath([6, 45], [6.01, 45])).toBeNull();
    get.mockResolvedValue(
      answer([
        [6, 45],
        [null as unknown as number, 45],
      ]) as never
    );
    expect(await routingService.findPath([6, 45], [6.01, 45])).toBeNull();
    get.mockRejectedValue(new Error('400'));
    expect(await routingService.findPath([6, 45], [6.01, 45])).toBeNull();
  });

  it('does not ask for places that are too far apart', async () => {
    const get = vi.spyOn(HttpClient.prototype, 'get');
    expect(await routingService.findPath([6, 45], [7, 45])).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
