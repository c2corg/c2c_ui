// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getBackendHealth } from './backend-health';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// the cache is kept per API for the page: each test uses its own
describe('getBackendHealth', () => {
  it('gives describe with the commit date, else the short SHA', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          json({ version: '96def4e0123', describe: 'v6.2.0-12-g96def4e', commit_date: '2026-11-20T10:00:00Z' })
        )
    );
    expect(await getBackendHealth('https://a.example.org/')).toEqual({
      label: 'v6.2.0-12-g96def4e',
      commitDate: '2026-11-20T10:00:00Z',
    });
    expect(fetch).toHaveBeenCalledWith('https://a.example.org/health', expect.objectContaining({ cache: 'no-store' }));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ version: '96def4e0123' })));
    expect(await getBackendHealth('https://b.example.org')).toEqual({ label: '96def4e' });
  });

  it('gives the HTTP status of an error, or unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 429)));
    expect(await getBackendHealth('https://c.example.org')).toEqual({ error: 429 });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await getBackendHealth('https://d.example.org')).toEqual({ error: 'unreachable' });
  });

  it('keeps the answer a minute, so the production API is asked once', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn().mockResolvedValue(json({ version: '96def4e0123' }));
    vi.stubGlobal('fetch', fetchFn);

    await getBackendHealth('https://e.example.org');
    await vi.advanceTimersByTimeAsync(59_000);
    await getBackendHealth('https://e.example.org');
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    await getBackendHealth('https://e.example.org');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
