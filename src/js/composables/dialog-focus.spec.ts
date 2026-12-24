import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, nextTick, ref, useTemplateRef } from 'vue';

import { useDialogFocus } from './dialog-focus';

const Dialog = defineComponent({
  props: { initially: Boolean },
  setup(props) {
    const isOpen = ref(props.initially);
    useDialogFocus(isOpen, useTemplateRef<HTMLElement>('dialog'));
    return { isOpen };
  },
  template: `<div ref="dialog" class="dialog" tabindex="-1">
    <button class="first" /><button disabled /><input class="field"><button tabindex="-1" /><a class="last" href="#" />
  </div>`,
});

const tab = (shiftKey = false) => {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event.defaultPrevented;
};

describe('useDialogFocus', () => {
  const wrappers: { unmount: () => void }[] = [];
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    document.body.innerHTML = '';
  });
  const make = (open = false) => {
    const wrapper = mount(Dialog, { props: { initially: open }, attachTo: document.body });
    wrappers.push(wrapper);
    const focus = (selector: string) => wrapper.find<HTMLElement>(selector).element.focus();
    // at once, as show() and hide() of a modal
    const set = (value: boolean) => {
      wrapper.vm.isOpen = value;
      return nextTick();
    };
    return { wrapper, focus, set, element: wrapper.element as HTMLElement };
  };
  const focusedOpener = () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    return opener;
  };

  it('takes the focus when it opens, and gives it back once closed', async () => {
    const opener = focusedOpener();
    const { set, element } = make();
    expect(document.activeElement).toBe(opener);
    await set(true);
    expect(document.activeElement).toBe(element);
    await set(false);
    expect(document.activeElement).toBe(opener);
  });

  it('gives it back when the dialog goes with its page still open, not when another field took it', async () => {
    const opener = focusedOpener();
    const { wrapper } = make(true);
    await nextTick();
    wrapper.unmount();
    expect(document.activeElement).toBe(opener);

    const again = make(true);
    await nextTick();
    const other = focusedOpener();
    await again.set(false);
    expect(document.activeElement).toBe(other);
  });

  it('leaves the focus on the field its page chose', async () => {
    const opener = focusedOpener();
    const { wrapper, focus, set } = make();
    const opening = set(true);
    focus('.field');
    await opening;
    expect(document.activeElement).toBe(wrapper.find('.field').element);
    await set(false);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps Tab in the dialog, both ways, and leaves it alone between its fields', async () => {
    const { wrapper, focus, set } = make(true);
    await nextTick();
    const at = (selector: string) => expect(document.activeElement).toBe(wrapper.find(selector).element);

    expect(tab(true)).toBe(true);
    at('.last');
    expect(tab()).toBe(true);
    at('.first');
    expect(tab(true)).toBe(true);
    at('.last');
    focus('.field');
    expect(tab()).toBe(false);
    // lost: back in the dialog
    (document.activeElement as HTMLElement).blur();
    expect(tab()).toBe(true);
    at('.first');

    await set(false);
    expect(tab()).toBe(false);
  });

  it('gives the focus lost to the dialog opened last', async () => {
    const under = make(true);
    await nextTick();
    under.focus('.field');
    const over = make(true);
    await nextTick();
    expect(document.activeElement).toBe(over.element);
    over.element.blur();
    tab();
    expect(document.activeElement).toBe(over.wrapper.find('.first').element);
    await over.set(false);
    expect(document.activeElement).toBe(under.wrapper.find('.field').element);
  });
});
