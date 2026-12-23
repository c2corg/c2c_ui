import { describe, expect, it } from 'vitest';

import { biggestChanges, peakMonth, seasonWindows } from './season-evolution';

// `count` outings on the first of a month (1 to 12) of a year
const outings = (year: number, month: number, count: number) =>
  Array.from({ length: count }, () => ({ date_start: `${year}-${String(month).padStart(2, '0')}-01` }));

describe('seasonWindows', () => {
  it('needs enough outings', () => {
    expect(seasonWindows(outings(2020, 7, 49))).toEqual([]);
    expect(seasonWindows(outings(2020, 7, 50))).toHaveLength(1);
  });

  it('slides windows of 5 years by one year, in shares of each window', () => {
    const list = [...outings(2010, 8, 30), ...outings(2016, 5, 30)];
    const windows = seasonWindows(list);
    // 2010-2014, 2011-2015 hold nothing but 2010: only 2010-2014; 2012-2016 to 2016-2020 do not exist (last year 2016)
    expect(windows.map((w) => [w.start, w.end, w.count])).toEqual([
      [2010, 2014, 30],
      [2012, 2016, 30],
    ]);
    expect(windows[0]!.shares[7]).toBe(1);
    expect(windows[1]!.shares[4]).toBe(1);
  });

  it('leaves out the windows with too few outings', () => {
    const list = [...outings(2000, 1, 40), ...outings(2010, 2, 10), ...outings(2020, 3, 40)];
    const windows = seasonWindows(list);
    expect(windows.every((w) => w.count >= 20)).toBe(true);
    expect(windows.some((w) => w.start <= 2010 && w.end >= 2010 && w.count === 10)).toBe(false);
  });

  it('makes one window of all the years when they are fewer than a window', () => {
    const windows = seasonWindows([...outings(2024, 6, 30), ...outings(2026, 9, 30)]);
    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({ start: 2024, end: 2026, count: 60 });
  });

  it('skips outings without a valid date', () => {
    const windows = seasonWindows([...outings(2020, 7, 50), { date_start: null }, { date_start: 'bad' }, {}]);
    expect(windows[0]!.count).toBe(50);
  });
});

describe('peakMonth and biggestChanges', () => {
  const [reference, compared] = [
    { start: 2008, end: 2012, count: 10, shares: [0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0, 0, 0, 0] },
    { start: 2022, end: 2026, count: 10, shares: [0, 0, 0, 0, 0.35, 0.25, 0.2, 0.2, 0, 0, 0, 0] },
  ];

  it('finds the busiest month', () => {
    expect(peakMonth(reference)).toBe(7);
    expect(peakMonth(compared)).toBe(4);
  });

  it('lists the months that changed most first', () => {
    const changes = biggestChanges(reference, compared, 2);
    expect(changes.map(([month]) => month).sort()).toEqual([4, 7]);
    expect(changes.find(([month]) => month === 7)![1]).toBeCloseTo(-0.2);
  });
});
