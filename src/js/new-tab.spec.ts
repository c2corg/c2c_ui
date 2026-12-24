// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { hasNewTabModifier, opensInNewTab } from './new-tab';

describe('new tab clicks', () => {
  it('opens a new tab with Ctrl, Cmd or Shift', () => {
    expect(hasNewTabModifier({ ctrlKey: true })).toBe(true);
    expect(hasNewTabModifier({ metaKey: true })).toBe(true);
    expect(hasNewTabModifier({ shiftKey: true })).toBe(true);
    expect(hasNewTabModifier({})).toBe(false);
    expect(hasNewTabModifier({ altKey: true } as never)).toBe(false);
  });

  it('opens a new tab with the middle button too', () => {
    expect(opensInNewTab({ button: 1 })).toBe(true);
    expect(opensInNewTab({ button: 0, metaKey: true })).toBe(true);
    expect(opensInNewTab({ button: 0 })).toBe(false);
    expect(opensInNewTab({})).toBe(false);
  });
});
