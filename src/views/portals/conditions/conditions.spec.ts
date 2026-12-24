// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  addDays,
  atAltitude,
  buildRows,
  commonDate,
  filterGroups,
  groupDistance,
  groupRows,
  haversine,
  middle,
  nearest,
  newSnow,
  parisDay,
  regionDistance,
  sharedFigure,
  snowByRegion,
  snowDepth,
  snowLine,
  sortGroups,
  type Filters,
  type RowsInput,
  type SnowDays,
} from './conditions';
import { dangerDay, newSnowOf, region } from './fixtures';

import type { AvalancheSnow } from '@/js/apis/avalanche-bulletin-service';

const TODAY = '2026-12-22';
const NOW = Date.parse('2026-12-22T19:00:00+01:00');
const days = (entries: Record<string, AvalancheSnow>): SnowDays => new Map(Object.entries(entries));

const rows = (input: Partial<RowsInput>) =>
  buildRows({
    latest: [],
    regions: null,
    snow: new Map(),
    starred: new Set(),
    window: 3,
    altitude: 2000,
    position: null,
    now: NOW,
    countryName: (code) => code,
    ...input,
  });

const NO_FILTER: Filters = { text: '', country: '', maxDanger: null, minSnow: null, maxKm: null };
const ids = (groups: { regions: { id: string }[] }[]) => groups.map((group) => group.regions.map((r) => r.id));

