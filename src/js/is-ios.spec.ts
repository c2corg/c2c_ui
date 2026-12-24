// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import isIos from './is-ios';

function stubNavigator(userAgent: string, platform: string, maxTouchPoints = 0) {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints });
}

describe('isIos', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true on an iPhone', () => {
    stubNavigator('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone');
    expect(isIos()).toBe(true);
  });

  it('is true on an iPad that says it is a Mac', () => {
    stubNavigator('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5);
    expect(isIos()).toBe(true);
  });

  it('is false on a Mac, and on Android', () => {
    stubNavigator('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0);
    expect(isIos()).toBe(false);
    stubNavigator('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5);
    expect(isIos()).toBe(false);
  });
});
