// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { formatExposureTime } from './exposure-time';

describe('formatExposureTime', () => {
  it('shows short exposures as a fraction of a second', () => {
    expect(formatExposureTime(0.00045454545454545455)).toBe('1/2200 s');
    expect(formatExposureTime(0.004)).toBe('1/250 s');
    expect(formatExposureTime(1 / 3003)).toBe('1/3003 s');
    expect(formatExposureTime(0.25)).toBe('1/4 s');
  });

  it('shows long exposures in seconds with at most one decimal', () => {
    expect(formatExposureTime(0.3)).toBe('0.3 s');
    expect(formatExposureTime(0.5)).toBe('0.5 s');
    expect(formatExposureTime(1.3333)).toBe('1.3 s');
    expect(formatExposureTime(2)).toBe('2 s');
    expect(formatExposureTime(30)).toBe('30 s');
  });
});
