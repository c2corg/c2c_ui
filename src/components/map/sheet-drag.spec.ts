import { describe, expect, it } from 'vitest';

import { releasedSize } from './sheet-drag';

describe('releasedSize', () => {
  const heights = { title: 80, normal: 300, full: 700 };

  it('goes to the nearest size when let go slowly, and closes under half of the title', () => {
    expect(releasedSize(550, 0, 'normal', heights)).toBe('full');
    expect(releasedSize(420, 0.1, 'normal', heights)).toBe('normal');
    expect(releasedSize(120, -0.1, 'normal', heights)).toBe('title');
    expect(releasedSize(30, 0, 'normal', heights)).toBe('closed');
  });

  it('goes to the next size in the direction of a flick', () => {
    expect(releasedSize(320, 1, 'normal', heights)).toBe('full');
    expect(releasedSize(100, 1, 'title', heights)).toBe('normal');
    expect(releasedSize(680, -1, 'full', heights)).toBe('normal');
    expect(releasedSize(280, -1, 'normal', heights)).toBe('title');
    expect(releasedSize(70, -1, 'title', heights)).toBe('closed');
  });

  it('has no full size for a content that shows whole', () => {
    const whole = { title: 80, normal: 300, full: 300 };
    expect(releasedSize(300, 1, 'normal', whole)).toBe('normal');
    expect(releasedSize(300, 0, 'normal', whole)).toBe('normal');
  });
});
