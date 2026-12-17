import { describe, expect, it } from 'vitest';

import { parseYetiUrl, withYetiUrl } from './yeti-url';

describe('yeti-url', () => {
  it('reads the layers a link asks for, in the order of the list, and ignores the unknown ones', () => {
    expect(parseYetiUrl({ yeti: 'winter-routes,coverage,unknown' })).toEqual(['coverage', 'winter-routes']);
    expect(parseYetiUrl({ yeti: ['bulletins'] })).toEqual(['bulletins']);
  });

  it('says nothing without the key, and none with an empty one', () => {
    expect(parseYetiUrl({ bulletin: '1' })).toBeUndefined();
    expect(parseYetiUrl({ yeti: '' })).toEqual([]);
  });

  it('writes the layers shown and keeps the other parameters', () => {
    expect(withYetiUrl({ bbox: '1,2,3,4', layer: 'esri' }, ['coverage', 'bulletins'])).toEqual({
      bbox: '1,2,3,4',
      layer: 'esri',
      yeti: 'coverage,bulletins',
    });
  });

  it('writes no key when no layer is shown', () => {
    expect(withYetiUrl({ yeti: 'coverage', bulletin: '3' }, [])).toEqual({ bulletin: '3' });
  });
});
