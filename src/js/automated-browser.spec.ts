// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isAutomatedBrowser } from './automated-browser';

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36';

describe('isAutomatedBrowser', () => {
  it('is a browser driven by a program, or Chrome without a window', () => {
    expect(isAutomatedBrowser({ webdriver: true, userAgent: CHROME })).toBe(true);
    expect(isAutomatedBrowser({ webdriver: false, userAgent: CHROME.replace('Chrome/', 'HeadlessChrome/') })).toBe(
      true
    );
  });

  it('is not a browser of a person', () => {
    expect(isAutomatedBrowser({ webdriver: false, userAgent: CHROME })).toBe(false);
  });
});
