// @vitest-environment node
// The game for the hut kept for offline: its view, its font and its dictionary fetched once online
import { describe, expect, it, vi } from 'vitest';

import { keepSchussOffline } from './schuss-offline';

const loadSchussFont = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/views/SchussView.vue', () => ({ default: {}, loadSchussFont }));
const loadView = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/stores/language', () => ({ useLanguageStore: () => ({ loadView }) }));

describe('keepSchussOffline', () => {
  it('loads the view of the game, its font and its dictionary, so that the service worker keeps them', async () => {
    await keepSchussOffline();

    expect(loadSchussFont).toHaveBeenCalledOnce();
    expect(loadView).toHaveBeenCalledWith('SchussView');
  });
});
