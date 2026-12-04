import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PasswordRequirements from './PasswordRequirements.vue';

const isPasswordPwned = vi.hoisted(() => vi.fn());
vi.mock('@/js/pwned-password', () => ({ default: isPasswordPwned }));

const mountRequirements = (password: string) =>
  mount(PasswordRequirements, {
    props: { password },
    global: {
      stubs: { FaIcon: true },
      directives: { translate: {} },
      config: { globalProperties: { $gettext: (text: string) => text } as never },
    },
  });

describe('PasswordRequirements', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    isPasswordPwned.mockReset();
  });

  it('warns about a password of data breaches, once the rules are met and the typing pauses', async () => {
    isPasswordPwned.mockResolvedValue(true);
    const wrapper = mountRequirements('Password123!');
    expect(wrapper.find('.pwned-password').exists()).toBe(false);

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();

    expect(isPasswordPwned).toHaveBeenCalledWith('Password123!');
    expect(wrapper.find('.pwned-password').exists()).toBe(true);
  });

  it('does not check a password that does not meet the rules', async () => {
    mountRequirements('password');
    await vi.advanceTimersByTimeAsync(500);

    expect(isPasswordPwned).not.toHaveBeenCalled();
  });

  it('shows nothing when the password is not breached, or unknown', async () => {
    isPasswordPwned.mockResolvedValue(undefined);
    const wrapper = mountRequirements('Abcdef12345!');
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();

    expect(wrapper.find('.pwned-password').exists()).toBe(false);
  });

  it('drops the answer of a password no longer typed', async () => {
    isPasswordPwned.mockResolvedValue(true);
    const wrapper = mountRequirements('Password123!');
    await vi.advanceTimersByTimeAsync(500);
    await wrapper.setProps({ password: 'Password123!x' });
    await flushPromises();

    expect(wrapper.find('.pwned-password').exists()).toBe(false);
  });
});
