import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRouter, createWebHistory } from 'vue-router';

import { prefillFromQuery, setTrackAside, takeTrackSetAside, trackFromHash } from './prefill-from-query';

import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const fields = constants.objectDefinitions.outing.fields;
// a page of the routers of these specs
const empty = { render: () => null };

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

  it('takes a time of an image as its form writes it, in the calendar', () => {
    const image: C2cDocument = { type: 'i', locales: [{ lang: 'fr' }] };
    const imageFields = constants.objectDefinitions.image.fields;
    const dateTime = (text: string) => {
      const document = { ...image };
      prefillFromQuery(document, imageFields, { date_time: text });
      return document.date_time;
    };

    expect(dateTime('2026-10-24T09:00:00+02:00')).toBe('2026-10-24T09:00:00+02:00');
    expect(dateTime('2026-10-24T07:00:00Z')).toBe('2026-10-24T07:00:00Z');
    expect(dateTime('not-a-date')).toBeUndefined();
    // a "+" left as it is in the query: read as a space
    expect(dateTime('2026-10-24T09:00:00 02:00')).toBeUndefined();
    expect(dateTime('2026-02-30T09:00:00Z')).toBeUndefined();
    expect(dateTime('2026-10-24T24:00:00Z')).toBeUndefined();
  });

  it('places a new waypoint at its longitude and latitude, both or neither', () => {
    const waypointFields = constants.objectDefinitions.waypoint.fields;
    const place = (query: Record<string, string>, type = 'w') => {
      const document: C2cDocument = { type, locales: [{ lang: 'fr' }], geometry: { geom: null } };
      prefillFromQuery(document, waypointFields, query);
      return document.geometry!.geom;
    };

    const point = JSON.parse(place({ lon: '6.85', lat: '46.0254' })!);
    expect(point.type).toBe('Point');
    expect(point.coordinates.map(Math.round)).toEqual([762539, 5784421]);
    expect(place({ lon: '-180', lat: '0' })).not.toBeNull();

    expect(place({ lon: '6.85' })).toBeNull();
    expect(place({ lat: '46' })).toBeNull();
    expect(place({ lon: '181', lat: '46' })).toBeNull();
    expect(place({ lon: '6.85', lat: '89' })).toBeNull();
    expect(place({ lon: ' ', lat: '46' })).toBeNull();
    expect(place({ lon: '6,85', lat: '46' })).toBeNull();
    expect(place({ lon: 'Infinity', lat: '46' })).toBeNull();
    // the place of another document comes from its track or its map
    expect(place({ lon: '6.85', lat: '46' }, 'o')).toBeNull();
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
    expect(trackFromHash(`#geom=${encodeURIComponent(gpx).replaceAll('%2B', '+')}`)).toBe(gpx);
  });

  it('reads the fragment of the page after the route in hash history (the GitHub Pages build)', () => {
    const gpx = '<gpx><name>Col &amp; pointe</name></gpx>';

    expect(trackFromHash(`#/outings/add/fr?date_start=2026-10-24&lang=fr#geom=${encodeURIComponent(gpx)}`)).toBe(gpx);
    expect(trackFromHash('#/outings/add/fr?geom=x')).toBeNull();
    const redirect = setTrackAside(`/outings/add/fr?date_start=2026-10-24#geom=${encodeURIComponent(gpx)}`);
    expect(takeTrackSetAside(`#${redirect}`)).toBe(gpx);
    window.sessionStorage.clear();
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
  it('reads the track of a url the router went to', async () => {
    const gpx = '<gpx><name>Col &amp; pointe</name><time>2026-10-24T09:00:00+02:00</time></gpx>';
    const url = `/outings/add/fr?date_start=2026-10-24#geom=${encodeURIComponent(gpx)}`;
    const router = createRouter({ history: createWebHistory(), routes: [{ path: '/:path(.*)', component: empty }] });

    await router.push(url);

    expect(trackFromHash(window.location.hash)).toBe(gpx);
    expect(trackFromHash(router.currentRoute.value.hash)).not.toBe(gpx);
  });
});

describe('a track given to a user who is not logged in', () => {
  const gpx = '<gpx><name>Col &amp; pointe</name><time>2026-10-24T09:00:00+02:00</time></gpx>';
  const url = `/outings/add/fr?date_start=2026-10-24#geom=${encodeURIComponent(gpx)}`;

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('waits in the storage of the tab, out of the url of the sign-in, through the forum too', async () => {
    let logged = false;
    const router = createRouter({ history: createWebHistory(), routes: [{ path: '/:path(.*)', component: empty }] });
    // as addAuthenticationGuard()
    router.beforeEach((to) => {
      if (to.path.startsWith('/outings/add') && !logged) {
        return { path: '/auth', query: { redirect: setTrackAside(to.fullPath) } };
      }
    });

    await router.push(url);
    expect(router.currentRoute.value.path).toBe('/auth');
    const redirect = String(router.currentRoute.value.query.redirect);
    expect(redirect).toMatch(/^\/outings\/add\/fr\?date_start=2026-10-24#track=\w+$/);
    // the url the forum takes back (LoginView.vue): as short as without a track
    const returnPath = new URL(router.resolve(redirect).href, window.location.origin).href;
    expect(returnPath).not.toContain('geom');

    logged = true;
    await router.push(router.resolve(redirect).href);
    expect(router.currentRoute.value.query.date_start).toBe('2026-10-24');
    expect(trackFromHash(window.location.hash)).toBeNull();
    expect(takeTrackSetAside(window.location.hash)).toBe(gpx);
  });

  it('is given to the form opened from the sign-in alone, reloaded too, never to a new outing started otherwise', () => {
    const redirect = setTrackAside(url);
    const hash = redirect.slice(redirect.indexOf('#'));

    expect(takeTrackSetAside('#track=another')).toBeNull();
    expect(takeTrackSetAside(hash)).toBeNull();

    setTrackAside(url);
    expect(takeTrackSetAside(hash)).toBeNull();

    const again = setTrackAside(url);
    const againHash = again.slice(again.indexOf('#'));
    expect(takeTrackSetAside(againHash)).toBe(gpx);
    expect(takeTrackSetAside(againHash)).toBe(gpx);
    expect(takeTrackSetAside('')).toBeNull();
    expect(takeTrackSetAside(againHash)).toBeNull();
  });

  it('stays in the url when the tab has no storage for it, and a url without a track is kept as it is', () => {
    const full = {
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    } as unknown as Storage;

    expect(setTrackAside(url, full)).toBe(url);
    expect(setTrackAside('/outings/add/fr#x=1')).toBe('/outings/add/fr#x=1');
    expect(window.sessionStorage.length).toBe(0);
  });

  it('neither stops the sign-in nor the form when the browser refuses the storage (cookies blocked)', () => {
    const refused = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });
    try {
      expect(setTrackAside(url)).toBe(url);
      expect(setTrackAside('/outings/add/fr')).toBe('/outings/add/fr');
      expect(takeTrackSetAside('#track=abc')).toBeNull();
      expect(takeTrackSetAside('')).toBeNull();
    } finally {
      refused.mockRestore();
    }
  });
});
