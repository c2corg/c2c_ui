// The game for the hut kept for offline: its view and its font fetched once online
import { describe, expect, it, vi } from 'vitest';

import { keepSchussOffline } from './schuss-offline';

const loadSchussFont = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/views/SchussView.vue', () => ({ default: {}, loadSchussFont }));

describe('keepSchussOffline', () => {
  it('loads the view of the game and its font, so that the service worker keeps them', async () => {
    await keepSchussOffline();

    expect(loadSchussFont).toHaveBeenCalledOnce();
  });
});
