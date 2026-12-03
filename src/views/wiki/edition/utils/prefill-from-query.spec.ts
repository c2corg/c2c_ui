import { describe, expect, it } from 'vitest';
import { createRouter, createWebHistory } from 'vue-router';

import { prefillFromQuery, trackFromHash } from './prefill-from-query';

import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const fields = constants.objectDefinitions.outing.fields;

function prefilled(query: Record<string, string | string[]>) {
  const document: C2cDocument = { type: 'o', locales: [{ lang: 'fr' }] };
  prefillFromQuery(document, fields, query);
  return document;
}

describe('prefillFromQuery', () => {
  it('fills the fields of the document and of its locale', () => {
    const document = prefilled({
      date_start: '2026-11-26',
      height_diff_up: '930',
      elevation_max: '3281',
      condition_rating: 'good',
      avalanche_signs: 'no,danger_sign',
      partial_trip: 'true',
      title: 'Pointe de la Galise',
      timing: 'Départ 7 h',
    });

    expect(document).toMatchObject({
      date_start: '2026-11-26',
      height_diff_up: 930,
      elevation_max: 3281,
      condition_rating: 'good',
      avalanche_signs: ['no', 'danger_sign'],
      partial_trip: true,
      locales: [{ lang: 'fr', title: 'Pointe de la Galise', timing: 'Départ 7 h' }],
    });
  });

  it('ignores a value that does not fit its field', () => {
    const document = prefilled({
      date_start: '26/11/2026',
      height_diff_up: '12000',
      elevation_max: 'high',
      condition_rating: 'superb',
      avalanche_signs: 'no,unknown_sign',
      partial_trip: 'yes',
    });

    expect(document).toEqual({ type: 'o', locales: [{ lang: 'fr' }] });
  });

  it('ignores a day that is not in the calendar', () => {
    expect(prefilled({ date_start: '2014-02-30' }).date_start).toBeUndefined();
    expect(prefilled({ date_start: '2023-02-29' }).date_start).toBeUndefined();
    expect(prefilled({ date_start: '2024-02-29' }).date_start).toBe('2024-02-29');
  });

  it('takes "true" and "false" alone for a boolean', () => {
    expect(prefilled({ partial_trip: 'constructor' })).not.toHaveProperty('partial_trip');
    expect(prefilled({ partial_trip: 'toString' })).not.toHaveProperty('partial_trip');
    expect(prefilled({ partial_trip: 'false' }).partial_trip).toBe(false);
  });

  it('ignores a text shorter or longer than its field allows', () => {
    expect(prefilled({ title: 'Pi' }).locales![0].title).toBeUndefined();
    expect(prefilled({ title: '雪山' }).locales![0].title).toBe('雪山');
  });

  it('takes the height difference of a multi-day outing up to its own maximum', () => {
    const oneDay = prefilled({ date_start: '2026-11-26', height_diff_up: '12000' });
    const twoDays = prefilled({ date_start: '2026-11-26', date_end: '2026-11-28', height_diff_up: '12000' });
    const tooHigh = prefilled({ date_start: '2026-11-26', date_end: '2026-11-28', height_diff_up: '40000' });

    expect(oneDay.height_diff_up).toBeUndefined();
    expect(twoDays.height_diff_up).toBe(12000);
    expect(tooHigh.height_diff_up).toBeUndefined();
  });

  it('leaves alone what other parameters give, and what is not a field', () => {
    const document = prefilled({ lang: 'en', r: '1000819', geom: '{}', routes: '1000819', has_track: 'true' });

    expect(document).toEqual({ type: 'o', locales: [{ lang: 'fr' }] });
  });

  it('keeps the first value of a parameter given twice, and skips an empty one', () => {
    const document = prefilled({ height_diff_up: ['930', '1200'], title: '' });

    expect(document.height_diff_up).toBe(930);
    expect(document.locales![0].title).toBeUndefined();
  });
});

describe('trackFromHash', () => {
  it('reads the track of the fragment, percent-decoded', () => {
    const track = JSON.stringify({ type: 'LineString', coordinates: [[5.63244, 45.16515, 1277, 1792825200]] });

    expect(trackFromHash(`#geom=${encodeURIComponent(track)}`)).toBe(track);
  });

  it('keeps a GPX whose times carry a "+"', () => {
    const gpx =
      '<gpx><trk><trkseg><trkpt lat="45.1" lon="5.6"><time>2026-10-24T09:00:00+02:00</time></trkpt></trkseg></trk></gpx>';

    expect(trackFromHash(`#geom=${encodeURIComponent(gpx)}`)).toBe(gpx);
  });

  it('keeps a GPX holding an "&", and a "+" left as it is in a link written by hand', () => {
    const gpx = '<gpx><metadata><name>Col &amp; pointe</name></metadata><time>2026-10-24T09:00:00+02:00</time></gpx>';

    expect(trackFromHash(`#geom=${encodeURIComponent(gpx)}`)).toBe(gpx);
    expect(trackFromHash(`#geom=${encodeURIComponent(gpx).replace('%2B', '+')}`)).toBe(gpx);
  });

  it('finds the track among other parameters of the fragment', () => {
    expect(trackFromHash('#lang=fr&geom=%7B%7D&zoom=3')).toBe('{}');
  });

  it('gives null without a track', () => {
    expect(trackFromHash('')).toBeNull();
    expect(trackFromHash('#geom=')).toBeNull();
    expect(trackFromHash('#description')).toBeNull();
    expect(trackFromHash('#geom=100%')).toBeNull();
  });

  // the router decodes route.hash, and keeps the address bar as it was given: on the way in, and on the way back from
  // the login form (LoginView.vue: router.resolve() of its ?redirect=, then router.push())
  it('reads the track of a url the router went to, directly or through the login form', async () => {
    const gpx = '<gpx><name>Col &amp; pointe</name><time>2026-10-24T09:00:00+02:00</time></gpx>';
    const url = `/outings/add/fr?date_start=2026-10-24#geom=${encodeURIComponent(gpx)}`;
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        { path: '/', component: { render: () => null } },
        { path: '/outings/add/:lang', component: { render: () => null } },
        { path: '/auth', component: { render: () => null } },
      ],
    });

    await router.push(url);
    expect(trackFromHash(window.location.hash)).toBe(gpx);
    expect(trackFromHash(router.currentRoute.value.hash)).not.toBe(gpx);

    await router.push('/');
    await router.push({ path: '/auth', query: { redirect: url } });
    await router.push(router.resolve(String(router.currentRoute.value.query.redirect)).href);
    expect(router.currentRoute.value.path).toBe('/outings/add/fr');
    expect(trackFromHash(window.location.hash)).toBe(gpx);
  });
});
