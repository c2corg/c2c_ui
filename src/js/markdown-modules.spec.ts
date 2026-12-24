import { describe, expect, it } from 'vitest';

import { moduleOf } from './markdown-modules';

describe('moduleOf', () => {
  it('knows the modules of the texts', () => {
    for (const name of ['search', 'stats', 'outings', 'trips', 'events', 'ideas', 'partners']) {
      expect(moduleOf(name)?.component).toBeTruthy();
    }
  });

  it('ignores the unknown ones, even the names of Object.prototype', () => {
    expect(moduleOf('nothing')).toBeUndefined();
    expect(moduleOf('')).toBeUndefined();
    expect(moduleOf('toString')).toBeUndefined();
    expect(moduleOf('__proto__')).toBeUndefined();
    expect(moduleOf('constructor')).toBeUndefined();
  });

  it('bounds the number of items from 1 to 12, with a fallback', () => {
    const outings = moduleOf('outings')!;
    expect(outings.props({}, undefined)).toEqual({ count: 3 });
    expect(outings.props({ count: '1' }, undefined)).toEqual({ count: 1 });
    expect(outings.props({ count: '12' }, undefined)).toEqual({ count: 12 });
    for (const bad of ['0', '13', '-2', '2.5', 'many', '']) {
      expect(outings.props({ count: bad }, undefined)).toEqual({ count: 3 });
    }
  });

  it('asks the trips of two days at least by default', () => {
    const trips = moduleOf('trips')!;
    expect(trips.props({}, undefined)).toEqual({ count: 3, minDays: 2 });
    expect(trips.props({ count: '5', days: '4' }, undefined)).toEqual({ count: 5, minDays: 4 });
  });

  it('gives the events their tag when written', () => {
    const events = moduleOf('events')!;
    expect(events.props({}, undefined)).toEqual({ count: 3 });
    expect(events.props({ tag: 'challenge' }, undefined)).toEqual({ count: 3, tag: 'challenge' });
  });

  it('gives the ideas the document of the text', () => {
    const ideas = moduleOf('ideas')!;
    expect(ideas.props({}, 281891)).toEqual({ page: 281891, count: 6 });
    expect(ideas.props({ count: '4' }, undefined)).toEqual({ page: undefined, count: 4 });
  });
});
