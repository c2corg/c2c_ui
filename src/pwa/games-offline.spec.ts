// The hut games kept for offline: their views and their font fetched once online
import { describe, expect, it, vi } from 'vitest';

import { keepGamesOffline } from './games-offline';

const loaded = vi.hoisted(() => [] as string[]);
vi.mock('@/views/GamesView.vue', () => (loaded.push('games'), { default: {} }));
vi.mock('@/views/SchussView.vue', () => (loaded.push('schuss'), { default: {} }));
vi.mock('@/views/BardaView.vue', () => (loaded.push('barda'), { default: {} }));
const loadPixelFont = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/js/pixel-games/font', () => ({ loadPixelFont }));

describe('keepGamesOffline', () => {
  it('loads the views of the games and their font, so that the service worker keeps them', async () => {
    await keepGamesOffline();

    expect(loaded.sort()).toEqual(['barda', 'games', 'schuss']);
    expect(loadPixelFont).toHaveBeenCalledOnce();
  });
});
