// The screens of the packing game: start, pause, game over with the stage reached, best climb and tip. The game itself
// (src/js/barda/game.ts) draws on a canvas, which jsdom has not: it is replaced here by a fake driven by its events
import { mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import BardaView from './BardaView.vue';

import type { BardaEvents } from '@/js/barda/game';

const fake = vi.hoisted(() => ({
  events: null as unknown as BardaEvents,
  state: 'ready',
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('@/js/barda/game', () => ({
  createBarda: (_canvas: HTMLCanvasElement, events: BardaEvents) => {
    fake.events = events;
    return {
      start: () => {
        fake.state = 'playing';
        fake.start();
      },
      pause: () => {
        fake.state = 'paused';
        fake.pause();
      },
      resume: () => {
        fake.state = 'playing';
        fake.resume();
      },
      destroy: fake.destroy,
      get state() {
        return fake.state;
      },
    };
  },
}));

const mountGame = () =>
  mount(BardaView, {
    attachTo: document.body,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { RouterLink: RouterLinkStub },
    },
  });

describe('BardaView', () => {
  beforeEach(() => {
    fake.state = 'ready';
    vi.clearAllMocks();
    localStorage.clear();
    vi.stubGlobal(
      'FontFace',
      class {
        load = async () => this;
      }
    );
    Object.defineProperty(document, 'fonts', { value: { add: () => {} }, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts from its card, then shows the metres climbed and the stage', async () => {
    const wrapper = mountGame();
    expect(wrapper.find('h1').text()).toBe('BARDA');
    expect(wrapper.text()).toContain('Tap the pocket to keep');
    expect((wrapper.findComponent(RouterLinkStub).props('to') as { name: string }).name).toBe('games');

    await wrapper.find('.pixel-button').trigger('click');
    expect(fake.start).toHaveBeenCalledOnce();
    expect(wrapper.find('.pixel-overlay').exists()).toBe(false);

    fake.events.score(320, 'forest');
    await nextTick();
    expect(wrapper.find('.pixel-hud b').text()).toBe('+320 m');
    expect(wrapper.find('.barda-stage').text()).toBe('Forest');
    wrapper.unmount();
    expect(fake.destroy).toHaveBeenCalledOnce();
  });

  it('labels the windows of the lid where the game says', async () => {
    const wrapper = mountGame();
    fake.events.layout({ x: 100, y: 50 }, { x: 260, y: 50 }, 4);
    await nextTick();

    const labels = wrapper.findAll('.barda-label');
    expect(labels.map((label) => label.text())).toEqual(['NEXT', 'POCKET']);
    expect(labels[1].attributes('style')).toContain('left: 260px');
    expect(labels[1].attributes('style')).toContain('font-size: 20px');
    wrapper.unmount();
  });

  it('pauses and resumes with its button or the keyboard, and pauses when the page is hidden', async () => {
    const wrapper = mountGame();
    await wrapper.find('.pixel-button').trigger('click');

    await wrapper.find('.pixel-pause').trigger('click');
    expect(wrapper.find('h2').text()).toBe('Paused');
    expect(wrapper.find('.pixel-pause').attributes('aria-label')).toBe('Resume');
    await wrapper.find('.pixel-button').trigger('click');
    expect(fake.resume).toHaveBeenCalledOnce();
    expect(wrapper.find('.pixel-overlay').exists()).toBe(false);

    dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('Paused');
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(wrapper.find('.pixel-overlay').exists()).toBe(false);

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('Paused');
    wrapper.unmount();
  });

  it('ends with the stage reached, the best climb kept on the device and a tip; again after a moment', async () => {
    vi.useFakeTimers();
    localStorage.setItem('c2c.bardaBest', '500');
    const wrapper = mountGame();
    expect(wrapper.text()).toContain('Best: +500 m');
    await wrapper.find('.pixel-button').trigger('click');

    fake.events.gameOver(350, 'forest');
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('The bag won’t close');
    expect(wrapper.find('.pixel-final').text()).toBe('+350 m');
    expect(wrapper.text()).toContain('Reached: Forest');
    expect(wrapper.text()).toContain('Best: +500 m');
    expect(wrapper.find('.pixel-tip').text()).not.toBe('');
    expect(wrapper.find('.pixel-button').attributes('disabled')).toBeDefined();
    vi.advanceTimersByTime(600);
    await nextTick();
    expect(wrapper.find('.pixel-button').text()).toBe('Pack again');
    expect(wrapper.find('.pixel-button').attributes('disabled')).toBeUndefined();

    await wrapper.find('.pixel-button').trigger('click');
    fake.events.gameOver(1250, 'glacier');
    await nextTick();
    expect(wrapper.find('.pixel-new-best').exists()).toBe(true);
    expect(wrapper.text()).toContain('Reached: Glacier');
    expect(localStorage.getItem('c2c.bardaBest')).toBe('1250');
    wrapper.unmount();
  });

  it('shows the metres packed, the marmot and its bite where the game says', async () => {
    vi.useFakeTimers();
    const wrapper = mountGame();
    fake.events.popup('rows', 120, 300, 120);
    fake.events.popup('marmot', 20, 200, 0);
    fake.events.popup('shoo', 20, 200, 25);
    fake.events.popup('munch', 30, 210, 0);
    await nextTick();

    const popups = wrapper.findAll('.pixel-popup');
    expect(popups.map((popup) => popup.text())).toEqual(['+120 m', 'Marmot!', 'Shoo! +25 m', 'Munch!']);
    expect(popups[0].attributes('style')).toContain('left: 120px');
    expect(popups[1].classes()).toContain('is-warning');
    expect(popups[2].classes()).not.toContain('is-warning');
    vi.advanceTimersByTime(900);
    await nextTick();
    expect(wrapper.findAll('.pixel-popup')).toHaveLength(0);
    wrapper.unmount();
  });
});
