// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { httpUrl } from './partner-sources';

describe('httpUrl', () => {
  it('keeps the http and https urls', () => {
    expect(httpUrl('https://gulliver.it/report/1')).toBe('https://gulliver.it/report/1');
    expect(httpUrl('http://skitour.fr/sorties/2')).toBe('http://skitour.fr/sorties/2');
  });

  it('drops anything else: a script, data, a relative path, nothing', () => {
    expect(httpUrl('javascript:alert(1)')).toBeUndefined();
    expect(httpUrl('data:text/html,<b>x</b>')).toBeUndefined();
    expect(httpUrl('/sorties/2')).toBeUndefined();
    expect(httpUrl('')).toBeUndefined();
    expect(httpUrl(null)).toBeUndefined();
    expect(httpUrl(undefined)).toBeUndefined();
  });
});
