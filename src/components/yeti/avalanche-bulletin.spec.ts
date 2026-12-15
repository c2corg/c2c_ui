import { describe, expect, it } from 'vitest';

import { dangerAtElevation, plainText, problemLabel, toDangerLevel } from './avalanche-bulletin';

describe('problemLabel', () => {
  const $gettext = (text: string) => text;

  it('gives the label of a known problem type, the raw type otherwise', () => {
    expect(problemLabel($gettext, 'wind_slab')).toBe('Wind slab');
    expect(problemLabel($gettext, 'persistent_weak_layers')).toBe('Persistent weak layers');
    expect(problemLabel($gettext, 'some_unknown_problem')).toBe('some_unknown_problem');
  });

  it('does not take the members of Object for problem types', () => {
    expect(problemLabel($gettext, 'constructor')).toBe('constructor');
    expect(problemLabel($gettext, 'toString')).toBe('toString');
    expect(problemLabel($gettext, '__proto__')).toBe('__proto__');
  });
});

describe('toDangerLevel', () => {
  it('splits the danger at the elevation threshold', () => {
    expect(
      toDangerLevel([
        { mainValue: 'considerable', validTimePeriod: 'all_day', elevation: { upperBound: '2200' } },
        { mainValue: 'high', validTimePeriod: 'all_day', elevation: { lowerBound: '2200' } },
      ])
    ).toEqual({ low: 3, high: 4, altitude: '2200 m', lowEvol: undefined, highEvol: undefined });
  });

  it('tells the afternoon change only where the danger changes', () => {
    expect(
      toDangerLevel([
        { mainValue: 'considerable', validTimePeriod: 'earlier', elevation: { upperBound: '2500' } },
        { mainValue: 'considerable', validTimePeriod: 'earlier', elevation: { lowerBound: '2500' } },
        { mainValue: 'considerable', validTimePeriod: 'later', elevation: { upperBound: '2500' } },
        { mainValue: 'high', validTimePeriod: 'later', elevation: { lowerBound: '2500' } },
      ])
    ).toEqual({ low: 3, high: 3, altitude: '2500 m', lowEvol: undefined, highEvol: 4 });
  });

  it('has one danger for all elevations', () => {
    expect(toDangerLevel([{ mainValue: 'low', validTimePeriod: 'all_day' }])).toEqual({ low: 1, lowEvol: undefined });
    expect(toDangerLevel([{ mainValue: 'no_rating' }])).toEqual({ low: undefined, lowEvol: undefined });
    expect(toDangerLevel()).toEqual({ low: undefined, lowEvol: undefined });
  });
});

describe('plainText', () => {
  it('keeps the lines and drops the HTML', () => {
    expect(plainText('Neige fraîche.<br/>Plaques <b>récentes</b> &amp; anciennes.<br />Fin')).toBe(
      'Neige fraîche.\nPlaques récentes & anciennes.\nFin'
    );
    expect(plainText('<p>Un</p><p>Deux</p>')).toBe('Un\nDeux');
    // SLF's weather
    expect(plainText('<h2>21.11. 17:00</h2><ul><li>Vent: 37&nbsp;km/h</li><li>Direction: SW</li></ul>')).toBe(
      '21.11. 17:00\n• Vent: 37\u00a0km/h\n• Direction: SW'
    );
    expect(plainText('<img src=x onerror="alert(1)">texte')).toBe('texte');
    expect(plainText(undefined)).toBe('');
  });
});

describe('dangerAtElevation', () => {
  // 2 below 2400 m, 3 above, 4 above in the afternoon
  const ratings = [
    { mainValue: 'moderate', elevation: { upperBound: '2400' }, validTimePeriod: 'earlier' },
    { mainValue: 'considerable', elevation: { lowerBound: '2400' }, validTimePeriod: 'earlier' },
    { mainValue: 'high', elevation: { lowerBound: '2400' }, validTimePeriod: 'later' },
  ] as const;

  it('gives the danger of the band holding the elevation, the highest of the day', () => {
    expect(dangerAtElevation([...ratings], 1800)).toBe(2);
    expect(dangerAtElevation([...ratings], 3000)).toBe(4);
  });

  it('gives the highest danger when the elevation is unknown or no band can tell', () => {
    expect(dangerAtElevation([...ratings], null)).toBe(4);
    expect(dangerAtElevation([{ mainValue: 'low', elevation: { upperBound: 'treeline' } }], 1500)).toBe(1);
    // a band of the treeline could be the one of the elevation
    expect(
      dangerAtElevation(
        [
          { mainValue: 'moderate' },
          { mainValue: 'high', elevation: { lowerBound: 'treeline' } },
          { mainValue: 'low', elevation: { upperBound: 'treeline' } },
        ],
        1500
      )
    ).toBe(4);
    expect(dangerAtElevation([], 1500)).toBeUndefined();
    expect(dangerAtElevation([{ mainValue: 'no_rating' }], 1500)).toBeUndefined();
  });
});