describe('the days', () => {
  it('is that of Europe/Paris, whatever the time zone', () => {
    expect(parisDay(Date.parse('2026-12-22T22:59:00Z'))).toBe('2026-12-22');
    expect(parisDay(Date.parse('2026-12-22T23:00:00Z'))).toBe('2026-12-23');
    // summer time
    expect(parisDay(Date.parse('2026-06-22T22:00:00Z'))).toBe('2026-06-23');
  });
  it('adds and takes days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('atAltitude', () => {
  const levels = [
    { elevation: 2500, value: 30 },
    { elevation: 1500, value: 10 },
  ];
  it('takes the level, else interpolates between the two around it', () => {
    expect(atAltitude(levels, 1500)).toEqual({ elevation: 1500, value: 10 });
    expect(atAltitude(levels, 2000)).toEqual({ elevation: 2000, value: 20 });
    expect(atAltitude(levels, 2200)).toEqual({ elevation: 2200, value: 24 });
  });
  it('takes the nearest one outside, never extrapolating', () => {
    expect(atAltitude(levels, 1000)).toEqual({ elevation: 1500, value: 10 });
    expect(atAltitude(levels, 3000)).toEqual({ elevation: 2500, value: 30 });
    expect(atAltitude([{ elevation: 1800, value: 5 }], 2000)).toEqual({ elevation: 1800, value: 5 });
    expect(atAltitude([], 2000)).toBeNull();
  });
});

describe('newSnow', () => {
  it('sums the window up to the last observed day, today or yesterday, keeping the range', () => {
    const snow = days({
      '2026-12-19': newSnowOf(100, 100),
      '2026-12-20': newSnowOf(2, 5),
      '2026-12-21': newSnowOf(10, 20),
      '2026-12-22': newSnowOf(1, 3),
    });
    expect(newSnow(snow, TODAY, 3, 2000)).toEqual({
      min: 13,
      max: 28,
      from: '2026-12-20',
      to: '2026-12-22',
      covered: 3,
      window: 3,
      // France: not the altitude asked
      elevations: [1800],
    });
    expect(middle(newSnow(snow, TODAY, 1, 2000)!)).toBe(2);
    expect(newSnow(snow, TODAY, 4, 2000)!.max).toBe(128);
  });
  it('ends yesterday when today has nothing yet, and is not provided before that', () => {
    const snow = days({ '2026-12-21': newSnowOf(10, 20) });
    expect(newSnow(snow, TODAY, 1, 2000)).toMatchObject({ from: '2026-12-21', to: '2026-12-21', min: 10 });
    expect(newSnow(snow, '2026-12-23', 3, 2000)).toBeNull();
    expect(newSnow(undefined, TODAY, 3, 2000)).toBeNull();
  });
  it('never sums a forecast, which does not move the window either', () => {
    const snow = days({ '2026-12-21': newSnowOf(10, 20), '2026-12-22': newSnowOf(50, 60, true) });
    expect(newSnow(snow, TODAY, 2, 2000)).toMatchObject({ to: '2026-12-21', min: 10, max: 20, covered: 1 });
    expect(newSnow(days({ '2026-12-22': newSnowOf(50, 60, true) }), TODAY, 2, 2000)).toBeNull();
  });
  it('says how many days it covers when some are missing: they are not dry', () => {
    const snow = days({
      '2026-12-20': newSnowOf(0, 0),
      '2026-12-22': newSnowOf(5, 5),
      '2026-12-21': { new: [], depth: [], limit: null },
    });
    expect(newSnow(snow, TODAY, 3, 2000)).toMatchObject({ covered: 2, window: 3, min: 5, max: 5 });
  });
  it('keeps a dry day as a 0', () => {
    expect(newSnow(days({ '2026-12-22': newSnowOf(0, 0) }), TODAY, 1, 2000)).toMatchObject({ min: 0, max: 0 });
  });
  it('interpolates between the two elevations of SLF', () => {
    const slf = (low: number, high: number): AvalancheSnow => ({
      new: [
        { elevation: 1500, min: low, max: low, forecast: false },
        { elevation: 2500, min: high, max: high, forecast: false },
      ],
      depth: [],
      limit: null,
    });
    const snow = days({ '2026-12-22': slf(10, 30), '2026-12-21': slf(0, 10) });
    expect(newSnow(snow, TODAY, 2, 2000)).toMatchObject({ min: 25, max: 25, elevations: [2000] });
    expect(newSnow(snow, TODAY, 2, 3000)).toMatchObject({ min: 40, elevations: [2500] });
    // rounded once summed: 0.5 cm a day is not 1 cm a day
    const thin = days({ '2026-12-22': slf(0, 1), '2026-12-21': slf(0, 1), '2026-12-20': slf(0, 1) });
    expect(newSnow(thin, TODAY, 3, 2000)).toMatchObject({ min: 2, max: 2, covered: 3 });
  });
});

const depth = (limit: AvalancheSnow['limit'] = null): AvalancheSnow => ({
  new: [],
  depth: [
    { elevation: 1500, north: 55, south: null },
    { elevation: 2000, north: 110, south: 80 },
  ],
  limit,
});

describe('snowDepth and snowLine', () => {
  it('takes the last day that has one, today or yesterday, at the altitude', () => {
    expect(snowDepth(days({ '2026-12-21': depth() }), TODAY, 1750)).toEqual({
      date: '2026-12-21',
      north: { elevation: 1750, value: 83 },
      // one level only on that side
      south: { elevation: 2000, value: 80 },
    });
    expect(snowDepth(days({ '2026-12-20': depth() }), TODAY, 2000)).toBeNull();
  });
  it('skips a day without any figure', () => {
    const empty = { new: [], depth: [{ elevation: 1500, north: null, south: null }], limit: null };
    expect(snowDepth(days({ '2026-12-22': empty, '2026-12-21': depth() }), TODAY, 2000)!.date).toBe('2026-12-21');
  });
  it('takes the snow line of the day of the depth, a missing side staying missing', () => {
    const snow = days({
      '2026-12-22': depth({ north: 900, south: null }),
      '2026-12-21': depth({ north: 1, south: 2 }),
    });
    expect(snowLine(snow, TODAY, '2026-12-22')).toEqual({ date: '2026-12-22', north: 900, south: null });
    expect(snowLine(days({ '2026-12-22': depth() }), TODAY, '2026-12-22')).toBeNull();
    // without depth, the last day with a line
    expect(snowLine(days({ '2026-12-21': { new: [], depth: [], limit: { north: 1, south: 2 } } }), TODAY)).toEqual({
      date: '2026-12-21',
      north: 1,
      south: 2,
    });
  });
});

describe('the distance', () => {
  const box = { bbox: [5, 45, 6, 46] as [number, number, number, number], center: [5.5, 45.5] as [number, number] };
  it('is to the nearest edge of the box of the region, 0 inside it', () => {
    expect(regionDistance([5.2, 45.2], box).km).toBe(0);
    expect(regionDistance([7, 45.5], box).km).toBeCloseTo(haversine([7, 45.5], [6, 45.5]), 6);
    expect(haversine([0, 45], [0, 46])).toBeCloseTo(111.2, 0);
  });
  it('lets the center decide between equals', () => {
    const list = rows({
      latest: [dangerDay('FR-01', 1), dangerDay('FR-02', 1), dangerDay('FR-03', 1)],
      regions: [
        region('FR-01', 'Far', { bbox: [5, 45, 7, 46], center: [6.5, 45.5] }),
        region('FR-02', 'Near', { bbox: [5, 45, 7, 46], center: [5.6, 45.5] }),
        region('FR-03', 'Away', { bbox: [10, 45, 11, 46], center: [10.5, 45.5] }),
      ],
      position: [5.5, 45.5],
    });
    expect(nearest(list, new Set()).map((row) => row.name)).toEqual(['Near', 'Far', 'Away']);
    expect(nearest(list, new Set(['FR-02']), 1).map((row) => row.name)).toEqual(['Far']);
    expect(groupDistance({ key: 'g', regions: [list[2], list[0]] })!.km).toBe(0);
  });
  it('is unknown without the position', () => {
    const list = rows({ latest: [dangerDay('FR-01', 1)], regions: [region('FR-01', 'One')] });
    expect(list[0].distance).toBeNull();
    expect(nearest(list, new Set())).toEqual([]);
  });
});

describe('buildRows', () => {
  it('has a row for each region with a latest danger or starred, the others not', () => {
    const list = rows({
      latest: [dangerDay('FR-01', 2)],
      regions: [region('FR-01', 'One'), region('FR-02', 'Two'), region('FR-03', 'Three')],
      starred: new Set(['FR-02']),
    });
    expect(list.map((row) => [row.name, row.status, row.danger])).toEqual([
      ['One', 'current', 2],
      ['Two', 'none', null],
    ]);
  });
  it('has no danger for a bulletin that is over, nor for one without rating', () => {
    const list = rows({
      latest: [dangerDay('FR-01', 4, { validEnd: '2026-12-22T17:00:00+01:00' }), dangerDay('NO-01', null)],
    });
    expect(list.map((row) => [row.status, row.danger])).toEqual([
      ['expired', null],
      ['current', null],
    ]);
    // checked against the time given: it was current before
    expect(
      rows({
        latest: [dangerDay('FR-01', 4, { validEnd: '2026-12-22T17:00:00+01:00' })],
        now: Date.parse('2026-12-22T16:00:00+01:00'),
      })[0].danger
    ).toBe(4);
  });
  it('names a region by its id, its country by the prefix, without the regions of the API', () => {
    expect(rows({ latest: [dangerDay('CH-5214', 2)] })[0]).toMatchObject({
      name: 'CH-5214',
      country: 'CH',
      region: null,
    });
  });
  it('joins the snow on the region, whatever the day of the danger', () => {
    const snow = snowByRegion([
      { region: 'FR-01', date: '2026-12-22', snow: newSnowOf(1, 2) },
      { region: 'FR-01', date: '2026-12-21', snow: null },
    ]);
    expect(rows({ latest: [dangerDay('FR-01', 2)], snow })[0].newSnow).toMatchObject({ min: 1, max: 2 });
  });
});

describe('commonDate', () => {
  it('is the day of most of the current dangers', () => {
    const list = rows({
      latest: [
        dangerDay('FR-01', 1, {}, '2026-12-22'),
        dangerDay('FR-02', 1),
        dangerDay('FR-03', 1),
        dangerDay('AT-01', 1, { validEnd: '2026-12-20T00:00:00Z' }, '2026-12-20'),
      ],
    });
    expect(commonDate(list)).toBe('2026-12-23');
    expect(commonDate(list.slice(0, 2))).toBe('2026-12-23');
    expect(commonDate(list.slice(3))).toBe('2026-12-20');
    expect(commonDate([])).toBeNull();
  });
});

describe('groups, filters and sort', () => {
  const list = () =>
    rows({
      latest: [
        dangerDay('AT-01', 3, { groupId: '1', trend: 'increasing' }),
        dangerDay('AT-02', 3, { groupId: '1', trend: 'increasing' }),
        dangerDay('FR-01', 2, { groupId: null, trend: 'decreasing', problems: [], aspects: [] }),
        dangerDay('FR-02', null, { groupId: null, trend: null }),
        dangerDay('FR-03', 1, { validEnd: '2026-12-20T00:00:00Z' }),
      ],
      regions: [
        region('AT-01', 'Ötztal'),
        region('AT-02', 'Zillertal'),
        region('FR-01', 'Vercors'),
        region('FR-02', 'Aravis'),
        region('FR-03', 'Beaufortain'),
      ],
      snow: snowByRegion([
        { region: 'FR-01', date: TODAY, snow: newSnowOf(10, 20) },
        { region: 'FR-02', date: TODAY, snow: newSnowOf(30, 40) },
      ]),
    });

  it('groups the regions sharing a bulletin, never those without group', () => {
    expect(ids(groupRows(list(), true))).toEqual([['AT-01', 'AT-02'], ['FR-01'], ['FR-02'], ['FR-03']]);
    expect(groupRows(list(), false)).toHaveLength(5);
  });
  it('shows a snow figure of a group only when its regions share it', () => {
    const [group] = groupRows(list(), true);
    expect(sharedFigure(group, 'newSnow')).toBeNull();
    const different = rows({
      latest: [dangerDay('CH-1', 1, { groupId: '1' }), dangerDay('CH-2', 1, { groupId: '1' })],
      snow: snowByRegion([{ region: 'CH-1', date: TODAY, snow: newSnowOf(10, 20) }]),
    });
    expect(sharedFigure(groupRows(different, true)[0], 'newSnow')).toBe('differs');
  });
  it('filters by text, without accents or case, on every name of a group, which stays whole', () => {
    const groups = groupRows(list(), true);
    // the one found names the group
    expect(ids(filterGroups(groups, { ...NO_FILTER, text: 'ZILLER' }))).toEqual([['AT-02', 'AT-01']]);
    expect(ids(filterGroups(groups, { ...NO_FILTER, text: 'otz' }))).toEqual([['AT-01', 'AT-02']]);
    expect(ids(filterGroups(groups, { ...NO_FILTER, text: 'ver ors' }))).toEqual([['FR-01']]);
    expect(filterGroups(groups, { ...NO_FILTER, text: 'otz ziller' })).toEqual([]);
  });
  it('filters by country, maximum danger and new snow: a missing figure does not pass', () => {
    const groups = groupRows(list(), false);
    expect(ids(filterGroups(groups, { ...NO_FILTER, country: 'AT' }))).toHaveLength(2);
    // neither the unrated nor the expired one
    expect(ids(filterGroups(groups, { ...NO_FILTER, maxDanger: 2 }))).toEqual([['FR-01']]);
    expect(ids(filterGroups(groups, { ...NO_FILTER, minSnow: 15 }))).toEqual([['FR-01'], ['FR-02']]);
    expect(ids(filterGroups(groups, { ...NO_FILTER, minSnow: 16 }))).toEqual([['FR-02']]);
  });
  it('filters by distance once the position is known', () => {
    const groups = groupRows(list(), false);
    expect(filterGroups(groups, { ...NO_FILTER, maxKm: 1 })).toHaveLength(5);
    const located = groupRows(
      rows({
        latest: [dangerDay('FR-01', 1), dangerDay('FR-02', 1)],
        regions: [region('FR-01', 'A'), region('FR-02', 'B', { bbox: [10, 45, 11, 46], center: [10.5, 45.5] })],
        position: [6, 45],
      }),
      false
    );
    expect(ids(filterGroups(located, { ...NO_FILTER, maxKm: 100 }))).toEqual([['FR-01']]);
  });
  it('sorts by name: country, then region', () => {
    expect(ids(sortGroups(groupRows(list(), true), 'name', 'asc'))).toEqual([
      ['AT-01', 'AT-02'],
      ['FR-02'],
      ['FR-03'],
      ['FR-01'],
    ]);
  });
  it('puts the missing values last in both directions: unrated and expired are not a low danger', () => {
    const groups = groupRows(list(), true);
    expect(ids(sortGroups(groups, 'danger', 'asc'))).toEqual([['FR-01'], ['AT-01', 'AT-02'], ['FR-02'], ['FR-03']]);
    expect(ids(sortGroups(groups, 'danger', 'desc'))).toEqual([['AT-01', 'AT-02'], ['FR-01'], ['FR-02'], ['FR-03']]);
    const single = groupRows(list(), false);
    expect(ids(sortGroups(single, 'snow', 'desc')).slice(0, 2)).toEqual([['FR-02'], ['FR-01']]);
    expect(ids(sortGroups(single, 'snow', 'asc')).slice(0, 2)).toEqual([['FR-01'], ['FR-02']]);
    // no problem listed is a missing value, not the fewest
    expect(ids(sortGroups(single, 'problems', 'asc')).at(-2)).toEqual(['FR-03']);
    expect(ids(sortGroups(single, 'problems', 'asc')).at(-1)).toEqual(['FR-01']);
    expect(ids(sortGroups(single, 'trend', 'asc'))[0]).toEqual(['FR-01']);
  });
});
