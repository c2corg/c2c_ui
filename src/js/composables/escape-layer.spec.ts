import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';

import { useEscapeLayer } from './escape-layer';

const escape = () => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  document.dispatchEvent(event);
  return event;
};

// a layer: open or not, and what Escape does to it
const layer = (open = ref(false), close = vi.fn()) => {
  const wrapper = mount(
    defineComponent({
      setup() {
        useEscapeLayer(open, (event) => {
          close(event);
          open.value = false;
        });
        return () => h('div');
      },
    })
  );
  return { open, close, wrapper };
};

describe('useEscapeLayer', () => {
  const wrappers: { unmount: () => void }[] = [];
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  });
  const make = (open = false) => {
    const made = layer(ref(open));
    wrappers.push(made.wrapper);
    return made;
  };

  it('closes an open layer on Escape, and does nothing while it is closed', async () => {
    const { open, close } = make();
    escape();
    expect(close).not.toHaveBeenCalled();

    open.value = true;
    expect(escape().defaultPrevented).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    await nextTick();
    // closed: the key is for the others again
    expect(escape().defaultPrevented).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes the layer opened last first, then the one under it', () => {
    const sheet = make();
    const menu = make();
    sheet.open.value = true;
    menu.open.value = true;

    escape();
    expect(menu.close).toHaveBeenCalledTimes(1);
    expect(sheet.close).not.toHaveBeenCalled();
    escape();
    expect(sheet.close).toHaveBeenCalledTimes(1);
    expect(menu.close).toHaveBeenCalledTimes(1);
  });

  it('ignores a key another handler has already taken, and the other keys', () => {
    const { open, close } = make(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(close).not.toHaveBeenCalled();

    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(close).not.toHaveBeenCalled();
    expect(open.value).toBe(true);
  });

  it('forgets the layer when its component is unmounted while open', () => {
    const { close, wrapper } = make(true);
    wrapper.unmount();
    expect(escape().defaultPrevented).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });
});
