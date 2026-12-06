// The hut games' chooser: a tile per game with its best score. The rainy scene and the icons are drawn on canvases,
// which jsdom has not: they are left out here
import { mount, RouterLinkStub } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import GamesView from './GamesView.vue';

const destroy = vi.hoisted(() => vi.fn());
vi.mock('@/js/pixel-games/hut-scene', () => ({ createHutScene: () => ({ destroy }) }));
vi.mock('@/js/schuss/sprites', () => ({ makeSkierIcon: () => document.createElement('canvas') }));
vi.mock('@/js/pixel-games/sprite', () => ({
  newCanvas: () => ({ canvas: document.createElement('canvas'), context: {} }),
  paintRows: () => {},
}));
vi.mock('@/js/pixel-games/font', () => ({ loadPixelFont: async () => {} }));
const appSettings = vi.hoisted(() => ({ isMobileShell: false }));
vi.mock('@/stores/app-settings', () => ({ useAppSettingsStore: () => appSettings }));

const mountChooser = () =>
  mount(GamesView, {
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { RouterLink: RouterLinkStub },
    },
  });

const tiles = (wrapper: ReturnType<typeof mountChooser>) =>
  wrapper.findAllComponents(RouterLinkStub).map((link) => ({
    to: (link.props('to') as { name: string }).name,
    text: link.text(),
  }));

describe('GamesView', () => {
  beforeEach(() => {
    appSettings.isMobileShell = false;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    localStorage.clear();
    destroy.mockClear();
  });

  it('offers both games, Barda as new', () => {
    const wrapper = mountChooser();
    const [schuss, barda] = tiles(wrapper);
    expect(schuss.to).toBe('schuss');
    expect(schuss.text).toContain('SCHUSS');
    expect(schuss.text).not.toContain('Best');
    expect(barda.to).toBe('barda');
    expect(barda.text).toContain('NEW');
    wrapper.unmount();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('shows the best scores kept on the device', () => {
    localStorage.setItem('c2c.schussBest', '812');
    localStorage.setItem('c2c.bardaBest', '1450');
    const [schuss, barda] = tiles(mountChooser());
    expect(schuss.text).toContain('Best: 812');
    expect(barda.text).toContain('Best: +1450 m');
    expect(barda.text).not.toContain('NEW');
  });

  it('says on a phone that the games work without a network', () => {
    expect(mountChooser().find('.games-offline').exists()).toBe(false);
    appSettings.isMobileShell = true;
    expect(mountChooser().text()).toContain('for when there is no network');
  });
});
