import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  enterFullscreen,
  exitFullscreen,
  fullscreenElement,
  hasNativeFullscreen,
  isFullscreenPending,
  onFullscreenChange,
} from '@/js/fullscreen';

// jsdom has no Fullscreen API, as the iPhone
describe('fullscreen', () => {
  const element = () => document.body.appendChild(document.createElement('div'));
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));

  // the browser's side: sets the element and tells it
  let native: Element | null = null;
  const setNative = (element: Element | null, event = 'fullscreenchange') => {
    native = element;
    document.dispatchEvent(new Event(event));
  };
  const fake = (target: object, key: string, value: unknown) =>
    Object.defineProperty(target, key, { configurable: true, writable: true, value });
  function browser(request: (this: Element) => Promise<void>) {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => native });
    fake(Element.prototype, 'requestFullscreen', request);
    fake(document, 'exitFullscreen', async () => setNative(null));
  }

  afterEach(async () => {
    await exitFullscreen();
    native = null;
    const faked = document as unknown as Record<string, unknown>;
    for (const key of ['fullscreenElement', 'exitFullscreen', 'webkitFullscreenElement', 'webkitExitFullscreen']) {
      delete faked[key];
    }
    for (const key of ['requestFullscreen', 'webkitRequestFullscreen']) {
      delete (Element.prototype as unknown as Record<string, unknown>)[key];
    }
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('covers the window without the Fullscreen API, and gives the page back', async () => {
    const parent = element();
    parent.style.zIndex = '10';
    const child = parent.appendChild(document.createElement('div'));
    const listener = vi.fn();
    const stop = onFullscreenChange(listener);

    expect(hasNativeFullscreen()).toBe(false);
    await enterFullscreen(child);
    expect(fullscreenElement()).toBe(child);
    expect(child.dataset.fullscreen).toBe('window');
    expect(parent.style.zIndex).toBe('999');
    expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    await exitFullscreen();
    expect(fullscreenElement()).toBeNull();
    expect(child.dataset.fullscreen).toBeUndefined();
    expect(parent.style.zIndex).toBe('10');
    expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('leaves the window on Escape, unless the caller closes on it by itself', async () => {
    const target = element();
    await enterFullscreen(target, { escape: false });
    escape();
    expect(fullscreenElement()).toBe(target);

    await enterFullscreen(target);
    escape();
    expect(fullscreenElement()).toBeNull();
  });

  it('uses the full screen of the browser, and marks the element while in it', async () => {
    browser(async function () {
      setNative(this);
    });
    const target = element();
    await enterFullscreen(target);
    expect(fullscreenElement()).toBe(target);
    expect(target.dataset.fullscreen).toBe('');

    // left by the browser itself (Esc, the system)
    setNative(null);
    expect(target.dataset.fullscreen).toBeUndefined();
  });

  it('uses the prefixed API of the iPad before iPadOS 16.4', async () => {
    Object.defineProperty(document, 'webkitFullscreenElement', { configurable: true, get: () => native });
    fake(Element.prototype, 'webkitRequestFullscreen', function (this: Element) {
      setTimeout(() => setNative(this, 'webkitfullscreenchange'));
    });
    fake(document, 'webkitExitFullscreen', () => setNative(null, 'webkitfullscreenchange'));
    const target = element();
    const entered = enterFullscreen(target);
    // not answered yet
    expect(fullscreenElement()).toBeNull();
    await entered;
    expect(target.dataset.fullscreen).toBe('');

    await exitFullscreen();
    expect(fullscreenElement()).toBeNull();
    expect(target.dataset.fullscreen).toBeUndefined();
  });

  it('covers the window when the browser refuses', async () => {
    browser(() => Promise.reject(new TypeError('not allowed')));
    const target = element();
    await enterFullscreen(target);
    expect(target.dataset.fullscreen).toBe('window');
  });

  it('covers the window while the browser does not answer, then takes its full screen', async () => {
    vi.useFakeTimers();
    let grant = () => {};
    browser(function () {
      return new Promise((resolve) => {
        grant = () => {
          setNative(this);
          resolve();
        };
      });
    });
    const target = element();
    const entered = enterFullscreen(target);
    await vi.advanceTimersByTimeAsync(1500);
    await entered;
    expect(target.dataset.fullscreen).toBe('window');

    grant();
    await vi.advanceTimersByTimeAsync(0);
    expect(target.dataset.fullscreen).toBe('');
    expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(false);
  });

  it('leaves at once a full screen granted after it was left', async () => {
    vi.useFakeTimers();
    let grant = () => {};
    browser(function () {
      return new Promise((resolve) => {
        grant = () => {
          setNative(this);
          resolve();
        };
      });
    });
    const entered = enterFullscreen(element());
    await vi.advanceTimersByTimeAsync(1500);
    await entered;
    await exitFullscreen();

    grant();
    await vi.advanceTimersByTimeAsync(0);
    expect(fullscreenElement()).toBeNull();
  });

  it('covers the window when the prefixed API refuses', async () => {
    fake(Element.prototype, 'webkitRequestFullscreen', () => {
      setTimeout(() => document.dispatchEvent(new Event('webkitfullscreenerror')));
    });
    const target = element();
    await enterFullscreen(target);
    expect(target.dataset.fullscreen).toBe('window');
  });

  it('stays in full screen when asked twice before the browser answers', async () => {
    browser(async function () {
      await Promise.resolve();
      setNative(this);
    });
    const target = element();
    await Promise.all([enterFullscreen(target), enterFullscreen(target)]);
    expect(fullscreenElement()).toBe(target);
    expect(target.dataset.fullscreen).toBe('');
  });

  it('does not cover the window for an element removed from the page', async () => {
    browser(() => Promise.reject(new TypeError('not connected')));
    const target = element();
    const entered = enterFullscreen(target);
    target.remove();
    await entered;
    expect(fullscreenElement()).toBeNull();
    expect(document.documentElement.hasAttribute('data-fullscreen-lock')).toBe(false);
  });

  it('tells a request the browser has still to answer, dropped when left', async () => {
    vi.useFakeTimers();
    browser(() => new Promise(() => {}));
    const parent = element();
    const target = parent.appendChild(document.createElement('div'));
    void enterFullscreen(target);
    expect(isFullscreenPending(parent)).toBe(true);
    await exitFullscreen();
    expect(isFullscreenPending(parent)).toBe(false);
    await vi.advanceTimersByTimeAsync(1500);
    expect(fullscreenElement()).toBeNull();
  });

  it('frees the query containers around the element over the window', async () => {
    const box = element();
    box.style.setProperty('container-type', 'inline-size');
    const target = box.appendChild(document.createElement('div'));
    const computed = window.getComputedStyle.bind(window);
    // jsdom computes no container-type
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const style = computed(element);
      if (element !== box) return style;
      return { zIndex: 'auto', getPropertyValue: () => 'inline-size' } as unknown as CSSStyleDeclaration;
    });
    const set = vi.spyOn(box.style, 'setProperty');
    await enterFullscreen(target);
    expect(set).toHaveBeenLastCalledWith('container-type', 'normal');
    await exitFullscreen();
    expect(set.mock.calls.at(-1)![0]).toBe('container-type');
    expect(set.mock.calls.at(-1)![1]).not.toBe('normal');
    spy.mockRestore();
  });
});
