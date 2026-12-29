import { describe, expect, it } from 'vitest';

import {
  addDays,
  formatInterval,
  formatPeriod,
  formatTimetableDay,
  formatWeekdays,
  groupByDays,
  isoDate,
  lineTitle,
  modeIcon,
  mondayOf,
  normalizeColour,
  readableTextColour,
  safeWebsite,
  sameTimesByDays,
  seasonalKind,
  splitLines,
  splitTown,
  timetableDays,
} from './transport-utils';

describe('transport-utils', () => {
  describe('normalizeColour', () => {
    it('keeps hexadecimal colours, expanding the short ones', () => {
      expect(normalizeColour('#AFCA0B', '#000000')).toBe('#afca0b');
      expect(normalizeColour('#f0a', '#000000')).toBe('#ff00aa');
    });

    it('knows the basic colour names', () => {
      expect(normalizeColour(' Red ', '#000000')).toBe('#ff0000');
    });

    it('gives the fallback for anything else', () => {
      expect(normalizeColour('rouge vif', '#123456')).toBe('#123456');
      expect(normalizeColour('#12', '#123456')).toBe('#123456');
      expect(normalizeColour(undefined, '#123456')).toBe('#123456');
    });
  });

  it('reads white on dark backgrounds and black on light ones', () => {
    expect(readableTextColour('#1f6fd1')).toBe('#ffffff');
    expect(readableTextColour('#ffff00')).toBe('#000000');
  });

  describe('formatInterval', () => {
    it('reads minutes and hh:mm', () => {
      expect(formatInterval('30')).toBe('30 min');
      expect(formatInterval('05:00')).toBe('5 h');
      expect(formatInterval('01:30')).toBe('1 h 30');
      expect(formatInterval('00:20:00')).toBe('20 min');
      expect(formatInterval('90')).toBe('1 h 30');
    });

    it('gives null when it does not understand', () => {
      expect(formatInterval('every hour')).toBeNull();
      expect(formatInterval('0')).toBeNull();
      expect(formatInterval(undefined)).toBeNull();
    });
  });

  it('tells the seasons of a line', () => {
    expect(seasonalKind('summer')).toBe('summer');
    expect(seasonalKind('winter')).toBe('winter');
    expect(seasonalKind('winter;summer')).toBe('both');
    expect(seasonalKind('yes')).toBe('seasonal');
    expect(seasonalKind('no')).toBeNull();
    expect(seasonalKind(undefined)).toBeNull();
  });

  it('splits the lines of a stop', () => {
    expect(splitLines('A, Y02,,12')).toEqual(['A', 'Y02', '12']);
    expect(splitLines(undefined)).toEqual([]);
  });

  it('only links to http(s) websites', () => {
    expect(safeWebsite('https://example.org/a')).toBe('https://example.org/a');
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite('not a url')).toBeNull();
  });

  it('writes and moves days', () => {
    expect(isoDate(new Date(2026, 9, 26))).toBe('2026-10-26');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
  });

  it('names a day in the language of the page', () => {
    expect(formatTimetableDay('2026-10-26', 'en')).toBe('Monday, October 26');
    expect(formatTimetableDay('2026-10-26', 'fr')).toBe('lundi 26 octobre');
  });

  it.each([
    [{ name: 'Bus Y02 : Annemasse → Sixt', ref: 'Y02', rels: '1,2' }, 'Annemasse ↔ Sixt'],
    // one direction only, or a loop
    [{ name: '591 : Saint-Blaise -> Réaumont', ref: '591', rels: '1' }, 'Saint-Blaise → Réaumont'],
    [{ name: 'Ligne S9 : Jaurès > Montreynaud > Jaurès', ref: 'S9', rels: '1,2' }, 'Jaurès → Montreynaud → Jaurès'],
    // the ends of a line that names its stops
    [{ name: 'CGN 3150: Genève => Nyon => Rolle => Lausanne', ref: '3150', rels: '1,2' }, 'Genève ↔ Lausanne'],
    [{ name: 'Ligne NM : Manigod - Merdassier', ref: 'LM', rels: '1' }, 'Manigod - Merdassier'],
    // nothing to leave out
    [{ name: 'Annecy : Gare -> Lac', ref: '3', rels: '1' }, 'Annecy : Gare → Lac'],
    [{ name: 'Télécabine du Jaillet' }, 'Télécabine du Jaillet'],
    [{ ref: 'Y02' }, ''],
  ])('says where a line goes: %o', (line, title) => {
    expect(lineTitle(line)).toBe(title);
  });

  it('tells a stop from its town', () => {
    expect(splitTown('Gare Routière (Annemasse)')).toEqual({ name: 'Gare Routière', town: 'Annemasse' });
    expect(splitTown('Mairie (Bas) (Sixt-Fer-à-Cheval)')).toEqual({ name: 'Mairie (Bas)', town: 'Sixt-Fer-à-Cheval' });
    expect(splitTown('Romagny')).toEqual({ name: 'Romagny', town: null });
    expect(splitTown(null)).toEqual({ name: '', town: null });
  });

  it('names a week and its days', () => {
    expect(mondayOf('2026-10-26')).toBe('2026-10-26');
    expect(mondayOf('2026-11-01')).toBe('2026-10-26');
    expect(formatPeriod('2026-12-28', '2027-01-03', 'fr')).toBe('28 décembre – 3 janvier');
    expect(formatPeriod('2026-12-28', '2026-12-28', 'fr')).toBe('28 décembre');
    expect(formatWeekdays([1, 2, 3, 4, 5], 'en')).toBe('Mon–Fri');
    expect(formatWeekdays([1, 2, 4, 5], 'en')).toBe('Mon, Tue, Thu, Fri');
    expect(formatWeekdays([1, 2, 3, 6], 'en')).toBe('Mon–Wed, Sat');
    expect(formatWeekdays([1, 2, 3, 4, 5, 6, 7], 'en')).toBeNull();
  });

  it('puts the trips of the same days together', () => {
    const trips = [{ days: [6, 7] }, { days: [1, 2, 3, 4, 5] }, { days: [3] }, { days: [1, 2, 3, 4, 5] }];
    expect(groupByDays(trips).map(({ days, items }) => [days.join(''), items.length])).toEqual([
      ['12345', 2],
      ['67', 1],
      ['3', 1],
    ]);
  });

  it('gives the departures of each day once, the same days together', () => {
    const departures = [
      { time: '06:05', days: [1, 2, 3, 4, 5] },
      { time: '09:00', days: [3, 6] },
      { time: '17:00', days: [1, 2, 3, 4, 5] },
    ];
    expect(sameTimesByDays(departures).map(({ days, items }) => [days.join(''), items.map((i) => i.time)])).toEqual([
      ['1245', ['06:05', '17:00']],
      ['3', ['06:05', '09:00', '17:00']],
      ['6', ['09:00']],
    ]);
  });

  it('picks the icon of a mode, a generic one for the others', () => {
    expect(modeIcon('bus')).toBe('bus');
    expect(modeIcon('trolleybus')).toBe('bus');
    expect(modeIcon('light_rail')).toBe('tram');
    expect(modeIcon('train')).toBe('train');
    expect(modeIcon('aerialway')).toBe('public_transport');
    expect(modeIcon(undefined)).toBe('public_transport');
  });

  it('gives the days that the timetables can be asked for', () => {
    expect(timetableDays('2026-10-26')).toEqual(['2026-10-26', '2027-10-26']);
  });
});
