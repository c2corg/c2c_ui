// @vitest-environment node
// The timeout signal, without AbortSignal.timeout on iOS 15
import { afterEach, describe, expect, it, vi } from 'vitest';

import { timeoutSignal } from './timeout-signal';

describe('timeout signal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is the one of the browser when it has one', () => {
    const native = new AbortController().signal;
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(native);
    expect(timeoutSignal(4000)).toBe(native);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(4000);
  });

  it('aborts after the time with a TimeoutError without it (iOS 15)', () => {
    vi.useFakeTimers();
    const native = AbortSignal.timeout;
    (AbortSignal as { timeout?: unknown }).timeout = undefined;
    try {
      const signal = timeoutSignal(4000);
      vi.advanceTimersByTime(3999);
      expect(signal.aborted).toBe(false);
      vi.advanceTimersByTime(1);
      expect(signal.aborted).toBe(true);
      expect((signal.reason as DOMException).name).toBe('TimeoutError');
    } finally {
      AbortSignal.timeout = native;
    }
  });
});
