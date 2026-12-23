// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { grantedPosition } from './browser-position';

const mockBrowser = (state: string, position: number[] | null = [6.1, 45.9]) => {
  const getCurrentPosition = vi.fn((resolve: PositionCallback, reject: PositionErrorCallback) =>
    position
      ? resolve({ coords: { longitude: position[0], latitude: position[1] } } as GeolocationPosition)
      : reject({ code: 2 } as GeolocationPositionError)
  );
  vi.stubGlobal('navigator', {
    geolocation: { getCurrentPosition },
    permissions: { query: vi.fn(async () => ({ state })) },
  });
  return getCurrentPosition;
};

describe('grantedPosition', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the position when the browser already allows it', async () => {
    mockBrowser('granted');
    expect(await grantedPosition()).toEqual([6.1, 45.9]);
  });

  it('never asks: nothing when the permission is not granted yet, or refused', async () => {
    for (const state of ['prompt', 'denied']) {
      const getCurrentPosition = mockBrowser(state);
      expect(await grantedPosition()).toBeNull();
      expect(getCurrentPosition).not.toHaveBeenCalled();
    }
  });

  it('is null when the position fails, or without the APIs', async () => {
    mockBrowser('granted', null);
    expect(await grantedPosition()).toBeNull();
    vi.stubGlobal('navigator', {});
    expect(await grantedPosition()).toBeNull();
  });
});
