// The screens of the ski game: start, pause, game over with its reason, best score and tip. The game itself
// (src/js/schuss/game.ts) draws on a canvas, which jsdom has not: it is replaced here by a fake driven by its events
import { mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import SchussView from './SchussView.vue';

import type { SchussEvents } from '@/js/schuss/game';

const fake = vi.hoisted(() => ({
  events: null as unknown as SchussEvents,
  state: 'ready',
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('@/js/schuss/game', () => ({
  createSchuss: (_canvas: HTMLCanvasElement, events: SchussEvents) => {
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
  mount(SchussView, {
    attachTo: document.body,
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { RouterLink: RouterLinkStub },
    },
  });

describe('SchussView', () => {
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

  it('starts from its card, then shows the score only', async () => {
    const wrapper = mountGame();
    expect(wrapper.find('h1').text()).toBe('SCHUSS');
    expect(wrapper.text()).toContain('Tap to jump over cliffs');
    expect((wrapper.findComponent(RouterLinkStub).props('to') as { name: string }).name).toBe('games');

    await wrapper.find('.pixel-button').trigger('click');
    expect(fake.start).toHaveBeenCalledOnce();
    expect(wrapper.find('.pixel-overlay').exists()).toBe(false);

    fake.events.score(42);
    await nextTick();
    expect(wrapper.find('.pixel-hud b').text()).toBe('42');
    wrapper.unmount();
    expect(fake.destroy).toHaveBeenCalledOnce();
  });

  it('pauses and resumes with its button, and pauses when the page is hidden', async () => {
    const wrapper = mountGame();
    await wrapper.find('.pixel-button').trigger('click');

    await wrapper.find('.pixel-pause').trigger('click');
    expect(wrapper.find('h2').text()).toBe('Paused');
    // the button turns to play
    expect(wrapper.find('.pixel-pause').classes()).toContain('is-paused');
    expect(wrapper.find('.pixel-pause').attributes('aria-label')).toBe('Resume');
    await wrapper.find('.pixel-button').trigger('click');
    expect(fake.resume).toHaveBeenCalledOnce();
    expect(wrapper.find('.pixel-overlay').exists()).toBe(false);
    expect(wrapper.find('.pixel-pause').attributes('aria-label')).toBe('Pause');

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('Paused');
    wrapper.unmount();
  });

  it('ends with the reason, the best score kept on the device and a tip; again after a moment', async () => {
    vi.useFakeTimers();
    localStorage.setItem('c2c.schussBest', '100');
    const wrapper = mountGame();
    expect(wrapper.text()).toContain('Best score: 100');
    await wrapper.find('.pixel-button').trigger('click');

    fake.events.score(80);
    fake.events.crash('cliff');
    fake.events.gameOver(80);
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('Skied off a cliff');
    expect(wrapper.text()).toContain('Best score: 100');
    expect(wrapper.find('.pixel-tip').text()).not.toBe('');
    // a thumb still on the screen does not start again at once
    expect(wrapper.find('.pixel-button').attributes('disabled')).toBeDefined();
    vi.advanceTimersByTime(600);
    await nextTick();
    expect(wrapper.find('.pixel-button').attributes('disabled')).toBeUndefined();

    await wrapper.find('.pixel-button').trigger('click');
    fake.events.crash('yeti');
    fake.events.gameOver(150);
    await nextTick();
    expect(wrapper.find('h2').text()).toBe('The yeti got you');
    expect(wrapper.find('.pixel-new-best').exists()).toBe(true);
    expect(localStorage.getItem('c2c.schussBest')).toBe('150');
    wrapper.unmount();
  });

  it('shows the gate bonus and the yeti warning where the game says', async () => {
    vi.useFakeTimers();
    const wrapper = mountGame();
    fake.events.popup('gate', 120, 40, 50);
    fake.events.popup('yeti', 30, 200, 0);
    await nextTick();

    const popups = wrapper.findAll('.pixel-popup');
    expect(popups.map((popup) => popup.text())).toEqual(['+50', 'YETI!']);
    expect(popups[0].attributes('style')).toContain('left: 120px');
    expect(popups[1].classes()).toContain('is-warning');
    vi.advanceTimersByTime(900);
    await nextTick();
    expect(wrapper.findAll('.pixel-popup')).toHaveLength(0);
    wrapper.unmount();
  });
});
