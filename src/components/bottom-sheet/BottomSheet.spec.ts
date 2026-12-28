import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import BottomSheet from './BottomSheet.vue';

const mountSheet = (open = true) =>
  mount(BottomSheet, {
    attachTo: document.body,
    props: { open, title: 'Ratings' },
    slots: { default: '<input class="content" />', footer: '<button class="button">OK</button>' },
    global: {
      stubs: { FaIcon: true },
      config: { globalProperties: { $gettext: (text: string) => text } as never },
    },
  });

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

describe('BottomSheet', () => {
  let wrapper: ReturnType<typeof mountSheet>;
  afterEach(() => wrapper.unmount());

  it('is a dialog named by its title, with its content and its footer', () => {
    wrapper = mountSheet();

    expect(document.getElementById(dialog()!.getAttribute('aria-labelledby')!)!.textContent).toBe('Ratings');
    expect(dialog()!.querySelector('.bottom-sheet-body .content')).not.toBeNull();
    expect(dialog()!.querySelector('.bottom-sheet-footer .button')).not.toBeNull();
  });

  it('keeps the page under it from scrolling while it is open', async () => {
    wrapper = mountSheet(false);
    expect(dialog()).toBeNull();

    await wrapper.setProps({ open: true });
    expect(document.body.style.overflow).toBe('hidden');
    await wrapper.setProps({ open: false });
    expect(document.body.style.overflow).toBe('');
  });

  it('is closed by its cross, the page beside it and Escape', async () => {
    wrapper = mountSheet();
    dialog()!.querySelector<HTMLElement>('.bottom-sheet-close')!.click();
    document.querySelector<HTMLElement>('.bottom-sheet-backdrop')!.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(wrapper.emitted('close')).toHaveLength(3);
  });
});
