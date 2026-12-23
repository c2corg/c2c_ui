// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { httpUrl } from './http-url';

describe('httpUrl', () => {
  it.each([
    ['https://www.balisemeteo.com/balise.php?idBalise=1', 'https://www.balisemeteo.com/balise.php?idBalise=1'],
    ['  HTTP://data-avalanche.org/event/2 ', 'HTTP://data-avalanche.org/event/2'],
  ])('keeps the http(s) address %j', (value, expected) => {
    expect(httpUrl(value)).toBe(expected);
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,x',
    '//evil.example/',
    'www.example.org',
    '',
    null,
    undefined,
    42,
  ])('gives no address for %j', (value) => {
    expect(httpUrl(value)).toBeUndefined();
  });
});
