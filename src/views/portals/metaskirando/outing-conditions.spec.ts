// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { c2cOuting, partnerOuting } from './fixtures';
import { outingConditions } from './outing-conditions';

describe('outingConditions', () => {
  it('gives the conditions of an outing of c2c', () => {
    expect(outingConditions(c2cOuting({ conditions: ' Powder on the glacier ' }))).toEqual({
      text: 'Powder on the glacier',
      truncated: false,
    });
  });

  it('tells the conditions cut by the API, without their "…"', () => {
    expect(outingConditions(c2cOuting({ conditions: 'Powder on the …' }))).toEqual({
      text: 'Powder on the',
      truncated: true,
    });
  });

  it('gives none without conditions', () => {
    expect(outingConditions(c2cOuting())).toBeNull();
    expect(outingConditions(c2cOuting({ conditions: null }))).toBeNull();
    expect(outingConditions(c2cOuting({ conditions: '  \n' }))).toBeNull();
  });

  it('gives none for an outing of another site', () => {
    expect(outingConditions(partnerOuting({ conditions: 'Powder' }))).toBeNull();
  });
});
