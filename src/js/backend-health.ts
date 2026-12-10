/**
 * The API version of each backend of the drop-down of the preview builds (see backend-selection.ts), from its
 * `/health`. Fetched when the drop-down opens only: the production API rate-limits (HTTP 429). An answer, or an error,
 * is kept a minute.
 */

import { timeoutSignal } from '@/js/timeout-signal';

const TIMEOUT_MS = 5000;
const CACHE_MS = 60 * 1000;

// label: `describe` (e.g. v6.2.0-12-g96def4e) when the API gives it, else the short commit SHA
// error: the HTTP status when the API answered, else it is unreachable (network, CORS, timeout, not an answer)
export type BackendHealth = { label: string; commitDate?: string } | { error: number | 'unreachable' };

type Cached = { at: number; health: Promise<BackendHealth> };
const cache = new Map<string, Cached>();

export function getBackendHealth(api: string): Promise<BackendHealth> {
  const cached = cache.get(api);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.health;
  }
  const health = fetchBackendHealth(api);
  cache.set(api, { at: Date.now(), health });
  return health;
}

async function fetchBackendHealth(api: string): Promise<BackendHealth> {
  try {
    const response = await fetch(`${api.replace(/\/+$/, '')}/health`, {
      // the point is to see what runs now
      cache: 'no-store',
      signal: timeoutSignal(TIMEOUT_MS),
    });
    if (!response.ok) {
      return { error: response.status };
    }
    const body: { describe?: string; version?: string; commit_date?: string } = await response.json();
    const label = body.describe || body.version?.slice(0, 7);
    return label ? { label, commitDate: body.commit_date || undefined } : { error: 'unreachable' };
  } catch {
    return { error: 'unreachable' };
  }
}
