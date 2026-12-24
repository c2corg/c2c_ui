import { describe, expect, it } from 'vitest';

import { sortRules } from './biodiv-advice';

const codes = (rules: { code: string }[]) => rules.map(({ code }) => code);
const rules = (...list: string[]) => list.map((code) => ({ code, name: null }));

describe('sortRules', () => {
  it('puts first what forbids the practice, then what limits it, then what to do on the way', () => {
    const list = rules('CARS-FORBIDDEN', 'NOISE-FORBIDDEN', 'OUTOFTRAIL-FORBIDDEN', 'BIKES-FORBIDDEN');
    expect(codes(sortRules(list, ['mountain_biking']))).toEqual([
      'BIKES-FORBIDDEN',
      'OUTOFTRAIL-FORBIDDEN',
      'NOISE-FORBIDDEN',
      'CARS-FORBIDDEN',
    ]);
    // a hiker: the bikes are no concern of theirs
    expect(codes(sortRules(list, ['hiking']))).toEqual([
      'OUTOFTRAIL-FORBIDDEN',
      'NOISE-FORBIDDEN',
      'CARS-FORBIDDEN',
      'BIKES-FORBIDDEN',
    ]);
  });

  it("counts every practice without activities, and keeps the order of Biodiv'Sports otherwise", () => {
    const list = rules('DOGS-LEASH', 'PARAGLIDING-FORBIDDEN', 'FIRE-FORBIDDEN', 'PEDESTRIAN-FORBIDDEN');
    expect(codes(sortRules(list, null))).toEqual([
      'PARAGLIDING-FORBIDDEN',
      'PEDESTRIAN-FORBIDDEN',
      'DOGS-LEASH',
      'FIRE-FORBIDDEN',
    ]);
  });
});
