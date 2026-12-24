// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isSearchable } from './search-text';

describe('isSearchable', () => {
  it('accepts three characters or more', () => {
    expect(isSearchable('Bud')).toBe(true);
    expect(isSearchable('Mont Blanc')).toBe(true);
  });

  it('accepts two characters when one is a digit', () => {
    expect(isSearchable('K2')).toBe(true);
    expect(isSearchable('M6')).toBe(true);
    expect(isSearchable('12')).toBe(true);
  });

  it('refuses two letters, one character and nothing', () => {
    expect(isSearchable('Bu')).toBe(false);
    expect(isSearchable('K')).toBe(false);
    expect(isSearchable('5')).toBe(false);
    expect(isSearchable('')).toBe(false);
    expect(isSearchable(null)).toBe(false);
    expect(isSearchable(undefined)).toBe(false);
  });

  it('does not count surrounding spaces', () => {
    expect(isSearchable('  K2  ')).toBe(true);
    expect(isSearchable(' Bu ')).toBe(false);
    expect(isSearchable('  a  ')).toBe(false);
  });
});
