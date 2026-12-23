// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { OutingFill, routeFacts, trackFacts, trackFigures } from './outing-fill';

import type { Activity } from '@/js/apis/tracking-service';
import { type GpsTrack, trackFigures as statisticsFigures } from '@/js/geo/gps-file';
import { fromLonLat, toLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// a line north from 45.9° N, 6.8° E, one point per 0.001° (111 m), at these elevations
const line = (elevations: number[]) => elevations.map((z, i) => [...fromLonLat([6.8, 45.9 + i * 0.001]), z]);
const geoJson = (type: string, coordinates: unknown) => JSON.stringify({ type, coordinates });
describe('trackFigures', () => {
  it('measures the distance on the ground and the climbs, not the noise of the elevations', () => {
    const figures = trackFigures(geoJson('LineString', line([1000, 1004, 1001, 1100, 1095, 1102, 1050, 1200])));

    expect(figures.length_total).toBeGreaterThan(775);
    expect(figures.length_total).toBeLessThan(780);
    // 1000 -> 1102 (the bumps of 4 and 5 m are noise), then 1050 -> 1200
    expect(figures.height_diff_up).toBe(102 + 150);
  });

  it('adds the lines of a MultiLineString, without the gaps between them', () => {
    const one = trackFigures(geoJson('LineString', line([1000, 1100])));
    const two = trackFigures(geoJson('MultiLineString', [line([1000, 1100]), line([2000, 2100])]));

    expect(two.length_total).toBe(2 * (one.length_total as number));
    expect(two.height_diff_up).toBe(200);
  });

  it('skips the points without elevation, and gives no gain without elevations', () => {
    expect(trackFigures(geoJson('LineString', line([1000, 0, 1100]))).height_diff_up).toBe(100);
    expect(trackFigures(geoJson('LineString', line([0, 0]))).height_diff_up).toBeUndefined();
    // the time of a tracker point without elevation, read as one
    expect(trackFigures(geoJson('LineString', line([1767268800, 1767272400]))).height_diff_up).toBeUndefined();
    expect(trackFigures(null)).toEqual({});
  });
});

describe('trackFigures, the figures of the statistics page', () => {
  // the figures of the track of the form, and those of the statistics page and of the panel of /map (gps-file.ts,
  // track-statistics.ts): one computation, which once differed for the points without elevation (0) and the times of
  // a tracker read as elevations
  const cases: Record<string, number[]> = {
    noisy: [1000, 1004, 1001, 1100, 1095, 1102, 1050, 1200],
    'a point without elevation': [1000, 0, 1100],
    'a tracker time read as an elevation': [1000, 1767268800, 1100],
    saw: [1000, 1009, 1001, 1009, 1001, 1009, 1001, 1020],
  };

  it.each(Object.entries(cases))('agree, %s', (_, elevations) => {
    const coordinates = line(elevations);
    const form = trackFigures(geoJson('LineString', coordinates));
    const track = {
      geometry: { type: 'LineString', coordinates: coordinates.map(([x, y, z]) => [...toLonLat([x, y]), z]) },
    } as Pick<GpsTrack, 'geometry'>;
    const statistics = statisticsFigures(track);

    expect(form.length_total).toBe(Math.round(statistics.distance * 1000));
    expect(form.height_diff_up).toBe(Math.round(statistics.heightDiffUp));
  });
});

describe('trackFacts', () => {
  const geom = geoJson('LineString', line([1000, 1100]));

  it('takes the days from the times of the track, its figures from its points', () => {
    const facts = trackFacts(
      geom,
      { start: Date.parse('2026-01-01T20:00:00Z'), end: Date.parse('2026-01-02T08:00:00Z') },
      null,
      'UTC'
    );

    expect(facts).toEqual({
      date_start: '2026-01-01',
      date_end: '2026-01-02',
      length_total: trackFigures(geom).length_total,
      height_diff_up: 100,
    });
  });

  it('prefers the day, duration, figures and activities of the tracker activity', () => {
    const activity = {
      date: '2026-01-01T20:00:00Z',
      duration: 3600,
      length: 5000.4,
      heightDiffUp: 1200.6,
      c2cActivities: ['skitouring'],
    } as Activity;

    expect(trackFacts(geom, {}, activity, 'UTC')).toEqual({
      date_start: '2026-01-01',
      date_end: '2026-01-01',
      length_total: 5000,
      height_diff_up: 1201,
      activities: ['skitouring'],
    });
  });

  it('takes the days of the place of the track', () => {
    // 03:00 in Nepal, 22:15 the day before in UTC
    const times = { start: Date.parse('2026-04-09T21:15:00Z'), end: Date.parse('2026-04-10T09:15:00Z') };
    expect(trackFacts(geom, times, null, 'Asia/Kathmandu')).toMatchObject({
      date_start: '2026-04-10',
      date_end: '2026-04-10',
    });
  });

  it('takes the days of a tracker activity in the offset of its date, the time of its place', () => {
    // 23:30 to 01:30 in Canada: 04:30 to 06:30 the next day in UTC
    const activity = { date: '2026-01-01T23:30:00-05:00', duration: 7200 } as Activity;
    expect(trackFacts(geom, {}, activity, 'Europe/Paris')).toMatchObject({
      date_start: '2026-01-01',
      date_end: '2026-01-02',
    });
  });

  it('gives no days without times nor tracker activity', () => {
    expect(trackFacts(geom, {}, null, 'UTC')).not.toHaveProperty('date_start');
  });
});

describe('routeFacts', () => {
  const route = (values: object) => ({ type: 'r', activities: ['skitouring'], ...values }) as unknown as C2cDocument;
  const title = (doc: C2cDocument) => String(doc.document_id);

  it('takes the extreme elevations, the largest gains, the hardest ratings, and the first route title and location', () => {
    const facts = routeFacts(
      [
        route({
          document_id: 1,
          elevation_min: 1200,
          elevation_max: 3000,
          height_diff_up: 1800,
          ski_rating: '4.1',
          geometry: { geom: 'one' },
        }),
        route({
          document_id: 2,
          elevation_min: 1000,
          elevation_max: 2800,
          height_diff_up: 1500,
          ski_rating: '3.3',
          geometry: { geom: 'two' },
        }),
        route({ document_id: 3, height_diff_up: null, ski_rating: '5.1' }),
      ],
      title
    );

    expect(facts).toEqual({
      elevation_min: 1000,
      elevation_max: 3000,
      height_diff_up: 1800,
      ski_rating: '5.1',
      activities: ['skitouring'],
      title: '1',
      geom: 'one',
    });
  });

  it('gives the activity only when the routes all share a single one', () => {
    const activities = (...lists: string[][]) =>
      routeFacts(
        lists.map((list, i) => route({ document_id: i, activities: list })),
        title
      ).activities;

    expect(activities(['skitouring', 'snowshoeing'], ['skitouring'])).toEqual(['skitouring']);
    expect(activities(['skitouring', 'snowshoeing'], ['snowshoeing', 'skitouring'])).toBeUndefined();
    expect(activities(['skitouring'], ['hiking'])).toBeUndefined();
  });

  it('gives only the figures the activities of the outing show', () => {
    const mountain = route({
      document_id: 1,
      activities: ['mountain_climbing'],
      height_diff_difficulties: 300,
      engagement_rating: 'II',
      rock_free_rating: '5c',
      global_rating: 'AD',
    });

    // a rock climbing outing: no engagement, no height of the difficulties
    expect(routeFacts([mountain], title, ['rock_climbing'])).toEqual({
      activities: ['mountain_climbing'],
      rock_free_rating: '5c',
      global_rating: 'AD',
      title: '1',
      geom: undefined,
    });
    // no activity of its own: those of the activity the routes share
    expect(routeFacts([mountain], title, [])).toMatchObject({
      height_diff_difficulties: 300,
      engagement_rating: 'II',
    });
  });

  it('gives nothing without routes', () => {
    expect(routeFacts([], title)).toEqual({});
  });
});

describe('OutingFill', () => {
  const outing = (values: object = {}) =>
    ({
      date_start: null,
      date_end: null,
      length_total: null,
      height_diff_up: null,
      activities: [],
      ...values,
    }) as unknown as C2cDocument;

  it('fills the empty fields, never what the user entered', () => {
    const doc = outing({ height_diff_up: 500 });
    const fill = new OutingFill(doc);

    expect(fill.write('track', { length_total: 1000, height_diff_up: 900, activities: ['hiking'] })).toEqual([
      'length_total',
      'activities',
    ]);
    expect(doc).toMatchObject({ length_total: 1000, height_diff_up: 500, activities: ['hiking'] });
  });

  it('keeps both days when the user entered the start day', () => {
    const doc = outing({ date_start: '2026-01-01' });

    new OutingFill(doc).write('track', { date_start: '2026-01-02', date_end: '2026-01-03' });

    expect([doc.date_start, doc.date_end]).toEqual(['2026-01-01', null]);
  });

  it('replaces what was filled, and gives back what was under it', () => {
    const doc = outing();
    const fill = new OutingFill(doc);
    const before = fill.snapshot();
    doc.height_diff_up = 1000; // a route propagated
    fill.record('route', before);

    fill.write('track', { height_diff_up: 900, length_total: 1000 });
    expect(doc).toMatchObject({ height_diff_up: 900, length_total: 1000 });

    expect(fill.giveBack('track')).toEqual(['height_diff_up', 'length_total']);
    expect(doc).toMatchObject({ height_diff_up: 1000, length_total: null });
    // the route's value is still a filled one
    fill.write('track', { height_diff_up: 800 });
    expect(doc.height_diff_up).toBe(800);
  });

  it('never replaces with the routes what a track or the links that opened the form filled', () => {
    const doc = outing();
    const fill = new OutingFill(doc);
    fill.write('route', { height_diff_up: 1000 });
    fill.write('track', { height_diff_up: 900 });
    fill.write('prefill', { activities: ['hiking'] });

    fill.giveBack('route');
    expect(fill.write('route', { height_diff_up: 1200, activities: ['skitouring'] })).toEqual([]);
    expect(doc).toMatchObject({ height_diff_up: 900, activities: ['hiking'] });
  });

  it('fills the title of the first locale and the location point', () => {
    const doc = { ...outing(), locales: [{ title: '' }], geometry: { geom: null } } as unknown as C2cDocument;
    const fill = new OutingFill(doc);

    fill.write('route', { title: 'Mont Blanc', geom: 'point' });
    expect([doc.locales![0].title, doc.geometry!.geom]).toEqual(['Mont Blanc', 'point']);
    doc.locales![0].title = 'Mont Blanc in a day';
    fill.giveBack('route');
    expect([doc.locales![0].title, doc.geometry!.geom]).toEqual(['Mont Blanc in a day', null]);
  });

  it('gives back nothing the user changed since: it is theirs', () => {
    const doc = outing();
    const fill = new OutingFill(doc);
    fill.write('track', { height_diff_up: 900 });
    doc.height_diff_up = 950;

    expect(fill.giveBack('track')).toEqual([]);
    fill.write('track', { height_diff_up: 800 });
    expect(doc.height_diff_up).toBe(950);
  });
});
